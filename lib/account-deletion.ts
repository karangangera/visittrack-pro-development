import { compare } from 'bcryptjs'
import { and, count, eq, inArray, isNull, ne, or, sql } from 'drizzle-orm'
import { db } from '@/lib/db'
import {
  auditLogs,
  companies,
  conversionLogs,
  emailLogs,
  followUps,
  loginHistory,
  notifications,
  passwordResets,
  payments,
  pendingRegistrations,
  punchRecords,
  rateLimits,
  subscriptionLogs,
  subscriptions,
  supportReplies,
  supportTickets,
  tallyCorrectionLogs,
  tallyLedgerMappings,
  tallyVoucherFingerprints,
  teamInvites,
  users,
  workspaceAuditLogs,
} from '@/lib/db/schema'
import { buildDeletedAccountRef, recordAccountDeletionEligibility } from '@/lib/auth/trial-eligibility'
import { sendEmail } from '@/lib/email'

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0]

export const RECENT_AUTH_WINDOW_MS = 15 * 60_000

export type DeleteAccountInput = {
  actorUserId: string
  confirmationText: string
  password?: string
  confirmEmail?: string
  authTimeMs?: number
  reason?: string
}

export type DeleteAccountResult =
  | {
      ok: true
      alreadyDeleted: boolean
      scope: 'PARENT' | 'TEAM_MEMBER' | null
      deletedUserIds: string[]
      preservedCompanyCount: number
    }
  | {
      ok: false
      code: 'CONFIRMATION_REQUIRED' | 'INVALID_PASSWORD' | 'EMAIL_MISMATCH' | 'REAUTH_REQUIRED' | 'LAST_SUPER_ADMIN' | 'INACTIVE'
      error: string
    }

async function runWithRetry<T>(fn: () => Promise<T>, maxAttempts = 3): Promise<T | null> {
  let attempt = 0
  while (attempt < maxAttempts) {
    attempt += 1
    try {
      return await fn()
    } catch {
      if (attempt < maxAttempts) {
        await new Promise((resolve) => setTimeout(resolve, 60 * attempt))
      }
    }
  }
  return null
}

async function scrubEmailRateLimits(tx: Transaction, emails: string[]) {
  const uniqueEmails = Array.from(new Set(emails.map((e) => e.trim().toLowerCase()).filter(Boolean)))
  if (uniqueEmails.length === 0) return
  const keys = uniqueEmails.flatMap((email) => [
    `login:email:${email}`,
    `signup:email:${email}`,
    `precheck:email:${email}`,
    `pwd-reset:email:${email}`,
  ])
  await tx.delete(rateLimits).where(inArray(rateLimits.key, keys))
}

async function decoupleAndRetainPayments(tx: Transaction, userIds: string[], deletedRef: string, payerLabel: string) {
  if (userIds.length === 0) return
  await tx
    .update(payments)
    .set({
      status: 'CANCELLED',
      failureReason: 'Account permanently deleted before payment capture',
    })
    .where(and(inArray(payments.userId, userIds), eq(payments.status, 'CREATED')))

  await tx
    .update(payments)
    .set({
      userId: null,
      deletedAccountRef: deletedRef,
      retainedPayerLabel: payerLabel,
    })
    .where(inArray(payments.userId, userIds))
}

