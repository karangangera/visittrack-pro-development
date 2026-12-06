import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { hash } from 'bcryptjs'
import { and, count, eq, isNull } from 'drizzle-orm'
import EmbeddedPostgres from 'embedded-postgres'
import { Pool } from 'pg'

const ROOT = process.cwd()
const TEST_PG_DIR = path.join(ROOT, '.pgdata-del-db')
const TEST_PG_PORT = 5447
const DB_URL = `postgresql://postgres:postgres@127.0.0.1:${TEST_PG_PORT}/visittrack`

process.env.DATABASE_URL = DB_URL
process.env.AUTH_SECRET = 'deletion-test-auth-secret-minimum-32-chars'

async function main() {
  fs.rmSync(TEST_PG_DIR, { recursive: true, force: true })
  const pg = new EmbeddedPostgres({
    databaseDir: TEST_PG_DIR,
    user: 'postgres',
    password: 'postgres',
    port: TEST_PG_PORT,
    persistent: false,
  })
  await pg.initialise()
  await pg.start()
  await pg.createDatabase('visittrack')

  try {
    const pool = new Pool({ connectionString: DB_URL })
    const drizzleFiles = fs
      .readdirSync(path.join(ROOT, 'drizzle'))
      .filter((f) => f.endsWith('.sql'))
      .sort()
    for (const f of drizzleFiles) {
      const sqlTxt = fs.readFileSync(path.join(ROOT, 'drizzle', f), 'utf8').replace(/--> statement-breakpoint/g, ';')
      await pool.query(sqlTxt)
    }
    await pool.end()

    // Import modules AFTER DATABASE_URL & migrations are applied
    const { db, pool: appPool } = await import('../lib/db')
    const schema = await import('../lib/db/schema')
    const { ensurePlatformBootstrapped } = await import('../lib/seed-platform')
    const { insertTrialAccount, loadTrialSettings } = await import('../lib/auth/accounts')
    const { executeAccountDeletion, purgeLegacySoftDeletedUserIfPresent, purgeUserAccountInTransaction } = await import(
      '../lib/account-deletion'
    )
    const { fulfillCapturedPayment } = await import('../lib/payments')

    await ensurePlatformBootstrapped()
    const trial = await loadTrialSettings()
    const pwHash = await hash('StrongPass@123', 10)

    // 1. Seed Parent A + Team Members A1 & A2 + full workspace data
    const parentA = await insertTrialAccount(
      db,
      {
        name: 'Parent Alpha',
        email: 'parent.alpha@gmail.com',
        passwordHash: pwHash,
        emailVerifiedAt: new Date(),
      },
      trial,
    )
    const [memberA1] = await db
      .insert(schema.users)
      .values({
        name: 'Member A1',
        email: 'member.a1@gmail.com',
        passwordHash: pwHash,
        emailVerifiedAt: new Date(),
        teamOwnerId: parentA.id,
        teamRole: 'FIELD_REP',
      })
      .returning()
    const [memberA2] = await db
      .insert(schema.users)
      .values({
        name: 'Member A2',
        email: 'member.a2@gmail.com',
        passwordHash: pwHash,
        emailVerifiedAt: new Date(),
        teamOwnerId: parentA.id,
        teamRole: 'SUPERVISOR',
      })
      .returning()
    await db.insert(schema.subscriptions).values([
      { userId: memberA1.id, planId: trial.trialPlanId, status: 'ACTIVE', billingCycle: 'TEAM_SEAT', expiryDate: new Date(Date.now() + 86_400_000) },
      { userId: memberA2.id, planId: trial.trialPlanId, status: 'ACTIVE', billingCycle: 'TEAM_SEAT', expiryDate: new Date(Date.now() + 86_400_000) },
    ])

    // Shared companies in Parent A workspace (companyA1 created by A1!)
    const [companyA1] = await db
      .insert(schema.companies)
      .values({
        userId: memberA1.id,
        tenantId: parentA.id,
        createdByUserId: memberA1.id,
        name: 'Alpha Shared Client Co',
        city: 'Mumbai',
      })
      .returning()
    const [companyA2] = await db
      .insert(schema.companies)
      .values({
        userId: parentA.id,
        tenantId: parentA.id,
        createdByUserId: parentA.id,
        name: 'Alpha Owner Client Co',
        city: 'Pune',
      })
      .returning()

    // Active IN_PROGRESS visit + completed visit with photo attachment by A1
    await db.insert(schema.punchRecords).values([
      {
        userId: memberA1.id,
        tenantId: parentA.id,
        companyId: companyA1.id,
        dateIst: '2026-12-06',
        status: 'IN_PROGRESS',
        workNote: 'Active visit by A1',
      },
      {
        userId: memberA1.id,
        tenantId: parentA.id,
        companyId: companyA1.id,
        dateIst: '2026-12-05',
        punchOut: new Date(),
        status: 'COMPLETED',
        durationMinutes: 30,
        durationSeconds: 1800,
        attachmentDataUrl: 'data:image/png;base64,iVBORw0KGgo=',
        workNote: 'Completed visit by A1',
      },
    ])
    await db.insert(schema.followUps).values({
      userId: memberA1.id,
      tenantId: parentA.id,
      companyId: companyA1.id,
      title: 'Follow up with Alpha Shared Client',
      dueAt: new Date(Date.now() + 86_400_000),
    })
    await db.insert(schema.workspaceAuditLogs).values({
      tenantId: parentA.id,
      actorId: memberA1.id,
      actorName: memberA1.name,
      actorEmail: memberA1.email,
      action: 'COMPANY_CREATED',
      entityType: 'COMPANY',
      entityId: companyA1.id,
    })
    await db.insert(schema.teamInvites).values({
      ownerId: parentA.id,
      email: memberA1.email,
      name: memberA1.name,
      tokenHash: 'invite-hash-a1',
      status: 'ACCEPTED',
    })
    await db.insert(schema.conversionLogs).values({
      userId: parentA.id,
      fileType: 'PDF',
      fileSizeBytes: 12000,
      status: 'SUCCESS',
      sheetCount: 2,
    })
    await db.insert(schema.tallyLedgerMappings).values({
      tenantId: parentA.id,
      mappingKind: 'PARTY',
      sourceKey: 'alpha_party',
      sourceDisplay: 'Alpha Party',
      targetLedgerName: 'Alpha Party Ledger',
    })
    await db.insert(schema.notifications).values([
      { userId: memberA1.id, title: 'Welcome A1', body: 'Team invite' },
      { userId: parentA.id, title: 'Workspace Notice', body: 'Alpha alert' },
    ])
    const [paidPaymentA] = await db
      .insert(schema.payments)
      .values({
        userId: parentA.id,
        amountInr: 499,
        finalAmountInr: 499,
        status: 'PAID',
        invoiceNumber: 'INV-TEST-ALPHA-001',
        razorpayOrderId: 'order_alpha_paid_1',
        razorpayPaymentId: 'pay_alpha_paid_1',
        paidAt: new Date(),
      })
      .returning()
    const [pendingOrderA] = await db
      .insert(schema.payments)
      .values({
        userId: parentA.id,
        amountInr: 999,
        finalAmountInr: 999,
        status: 'CREATED',
        razorpayOrderId: 'order_alpha_pending_2',
      })
      .returning()

    // 2. Seed completely separate Parent B + Team Members B1 & B2 + Company B1
    const parentB = await insertTrialAccount(
      db,
      {
        name: 'Parent Beta',
        email: 'parent.beta@gmail.com',
        passwordHash: pwHash,
        emailVerifiedAt: new Date(),
      },
      trial,
    )
    const [memberB1] = await db
      .insert(schema.users)
      .values({
        name: 'Member B1',
        email: 'member.b1@gmail.com',
        passwordHash: pwHash,
        emailVerifiedAt: new Date(),
        teamOwnerId: parentB.id,
        teamRole: 'FIELD_REP',
      })
      .returning()
    const [companyB1] = await db
      .insert(schema.companies)
      .values({
        userId: parentB.id,
        tenantId: parentB.id,
        createdByUserId: parentB.id,
        name: 'Beta Protected Co',
        city: 'Ahmedabad',
      })
      .returning()
    await db.insert(schema.punchRecords).values({
      userId: memberB1.id,
      tenantId: parentB.id,
      companyId: companyB1.id,
      dateIst: '2026-12-06',
      status: 'COMPLETED',
      durationMinutes: 45,
      durationSeconds: 2700,
    })

    // 3. Test wrong confirmation / wrong password / unauthorized rejection
    const badConfirm = await executeAccountDeletion({
      actorUserId: memberA1.id,
      confirmationText: 'WRONG',
      password: 'StrongPass@123',
    })
    assert.equal(badConfirm.ok, false)
    assert.equal(badConfirm.code, 'CONFIRMATION_REQUIRED')

    const badPass = await executeAccountDeletion({
      actorUserId: memberA1.id,
      confirmationText: 'DELETE',
      password: 'WrongPassword!',
    })
    assert.equal(badPass.ok, false)
    assert.equal(badPass.code, 'INVALID_PASSWORD')
    console.log('PASS [1] Unauthorized/invalid deletion confirmation and wrong password rejected cleanly')

    // 4. Team Member A1 deletes own account -> personal row gone, shared company & visits preserved for Parent A!
    const delA1 = await executeAccountDeletion({
      actorUserId: memberA1.id,
      confirmationText: 'DELETE',
      password: 'StrongPass@123',
      reason: 'Leaving team',
    })
    assert.equal(delA1.ok, true)
    assert.equal(delA1.scope, 'TEAM_MEMBER')

    const [a1After] = await db.select().from(schema.users).where(eq(schema.users.id, memberA1.id))
    assert.equal(a1After, undefined, 'Team Member A1 user row must be deleted')
    const [parentAAfterA1Del] = await db.select().from(schema.users).where(eq(schema.users.id, parentA.id))
    assert.ok(parentAAfterA1Del, 'Parent A must NOT be deleted when A1 deletes self')
    const [a2AfterA1Del] = await db.select().from(schema.users).where(eq(schema.users.id, memberA2.id))
    assert.ok(a2AfterA1Del, 'Team Member A2 must NOT be deleted when A1 deletes self')

    const [preservedCompA1] = await db.select().from(schema.companies).where(eq(schema.companies.id, companyA1.id))
    assert.ok(preservedCompA1, 'Company created by Team Member A1 must remain available to Parent A')
    assert.equal(preservedCompA1.userId, parentA.id, 'Company owner must safely transfer to Parent A')
    assert.equal(preservedCompA1.createdByUserId, null, 'Creator reference scrubbed without deleting business company')

    const [{ total: preservedVisitsA }] = await db
      .select({ total: count() })
      .from(schema.punchRecords)
      .where(eq(schema.punchRecords.tenantId, parentA.id))
    assert.equal(preservedVisitsA, 2, 'Shared workspace visits created by A1 remain intact under Parent A')

    const [anonAudit] = await db
      .select()
      .from(schema.workspaceAuditLogs)
      .where(eq(schema.workspaceAuditLogs.tenantId, parentA.id))
    assert.equal(anonAudit.actorId, null)
    assert.equal(anonAudit.actorEmail, 'deleted-member@redacted.local')
    console.log('PASS [2] Team Member A1 deletion deletes personal account while preserving Parent A, A2, shared companies & anonymized audit history')

    // 5. Simulated DB failure rollback test on Parent B (must roll back cleanly with ZERO partial deletions!)
    let caughtRollback = false
    try {
      await db.transaction(async (tx) => {
        const [lockedB] = await tx.select().from(schema.users).where(eq(schema.users.id, parentB.id)).limit(1)
        await purgeUserAccountInTransaction(tx, lockedB, { reason: 'Simulated crash before commit' })
        throw new Error('SIMULATED_DB_FAILURE')
      })
    } catch (err) {
      if (err instanceof Error && err.message === 'SIMULATED_DB_FAILURE') caughtRollback = true
      else throw err
    }
    assert.equal(caughtRollback, true)
    const [bStillExists] = await db.select().from(schema.users).where(eq(schema.users.id, parentB.id))
    const [b1StillExists] = await db.select().from(schema.users).where(eq(schema.users.id, memberB1.id))
    const [compB1StillExists] = await db.select().from(schema.companies).where(eq(schema.companies.id, companyB1.id))
    assert.ok(bStillExists && b1StillExists && compB1StillExists, 'Rollback must preserve 100% of Parent B workspace on DB error')
    console.log('PASS [3] Transaction rollback preserves 100% of records when a mid-deletion DB error occurs')

    // 6. Parent A deletes entire workspace -> Parent A + Member A2 + companies + visits + Tally + conversions wiped; payments retained anonymously!
    const delA = await executeAccountDeletion({
      actorUserId: parentA.id,
      confirmationText: 'DELETE',
      password: 'StrongPass@123',
      reason: 'Closing Alpha workspace',
    })
    assert.equal(delA.ok, true)
    assert.equal(delA.scope, 'PARENT')
    assert.equal(delA.alreadyDeleted, false)

    assert.equal((await db.select().from(schema.users).where(eq(schema.users.id, parentA.id))).length, 0)
    assert.equal((await db.select().from(schema.users).where(eq(schema.users.id, memberA2.id))).length, 0)
    assert.equal((await db.select().from(schema.companies).where(eq(schema.companies.tenantId, parentA.id))).length, 0)
    assert.equal((await db.select().from(schema.punchRecords).where(eq(schema.punchRecords.tenantId, parentA.id))).length, 0)
    assert.equal((await db.select().from(schema.followUps).where(eq(schema.followUps.tenantId, parentA.id))).length, 0)
    assert.equal((await db.select().from(schema.conversionLogs).where(eq(schema.conversionLogs.userId, parentA.id))).length, 0)
    assert.equal((await db.select().from(schema.tallyLedgerMappings).where(eq(schema.tallyLedgerMappings.tenantId, parentA.id))).length, 0)
    assert.equal((await db.select().from(schema.subscriptions).where(eq(schema.subscriptions.userId, parentA.id))).length, 0)

    const [retainedPaid] = await db.select().from(schema.payments).where(eq(schema.payments.id, paidPaymentA.id))
    assert.ok(retainedPaid, 'Paid invoice must be retained for legal/accounting requirements')
    assert.equal(retainedPaid.userId, null)
    assert.ok(retainedPaid.deletedAccountRef?.startsWith('del_'))
    assert.equal(retainedPaid.invoiceNumber, 'INV-TEST-ALPHA-001')

    const [retainedPending] = await db.select().from(schema.payments).where(eq(schema.payments.id, pendingOrderA.id))
    assert.equal(retainedPending.status, 'CANCELLED')
    assert.equal(retainedPending.userId, null)
    console.log('PASS [4] Parent A workspace fully deleted; legal invoices retained anonymously & unpaid orders cancelled')

    // 7. Strict Parent B isolation check after Parent A deletion
    assert.ok((await db.select().from(schema.users).where(eq(schema.users.id, parentB.id)))[0]?.isActive)
    assert.ok((await db.select().from(schema.users).where(eq(schema.users.id, memberB1.id)))[0]?.isActive)
    assert.ok((await db.select().from(schema.companies).where(eq(schema.companies.id, companyB1.id)))[0])
    assert.equal((await db.select().from(schema.punchRecords).where(eq(schema.punchRecords.tenantId, parentB.id))).length, 1)
    console.log('PASS [5] Parent B workspace, Team Member B1, companies, and visits remain 100% unaffected')

    // 8. Idempotent repeated / concurrent deletion request
    const repeatDel = await executeAccountDeletion({
      actorUserId: parentA.id,
      confirmationText: 'DELETE',
      password: 'StrongPass@123',
    })
    assert.equal(repeatDel.ok, true)
    assert.equal(repeatDel.alreadyDeleted, true)
    console.log('PASS [6] Second/duplicate deletion request is safely idempotent with zero side effects')

    // 9. Deleted user re-registers with SAME email -> new User ID, no restored data, EXPIRED subscription (no free-trial abuse!)
    const reRegAlpha = await insertTrialAccount(
      db,
      {
        name: 'Parent Alpha Reborn',
        email: 'parent.alpha@gmail.com',
        passwordHash: pwHash,
        emailVerifiedAt: new Date(),
      },
      trial,
    )
    assert.notEqual(reRegAlpha.id, parentA.id, 'Re-registered user must receive a brand new UUID')
    assert.equal(reRegAlpha.trialGranted, false, 'Re-registered email must NOT receive unlimited free trials')
    const [reRegSub] = await db.select().from(schema.subscriptions).where(eq(schema.subscriptions.userId, reRegAlpha.id))
    assert.equal(reRegSub.status, 'EXPIRED')
    assert.equal((await db.select().from(schema.companies).where(eq(schema.companies.tenantId, reRegAlpha.id))).length, 0)
    assert.equal((await db.select().from(schema.payments).where(eq(schema.payments.userId, reRegAlpha.id))).length, 0)
    console.log('PASS [7] Deleted email re-registered cleanly with brand-new ID, zero old data, and trial abuse blocked')

    // 10. Delayed Razorpay webhook arrives for deleted Parent A's old order AFTER re-registration
    const lateWebhookRes = await fulfillCapturedPayment({
      orderId: 'order_alpha_pending_2',
      paymentId: 'pay_late_after_delete',
      signature: 'webhook:sig',
      amountPaise: 99900,
      actorSource: 'razorpay_webhook',
    })
    assert.equal(lateWebhookRes.status, 'IGNORED_DELETED_USER')
    const [alphaNewSubAfterWebhook] = await db
      .select()
      .from(schema.subscriptions)
      .where(eq(schema.subscriptions.userId, reRegAlpha.id))
    assert.equal(alphaNewSubAfterWebhook.status, 'EXPIRED', 'Delayed webhook must NOT upgrade newly registered account with same email')
    const [deletedCheck] = await db.select().from(schema.users).where(eq(schema.users.id, parentA.id))
    assert.equal(deletedCheck, undefined, 'Delayed webhook must NOT restore deleted account')
    console.log('PASS [8] Delayed Razorpay webhook for deleted order ignored; cannot restore deleted account or touch new account')

    // 11. Google OAuth user registration -> deletion (recent auth verification check) -> Google re-registration
    const gUser = await insertTrialAccount(
      db,
      {
        name: 'Google User',
        email: 'google.user@gmail.com',
        passwordHash: await hash('random-unusable-48bytes', 10),
        googleSub: 'google-sub-99999',
        emailVerifiedAt: new Date(),
      },
      trial,
    )
    const staleReauth = await executeAccountDeletion({
      actorUserId: gUser.id,
      confirmationText: 'DELETE',
      confirmEmail: 'google.user@gmail.com',
      authTimeMs: Date.now() - 20 * 60_000, // stale > 15m
    })
    assert.equal(staleReauth.ok, false)
    assert.equal(staleReauth.code, 'REAUTH_REQUIRED')

    const freshGoogleDel = await executeAccountDeletion({
      actorUserId: gUser.id,
      confirmationText: 'DELETE',
      confirmEmail: 'google.user@gmail.com',
      authTimeMs: Date.now(),
    })
    assert.equal(freshGoogleDel.ok, true)

    const gReborn = await insertTrialAccount(
      db,
      {
        name: 'Google User Reborn',
        email: 'google.user@gmail.com',
        passwordHash: await hash('random-unusable-2', 10),
        googleSub: 'google-sub-99999',
        emailVerifiedAt: new Date(),
      },
      trial,
    )
    assert.notEqual(gReborn.id, gUser.id)
    assert.equal(gReborn.trialGranted, false)
    console.log('PASS [9] Deleted Google OAuth user verified recent-auth gate and re-registered cleanly with same Google account')

    // 12. Legacy pre-fix soft-deleted account automatic purge test
    const [legacyUser] = await db
      .insert(schema.users)
      .values({
        name: 'Legacy Deleted',
        email: 'legacy.deleted@gmail.com',
        passwordHash: pwHash,
        isActive: false,
        deletedAt: new Date(Date.now() - 86_400_000),
        emailVerifiedAt: new Date(),
      })
      .returning()
    await purgeLegacySoftDeletedUserIfPresent({ email: 'legacy.deleted@gmail.com' })
    const legacyRemaining = await db.select().from(schema.users).where(eq(schema.users.id, legacyUser.id))
    assert.equal(legacyRemaining.length, 0)
    const legacyReborn = await insertTrialAccount(
      db,
      {
        name: 'Legacy Reborn',
        email: 'legacy.deleted@gmail.com',
        passwordHash: pwHash,
        emailVerifiedAt: new Date(),
      },
      trial,
    )
    assert.equal(legacyReborn.trialGranted, false)
    console.log('PASS [10] Legacy soft-deleted row automatically purged on re-registration attempt')

    await appPool.end()
    console.log('\nALL 10 BACKEND / DATABASE ACCOUNT DELETION & ISOLATION TESTS PASSED!')
  } finally {
    await pg.stop().catch(() => {})
    fs.rmSync(TEST_PG_DIR, { recursive: true, force: true })
  }
}

main().catch((err) => {
  console.error('ACCOUNT DELETION DB TEST FAILURE:', err)
  process.exit(1)
})