export async function purgeUserAccountInTransaction(
  tx: Transaction,
  targetUser: typeof users.$inferSelect,
  options: { now?: Date; reason?: string } = {},
): Promise<{ scope: 'PARENT' | 'TEAM_MEMBER'; deletedUserIds: string[]; preservedCompanyCount: number }> {
  const now = options.now ?? new Date()
  const deletedRef = buildDeletedAccountRef(targetUser.id)
  const targetEmailLower = targetUser.email.trim().toLowerCase()

  if (targetUser.teamOwnerId) {
    // ─────────────────────────────────────────────────────────────────────
    // TEAM MEMBER DELETION:
    // Deletes ONLY this team member's personal account, auth & preferences.
    // Reassigns shared workspace companies, visits & follow-ups back to Parent
    // so shared workspace data & other team members stay 100% intact.
    // ─────────────────────────────────────────────────────────────────────
    const parentId = targetUser.teamOwnerId

    const [memberSub] = await tx
      .select({ billingCycle: subscriptions.billingCycle })
      .from(subscriptions)
      .where(eq(subscriptions.userId, targetUser.id))
      .limit(1)

    await recordAccountDeletionEligibility(tx, {
      email: targetEmailLower,
      googleSub: targetUser.googleSub,
      hadPersonalTrial: Boolean(memberSub && memberSub.billingCycle !== 'TEAM_SEAT'),
      scope: 'TEAM_MEMBER',
      now,
    })

    // Close any live active visit owned by the departing team member before reassigning
    // to Parent so visittrack_one_active_visit_per_user is never violated.
    const activeVisits = await tx
      .select({ id: punchRecords.id, punchIn: punchRecords.punchIn, breakSeconds: punchRecords.breakSeconds })
      .from(punchRecords)
      .where(
        and(
          eq(punchRecords.userId, targetUser.id),
          eq(punchRecords.status, 'IN_PROGRESS'),
          isNull(punchRecords.punchOut),
        ),
      )

    for (const v of activeVisits) {
      const elapsedSec = Math.max(
        1,
        Math.round((now.getTime() - v.punchIn.getTime()) / 1000) - Math.max(0, v.breakSeconds ?? 0),
      )
      await tx
        .update(punchRecords)
        .set({
          punchOut: now,
          status: 'COMPLETED',
          isOnBreak: false,
          breakStart: null,
          durationSeconds: elapsedSec,
          durationMinutes: Math.max(1, Math.round(elapsedSec / 60)),
        })
        .where(eq(punchRecords.id, v.id))
    }

    // Reassign shared workspace entities belonging to Parent's workspace -> Parent
    const preservedCompanies = await tx
      .update(companies)
      .set({ userId: parentId, updatedAt: now })
      .where(and(eq(companies.tenantId, parentId), eq(companies.userId, targetUser.id)))
      .returning({ id: companies.id })

    await tx
      .update(companies)
      .set({ createdByUserId: null })
      .where(and(eq(companies.tenantId, parentId), eq(companies.createdByUserId, targetUser.id)))
    await tx
      .update(companies)
      .set({ updatedByUserId: null })
      .where(and(eq(companies.tenantId, parentId), eq(companies.updatedByUserId, targetUser.id)))
    await tx
      .update(companies)
      .set({ deletedByUserId: null })
      .where(and(eq(companies.tenantId, parentId), eq(companies.deletedByUserId, targetUser.id)))

    await tx
      .update(punchRecords)
      .set({ userId: parentId })
      .where(and(eq(punchRecords.tenantId, parentId), eq(punchRecords.userId, targetUser.id)))
    await tx
      .update(punchRecords)
      .set({ approvedByUserId: null })
      .where(and(eq(punchRecords.tenantId, parentId), eq(punchRecords.approvedByUserId, targetUser.id)))

    await tx
      .update(followUps)
      .set({ userId: parentId })
      .where(and(eq(followUps.tenantId, parentId), eq(followUps.userId, targetUser.id)))

    // Preserve workspace business audit trail while scrubbing personal info
    await tx
      .update(workspaceAuditLogs)
      .set({
        actorId: null,
        actorName: 'Deleted Team Member',
        actorEmail: 'deleted-member@redacted.local',
      })
      .where(and(eq(workspaceAuditLogs.tenantId, parentId), eq(workspaceAuditLogs.actorId, targetUser.id)))

    await tx
      .update(auditLogs)
      .set({
        actorId: null,
        actorEmail: 'deleted-user@redacted.local',
      })
      .where(or(eq(auditLogs.actorId, targetUser.id), sql`lower(${auditLogs.actorEmail}) = ${targetEmailLower}`))

    await decoupleAndRetainPayments(tx, [targetUser.id], deletedRef, 'Deleted Account')

    await tx
      .update(supportReplies)
      .set({ authorId: null, authorName: 'Deleted User' })
      .where(eq(supportReplies.authorId, targetUser.id))

    await tx.delete(supportTickets).where(eq(supportTickets.userId, targetUser.id))
    await tx.delete(conversionLogs).where(eq(conversionLogs.userId, targetUser.id))
    await tx.delete(notifications).where(eq(notifications.userId, targetUser.id))
    await tx.delete(passwordResets).where(eq(passwordResets.userId, targetUser.id))
    await tx.delete(loginHistory).where(eq(loginHistory.userId, targetUser.id))
    await tx.delete(subscriptionLogs).where(eq(subscriptionLogs.userId, targetUser.id))
    await tx.delete(subscriptions).where(eq(subscriptions.userId, targetUser.id))
    await tx.delete(pendingRegistrations).where(sql`lower(${pendingRegistrations.email}) = ${targetEmailLower}`)
    await tx
      .delete(teamInvites)
      .where(and(eq(teamInvites.ownerId, parentId), sql`lower(${teamInvites.email}) = ${targetEmailLower}`))
    await tx.delete(emailLogs).where(sql`lower(${emailLogs.toEmail}) = ${targetEmailLower}`)
    await scrubEmailRateLimits(tx, [targetEmailLower])

    // Delete only the team member user row (and any personal un-tenanted records via FK cascade)
    await tx.delete(users).where(eq(users.id, targetUser.id))

    // Increment Parent teamPermissionVersion so stale workspace member caches refresh
    await tx
      .update(users)
      .set({ teamPermissionVersion: sql`${users.teamPermissionVersion} + 1`, updatedAt: now })
      .where(eq(users.id, parentId))

    return {
      scope: 'TEAM_MEMBER',
      deletedUserIds: [targetUser.id],
      preservedCompanyCount: preservedCompanies.length,
    }
  }

  // ─────────────────────────────────────────────────────────────────────
  // PARENT / WORKSPACE OWNER DELETION:
  // Strictly scoped to Parent A (targetUser.id) and Parent A's team members.
  // Never affects any other independent Parent or their Team Members.
  // ─────────────────────────────────────────────────────────────────────
  const parentId = targetUser.id
  const children = await tx
    .select({
      id: users.id,
      email: users.email,
      googleSub: users.googleSub,
    })
    .from(users)
    .where(eq(users.teamOwnerId, parentId))

  const childIds = children.map((c) => c.id)
  const deletedIds = [parentId, ...childIds]
  const deletedEmails = [targetEmailLower, ...children.map((c) => c.email.trim().toLowerCase())]

  // Record trial eligibility so Parent A cannot abuse delete + re-register for unlimited trials
  await recordAccountDeletionEligibility(tx, {
    email: targetEmailLower,
    googleSub: targetUser.googleSub,
    hadPersonalTrial: true,
    scope: 'PARENT',
    now,
  })

  if (childIds.length > 0) {
    const childSubs = await tx
      .select({ userId: subscriptions.userId, billingCycle: subscriptions.billingCycle })
      .from(subscriptions)
      .where(inArray(subscriptions.userId, childIds))
    const subByUser = new Map(childSubs.map((s) => [s.userId, s.billingCycle]))

    for (const child of children) {
      const cycle = subByUser.get(child.id)
      await recordAccountDeletionEligibility(tx, {
        email: child.email.trim().toLowerCase(),
        googleSub: child.googleSub,
        hadPersonalTrial: Boolean(cycle && cycle !== 'TEAM_SEAT'),
        scope: 'TEAM_MEMBER',
        now,
      })
    }
  }

  // Cancel active auto-renewal flags on subscriptions before removing them
  await tx
    .update(subscriptions)
    .set({ autoRenew: false, cancelledAt: now, updatedAt: now })
    .where(inArray(subscriptions.userId, deletedIds))

  // Retain financial/invoice rows decoupled from deleted accounts (prevents delayed webhooks from reviving accounts)
  await decoupleAndRetainPayments(tx, deletedIds, deletedRef, 'Deleted Workspace')

  // Strictly tenant-scoped cleanup in FK-safe order
  await tx.delete(tallyVoucherFingerprints).where(eq(tallyVoucherFingerprints.tenantId, parentId))
  await tx.delete(tallyCorrectionLogs).where(eq(tallyCorrectionLogs.tenantId, parentId))
  await tx.delete(tallyLedgerMappings).where(eq(tallyLedgerMappings.tenantId, parentId))
  await tx.delete(workspaceAuditLogs).where(eq(workspaceAuditLogs.tenantId, parentId))

  await tx.delete(followUps).where(or(eq(followUps.tenantId, parentId), inArray(followUps.userId, deletedIds)))
  await tx.delete(punchRecords).where(or(eq(punchRecords.tenantId, parentId), inArray(punchRecords.userId, deletedIds)))
  await tx.delete(companies).where(or(eq(companies.tenantId, parentId), inArray(companies.userId, deletedIds)))

  await tx.delete(conversionLogs).where(inArray(conversionLogs.userId, deletedIds))
  await tx.delete(notifications).where(inArray(notifications.userId, deletedIds))
  await tx
    .update(supportReplies)
    .set({ authorId: null, authorName: 'Deleted User' })
    .where(inArray(supportReplies.authorId, deletedIds))
  await tx.delete(supportTickets).where(inArray(supportTickets.userId, deletedIds))

  await tx
    .delete(teamInvites)
    .where(
      or(
        eq(teamInvites.ownerId, parentId),
        sql`lower(${teamInvites.email}) IN (${sql.join(deletedEmails.map((e) => sql`${e}`), sql`, `)})`,
      ),
    )

  await tx
    .delete(pendingRegistrations)
    .where(sql`lower(${pendingRegistrations.email}) IN (${sql.join(deletedEmails.map((e) => sql`${e}`), sql`, `)})`)

  await tx.delete(passwordResets).where(inArray(passwordResets.userId, deletedIds))
  await tx.delete(loginHistory).where(inArray(loginHistory.userId, deletedIds))
  await tx.delete(subscriptionLogs).where(inArray(subscriptionLogs.userId, deletedIds))
  await tx.delete(subscriptions).where(inArray(subscriptions.userId, deletedIds))

  await tx
    .update(auditLogs)
    .set({
      actorId: null,
      actorEmail: 'deleted-user@redacted.local',
    })
    .where(
      or(
        inArray(auditLogs.actorId, deletedIds),
        sql`lower(${auditLogs.actorEmail}) IN (${sql.join(deletedEmails.map((e) => sql`${e}`), sql`, `)})`,
      ),
    )

  await tx
    .delete(emailLogs)
    .where(sql`lower(${emailLogs.toEmail}) IN (${sql.join(deletedEmails.map((e) => sql`${e}`), sql`, `)})`)

  await scrubEmailRateLimits(tx, deletedEmails)

  if (childIds.length > 0) {
    await tx.delete(users).where(and(inArray(users.id, childIds), eq(users.teamOwnerId, parentId)))
  }
  await tx.delete(users).where(eq(users.id, parentId))

  return {
    scope: 'PARENT',
    deletedUserIds: deletedIds,
    preservedCompanyCount: 0,
  }
}

export async function purgeLegacySoftDeletedUserIfPresent(emailOrSub: {
  email?: string
  googleSub?: string | null
}): Promise<void> {
  const email = emailOrSub.email?.trim().toLowerCase()
  const googleSub = emailOrSub.googleSub?.trim()
  if (!email && !googleSub) return

  await db.transaction(async (tx) => {
    const condition =
      email && googleSub
        ? or(sql`lower(${users.email}) = ${email}`, eq(users.googleSub, googleSub))
        : email
          ? sql`lower(${users.email}) = ${email}`
          : eq(users.googleSub, googleSub!)

    const matches = await tx
      .select()
      .from(users)
      .where(and(condition, sql`${users.deletedAt} IS NOT NULL`))
      .for('update')

    for (const legacyUser of matches) {
      await purgeUserAccountInTransaction(tx, legacyUser, { reason: 'Legacy soft-deleted cleanup on re-registration' })
    }
  })
}

export async function executeAccountDeletion(input: DeleteAccountInput): Promise<DeleteAccountResult> {
  const confirmationText = typeof input.confirmationText === 'string' ? input.confirmationText.trim() : ''
  if (confirmationText !== 'DELETE') {
    return { ok: false, code: 'CONFIRMATION_REQUIRED', error: 'Type DELETE to confirm permanent account deletion.' }
  }

  const now = new Date()
  const recentWindowMs = RECENT_AUTH_WINDOW_MS

  let postTxEmailPayload: { to: string; name: string } | null = null

  const txResult = await db.transaction(async (tx): Promise<DeleteAccountResult> => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${'delete-account:' + input.actorUserId}))`)

    const [targetUser] = await tx
      .select()
      .from(users)
      .where(eq(users.id, input.actorUserId))
      .limit(1)
      .for('update')

    if (!targetUser) {
      return {
        ok: true,
        alreadyDeleted: true,
        scope: null,
        deletedUserIds: [],
        preservedCompanyCount: 0,
      }
    }

    if (!targetUser.isActive || targetUser.deletedAt !== null) {
      return {
        ok: false,
        code: 'INACTIVE',
        error: 'This account is not active.',
      }
    }

    // Identity verification:
    // - Password accounts must enter current password.
    // - Google OAuth accounts may verify with current password OR (matching email + recent Google login <= 15m).
    const password = typeof input.password === 'string' ? input.password : ''
    const hasValidPassword = password.length > 0 && (await compare(password, targetUser.passwordHash))

    if (!hasValidPassword) {
      if (!targetUser.googleSub) {
        return {
          ok: false,
          code: 'INVALID_PASSWORD',
          error: 'Current password verification failed.',
        }
      }

      const confirmEmail = typeof input.confirmEmail === 'string' ? input.confirmEmail.trim().toLowerCase() : ''
      if (confirmEmail !== targetUser.email.trim().toLowerCase()) {
        return {
          ok: false,
          code: 'EMAIL_MISMATCH',
          error: 'Enter your exact Google account email address to confirm.',
        }
      }

      if (typeof input.authTimeMs !== 'number' || now.getTime() - input.authTimeMs > recentWindowMs) {
        return {
          ok: false,
          code: 'REAUTH_REQUIRED',
          error: 'Recent Google authentication is required. Click "Verify with Google" and try again.',
        }
      }
    }

    if (targetUser.role === 'SUPER_ADMIN') {
      const [{ total }] = await tx
        .select({ total: count() })
        .from(users)
        .where(
          and(
            eq(users.role, 'SUPER_ADMIN'),
            eq(users.isActive, true),
            isNull(users.deletedAt),
            ne(users.id, targetUser.id),
          ),
        )
      if (total < 1) {
        return {
          ok: false,
          code: 'LAST_SUPER_ADMIN',
          error: 'Cannot delete the only active Super Admin account.',
        }
      }
    }

    postTxEmailPayload = { to: targetUser.email, name: targetUser.name }

    const summary = await purgeUserAccountInTransaction(tx, targetUser, {
      now,
      reason: input.reason,
    })

    return {
      ok: true,
      alreadyDeleted: false,
      scope: summary.scope,
      deletedUserIds: summary.deletedUserIds,
      preservedCompanyCount: summary.preservedCompanyCount,
    }
  })

  // External email delivery happens strictly AFTER commit with retry and never alters transaction outcome
  if (txResult.ok && !txResult.alreadyDeleted && postTxEmailPayload) {
    const emailPayload: { to: string; name: string } = postTxEmailPayload
    await runWithRetry(async () => {
      await sendEmail({
        to: emailPayload.to,
        subject: 'Your TrackzySoft account has been permanently deleted',
        templateKey: 'account_deleted',
        text: `Hi ${emailPayload.name},\n\nYour TrackzySoft account and personal workspace data have been permanently deleted as requested. You may register again anytime if you decide to return.`,
      })
    })
  }

  return txResult
}
