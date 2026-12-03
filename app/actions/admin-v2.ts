'use server'

import { randomBytes } from 'node:crypto'
import { hash } from 'bcryptjs'
import { and, count, desc, eq, gte, inArray, isNull, sql } from 'drizzle-orm'
import { revalidatePath } from 'next/cache'
import {
  AdminPermission,
  hasPermission,
  logAdminAudit,
  requireAdminActor,
  setImpersonationCookie,
} from '@/lib/admin-rbac'
import { db } from '@/lib/db'
import {
  announcements,
  companies,
  conversionLogs,
  coupons,
  emailTemplates,
  features,
  loginHistory,
  notifications,
  payments,
  planFeatures,
  plans,
  platformSettings,
  punchRecords,
  subscriptionLogs,
  subscriptions,
  supportReplies,
  supportTickets,
  users,
} from '@/lib/db/schema'
import { sendEmail } from '@/lib/email'
import { validateStrongPassword } from '@/lib/password'
import { getMonthlyUsage } from '@/lib/plans'

const clean = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')

export async function adminInspectUser(userId: string) {
  const actor = await requireAdminActor('users.view')
  const canViewDeletedCompanies = hasPermission(actor, 'companies.deleted.view')
  const [user] = await db.select().from(users).where(eq(users.id, userId)).limit(1)
  if (!user) throw new Error('User not found.')

  const [[sub], companyList, visitStats, usage, logins, paymentList] = await Promise.all([
    db
      .select({
        status: subscriptions.status,
        billingCycle: subscriptions.billingCycle,
        expiryDate: subscriptions.expiryDate,
        autoRenew: subscriptions.autoRenew,
        planCode: plans.code,
        planName: plans.name,
      })
      .from(subscriptions)
      .leftJoin(plans, eq(plans.id, subscriptions.planId))
      .where(eq(subscriptions.userId, userId))
      .limit(1),
    db
      .select()
      .from(companies)
      .where(canViewDeletedCompanies ? eq(companies.userId, userId) : and(eq(companies.userId, userId), isNull(companies.deletedAt)))
      .orderBy(desc(companies.createdAt)),
    db
      .select({ totalVisits: count() })
      .from(punchRecords)
      .where(eq(punchRecords.userId, userId)),
    getMonthlyUsage(userId),
    db
      .select()
      .from(loginHistory)
      .where(eq(loginHistory.userId, userId))
      .orderBy(desc(loginHistory.createdAt))
      .limit(15),
    db
      .select({
        id: payments.id,
        finalAmountInr: payments.finalAmountInr,
        status: payments.status,
        invoiceNumber: payments.invoiceNumber,
        createdAt: payments.createdAt,
      })
      .from(payments)
      .where(eq(payments.userId, userId))
      .orderBy(desc(payments.createdAt))
      .limit(10),
  ])

  return {
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      phone: user.phone,
      role: user.role,
      companyName: user.companyName,
      designation: user.designation,
      city: user.city,
      state: user.state,
      country: user.country,
      isActive: user.isActive,
      trialDaysLeft: user.trialDaysLeft,
      streakDays: user.streakDays,
      lastLoginAt: user.lastLoginAt?.toISOString() ?? null,
      deletedAt: user.deletedAt?.toISOString() ?? null,
      deletedReason: user.deletedReason,
      createdAt: user.createdAt.toISOString(),
    },
    subscription: sub
      ? {
          ...sub,
          expiryDate: sub.expiryDate.toISOString(),
        }
      : null,
    usage: {
      ...usage,
      totalVisitsAllTime: visitStats[0]?.totalVisits ?? 0,
    },
    canViewDeletedCompanies,
    companies: companyList.map((c) => ({
      id: c.id,
      name: c.name,
      city: c.city,
      priority: c.priority,
      contactPerson: c.contactPerson,
      phone: c.phone,
      isArchived: c.isArchived,
      deletedAt: c.deletedAt?.toISOString() ?? null,
      createdAt: c.createdAt.toISOString(),
    })),
    loginHistory: logins.map((l) => ({
      id: l.id,
      ipAddress: l.ipAddress,
      userAgent: l.userAgent,
      createdAt: l.createdAt.toISOString(),
    })),
    payments: paymentList.map((p) => ({
      ...p,
      createdAt: p.createdAt.toISOString(),
    })),
  }
}

export async function adminRestoreCompany(companyId: string) {
  const actor = await requireAdminActor('users.manage')
  if (!hasPermission(actor, 'companies.deleted.view')) {
    throw new Error('Permission required to view or restore deleted companies.')
  }
  const [restored] = await db
    .update(companies)
    .set({ deletedAt: null, deletedByUserId: null, isArchived: false })
    .where(eq(companies.id, companyId))
    .returning()
  if (!restored) throw new Error('Company not found.')
  await logAdminAudit({
    actor,
    action: 'COMPANY_RESTORED',
    targetType: 'COMPANY',
    targetId: companyId,
    details: { name: restored.name, userId: restored.userId },
  })
  revalidatePath('/admin/users')
  revalidatePath('/')
  revalidatePath('/companies')
  return { ok: true }
}

export async function adminSetUserStatus(userId: string, isActive: boolean) {
  const actor = await requireAdminActor('users.manage')
  const [target] = await db.select().from(users).where(eq(users.id, userId)).limit(1)
  if (!target || target.deletedAt !== null) throw new Error('Active user not found.')
  if (target.role === 'SUPER_ADMIN') throw new Error('Cannot suspend a Super Admin.')

  await db.update(users).set({ isActive, updatedAt: new Date() }).where(eq(users.id, userId))
  await logAdminAudit({
    actor,
    action: isActive ? 'USER_ACTIVATED' : 'USER_SUSPENDED',
    targetType: 'USER',
    targetId: userId,
    details: { email: target.email },
  })
  revalidatePath('/admin/users')
  return { ok: true }
}

export async function adminUpdateUserPassword(userId: string, customPassword?: string) {
  const actor = await requireAdminActor('users.manage')
  const [target] = await db.select().from(users).where(eq(users.id, userId)).limit(1)
  if (!target || target.deletedAt !== null) throw new Error('Active user not found.')
  if (target.role === 'SUPER_ADMIN' && target.id !== actor.id) {
    throw new Error('Cannot change another Super Admin password.')
  }

  let newPwd = typeof customPassword === 'string' && customPassword.trim() ? customPassword.trim() : ''
  let generated = false
  if (newPwd) {
    const err = validateStrongPassword(newPwd)
    if (err) throw new Error(err)
  } else {
    newPwd = `Vt#${randomBytes(6).toString('base64url')}9!`
    generated = true
  }

  const passwordHash = await hash(newPwd, 12)
  await db
    .update(users)
    .set({ passwordHash, mustChangePassword: generated, updatedAt: new Date() })
    .where(eq(users.id, userId))

  await sendEmail({
    to: target.email,
    subject: 'Your Trackzy password was updated by an administrator',
    templateKey: 'password_changed',
    text: `Hi ${target.name},\n\nAn administrator updated your Trackzy account password.`,
    credentials: {
      email: target.email,
      password: newPwd,
      note: generated ? 'This is a temporary password; you will be asked to update it on next login.' : undefined,
    },
  })

  await logAdminAudit({
    actor,
    action: 'USER_PASSWORD_UPDATED',
    targetType: 'USER',
    targetId: userId,
    details: { email: target.email, generated },
  })
  revalidatePath('/admin/users')
  return { ok: true, temporaryPassword: generated ? newPwd : null }
}

export async function adminExtendSubscription(userId: string, days: number, note?: string, grantFreePlanCode?: string) {
  const actor = await requireAdminActor('subscriptions.extend')
  if (!Number.isInteger(days) || days < 1 || days > 1825) {
    throw new Error('Days must be between 1 and 1825.')
  }
  const [target] = await db.select().from(users).where(eq(users.id, userId)).limit(1)
  if (!target || target.deletedAt !== null) throw new Error('User not found.')

  const [sub] = await db.select().from(subscriptions).where(eq(subscriptions.userId, userId)).limit(1)
  const oldExpiry = sub?.expiryDate ?? null
  const newExpiry = new Date(Math.max(Date.now(), oldExpiry?.getTime() ?? 0) + days * 86_400_000)

  let nextPlanId = sub?.planId ?? null
  let nextStatus: 'TRIAL' | 'ACTIVE' = sub?.status === 'ACTIVE' ? 'ACTIVE' : 'TRIAL'
  if (grantFreePlanCode) {
    const [p] = await db.select().from(plans).where(eq(plans.code, grantFreePlanCode)).limit(1)
    if (p) {
      nextPlanId = p.id
      nextStatus = p.code === 'TRIAL' ? 'TRIAL' : 'ACTIVE'
    }
  }

  await db.transaction(async (tx) => {
    if (sub) {
      await tx
        .update(subscriptions)
        .set({
          planId: nextPlanId,
          status: nextStatus,
          expiryDate: newExpiry,
          reminder3dSentAt: null,
          reminder1dSentAt: null,
          updatedAt: new Date(),
        })
        .where(eq(subscriptions.userId, userId))
    } else {
      await tx.insert(subscriptions).values({
        userId,
        planId: nextPlanId,
        status: nextStatus,
        expiryDate: newExpiry,
      })
    }

    await tx
      .update(users)
      .set({
        trialDaysLeft: Math.max(0, Math.ceil((newExpiry.getTime() - Date.now()) / 86_400_000)),
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId))

    await tx.insert(subscriptionLogs).values({
      userId,
      action: grantFreePlanCode ? 'FREE_PERIOD_GRANTED' : 'TRIAL_EXTENDED',
      oldExpiry,
      newExpiry,
      adminEmail: actor.email,
      notes: clean(note, 250) || `Extended by ${days} days`,
    })
  })

  await logAdminAudit({
    actor,
    action: grantFreePlanCode ? 'SUBSCRIPTION_FREE_GRANT' : 'SUBSCRIPTION_EXTENDED',
    targetType: 'USER',
    targetId: userId,
    details: { email: target.email, days, grantFreePlanCode: grantFreePlanCode || null },
  })
  revalidatePath('/admin/users')
  revalidatePath('/')
  return { ok: true, expiryDate: newExpiry.toISOString() }
}

export async function adminChangeUserPlan(userId: string, planCode: string, customExpiryDay?: string) {
  const actor = await requireAdminActor('users.manage')
  const [target] = await db.select().from(users).where(eq(users.id, userId)).limit(1)
  if (!target || target.deletedAt !== null) throw new Error('User not found.')

  const [plan] = await db.select().from(plans).where(eq(plans.code, planCode)).limit(1)
  if (!plan) throw new Error('Plan not found.')

  const [sub] = await db.select().from(subscriptions).where(eq(subscriptions.userId, userId)).limit(1)
  const oldExpiry = sub?.expiryDate ?? null
  let newExpiry = sub?.expiryDate && sub.expiryDate > new Date() ? sub.expiryDate : new Date(Date.now() + 30 * 86_400_000)

  if (customExpiryDay && /^\d{4}-\d{2}-\d{2}$/.test(customExpiryDay)) {
    newExpiry = new Date(`${customExpiryDay}T23:59:59.999+05:30`)
  }
  const status = newExpiry <= new Date() ? 'EXPIRED' : plan.code === 'TRIAL' ? 'TRIAL' : 'ACTIVE'

  await db.transaction(async (tx) => {
    if (sub) {
      await tx
        .update(subscriptions)
        .set({ planId: plan.id, status, expiryDate: newExpiry, updatedAt: new Date() })
        .where(eq(subscriptions.userId, userId))
    } else {
      await tx.insert(subscriptions).values({ userId, planId: plan.id, status, expiryDate: newExpiry })
    }
    await tx
      .update(users)
      .set({ trialDaysLeft: Math.max(0, Math.ceil((newExpiry.getTime() - Date.now()) / 86_400_000)), updatedAt: new Date() })
      .where(eq(users.id, userId))
    await tx.insert(subscriptionLogs).values({
      userId,
      action: 'ADMIN_PLAN_CHANGED',
      oldExpiry,
      newExpiry,
      adminEmail: actor.email,
      notes: `Plan set to ${plan.name}`,
    })
  })

  await logAdminAudit({
    actor,
    action: 'USER_PLAN_CHANGED',
    targetType: 'USER',
    targetId: userId,
    details: { email: target.email, planCode: plan.code, expiryDate: newExpiry.toISOString() },
  })
  revalidatePath('/admin/users')
  revalidatePath('/')
  return { ok: true }
}

export async function adminStartImpersonation(userId: string) {
  const actor = await requireAdminActor('users.manage')
  const [target] = await db.select().from(users).where(eq(users.id, userId)).limit(1)
  if (!target || target.deletedAt !== null || !target.isActive) {
    throw new Error('Cannot impersonate an inactive or deleted user.')
  }
  if (target.role !== 'FIELD_REP') {
    throw new Error('Impersonation is restricted to user accounts.')
  }
  await setImpersonationCookie(target.id)
  await logAdminAudit({
    actor,
    action: 'IMPERSONATE_START',
    targetType: 'USER',
    targetId: target.id,
    details: { targetEmail: target.email },
  })
  return { ok: true }
}

export async function adminUpdatePlan(input: {
  id: string
  name: string
  description: string
  monthlyPriceInr: number
  monthlyDiscountInr: number
  yearlyPriceInr: number
  yearlyDiscountPct: number
  trialDays: number
  isActive: boolean
}) {
  const actor = await requireAdminActor('plans.manage')
  const monthlyPriceInr = Math.max(0, Math.round(Number(input.monthlyPriceInr) || 0))
  const rawMonthlyDisc = Math.max(0, Math.round(Number(input.monthlyDiscountInr) || 0))
  const monthlyDiscountInr = monthlyPriceInr > 0 ? Math.min(monthlyPriceInr - 1, rawMonthlyDisc) : 0
  await db
    .update(plans)
    .set({
      name: clean(input.name, 60) || 'Plan',
      description: clean(input.description, 300),
      monthlyPriceInr,
      monthlyDiscountInr,
      yearlyPriceInr: Math.max(0, Math.round(Number(input.yearlyPriceInr) || 0)),
      yearlyDiscountPct: Math.min(90, Math.max(0, Math.round(Number(input.yearlyDiscountPct) || 0))),
      trialDays: Math.max(0, Math.round(Number(input.trialDays) || 0)),
      isActive: Boolean(input.isActive),
      updatedAt: new Date(),
    })
    .where(eq(plans.id, input.id))

  await logAdminAudit({ actor, action: 'PLAN_UPDATED', targetType: 'PLAN', targetId: input.id, details: { name: input.name, monthlyPriceInr, monthlyDiscountInr } })
  revalidatePath('/admin/plans')
  revalidatePath('/upgrade')
  revalidatePath('/')
  return { ok: true }
}

export async function adminCreatePlan(input: {
  code: string
  name: string
  description: string
  monthlyPriceInr: number
  monthlyDiscountInr?: number
  yearlyPriceInr: number
  yearlyDiscountPct: number
  trialDays: number
}) {
  const actor = await requireAdminActor('plans.manage')
  const code = clean(input.code, 30).toUpperCase().replace(/[^A-Z0-9_]/g, '_')
  const name = clean(input.name, 60)
  if (code.length < 2 || name.length < 2) throw new Error('Plan code and name are required.')

  const monthlyPriceInr = Math.max(0, Math.round(Number(input.monthlyPriceInr) || 0))
  const rawMonthlyDisc = Math.max(0, Math.round(Number(input.monthlyDiscountInr) || 0))
  const monthlyDiscountInr = monthlyPriceInr > 0 ? Math.min(monthlyPriceInr - 1, rawMonthlyDisc) : 0

  const [created] = await db
    .insert(plans)
    .values({
      code,
      name,
      description: clean(input.description, 300),
      monthlyPriceInr,
      monthlyDiscountInr,
      yearlyPriceInr: Math.max(0, Math.round(Number(input.yearlyPriceInr) || 0)),
      yearlyDiscountPct: Math.min(90, Math.max(0, Math.round(Number(input.yearlyDiscountPct) || 0))),
      trialDays: Math.max(0, Math.round(Number(input.trialDays) || 0)),
      isSystem: false,
      isActive: true,
      sortOrder: 10,
    })
    .returning()

  // Seed default disabled feature matrix rows for the new plan
  const allFeat = await db.select().from(features)
  for (const f of allFeat) {
    await db.insert(planFeatures).values({
      planId: created.id,
      featureId: f.id,
      enabled: false,
      limitValue: 0,
      tierValue: 'NO',
      displayValue: 'No',
    })
  }

  await logAdminAudit({ actor, action: 'PLAN_CREATED', targetType: 'PLAN', targetId: created.id, details: { code, name } })
  revalidatePath('/admin/plans')
  revalidatePath('/upgrade')
  return { ok: true }
}

export async function adminUpdatePlanFeature(input: {
  planId: string
  featureId: string
  enabled: boolean
  limitValue: number | null
  tierValue: string | null
  displayValue: string
}) {
  const actor = await requireAdminActor('plans.manage')
  await db
    .insert(planFeatures)
    .values({
      planId: input.planId,
      featureId: input.featureId,
      enabled: Boolean(input.enabled),
      limitValue: input.limitValue,
      tierValue: input.tierValue,
      displayValue: clean(input.displayValue, 60) || (input.enabled ? 'Yes' : 'No'),
    })
    .onConflictDoUpdate({
      target: [planFeatures.planId, planFeatures.featureId],
      set: {
        enabled: Boolean(input.enabled),
        limitValue: input.limitValue,
        tierValue: input.tierValue,
        displayValue: clean(input.displayValue, 60) || (input.enabled ? 'Yes' : 'No'),
      },
    })

  await logAdminAudit({
    actor,
    action: 'PLAN_FEATURE_UPDATED',
    targetType: 'PLAN_FEATURE',
    targetId: `${input.planId}:${input.featureId}`,
    details: { enabled: input.enabled, limitValue: input.limitValue, displayValue: input.displayValue },
  })
  revalidatePath('/admin/plans')
  revalidatePath('/upgrade')
  return { ok: true }
}

export async function adminCreateFeature(input: {
  key: string
  name: string
  description?: string
  valueType: 'BOOLEAN' | 'LIMIT' | 'TIER'
  category?: string
}) {
  const actor = await requireAdminActor('plans.manage')
  const key = clean(input.key, 50).toLowerCase().replace(/[^a-z0-9_]/g, '_')
  const name = clean(input.name, 100)
  if (key.length < 3 || name.length < 2) throw new Error('Feature key and name are required.')

  const [created] = await db
    .insert(features)
    .values({
      key,
      name,
      description: clean(input.description, 250),
      valueType: input.valueType,
      category: clean(input.category, 40) || 'Custom',
      sortOrder: 50,
    })
    .returning()

  const allPlans = await db.select().from(plans)
  for (const p of allPlans) {
    await db.insert(planFeatures).values({
      planId: p.id,
      featureId: created.id,
      enabled: p.code === 'PRO',
      limitValue: input.valueType === 'LIMIT' ? (p.code === 'PRO' ? null : 0) : null,
      tierValue: p.code === 'PRO' ? 'YES' : 'NO',
      displayValue: p.code === 'PRO' ? 'Yes' : 'No',
    })
  }

  await logAdminAudit({ actor, action: 'FEATURE_CREATED', targetType: 'FEATURE', targetId: created.id, details: { key, name } })
  revalidatePath('/admin/plans')
  return { ok: true }
}

export async function adminCreateCoupon(input: {
  code: string
  description?: string
  discountType: 'PERCENT' | 'FLAT'
  discountValue: number
  validFrom?: string
  validUntil?: string
  usageLimit?: number | null
  applicablePlanCodes: string[]
}) {
  const actor = await requireAdminActor('coupons.manage')
  const code = clean(input.code, 30).toUpperCase().replace(/[^A-Z0-9_-]/g, '')
  if (code.length < 3) throw new Error('Coupon code must be at least 3 characters.')
  const discountValue = Math.round(Number(input.discountValue) || 0)
  if (discountValue <= 0) throw new Error('Discount value must be greater than 0.')
  if (input.discountType === 'PERCENT' && discountValue > 95) throw new Error('Percent discount cannot exceed 95%.')

  const [created] = await db
    .insert(coupons)
    .values({
      code,
      description: clean(input.description, 200),
      discountType: input.discountType,
      discountValue,
      validFrom: input.validFrom ? new Date(input.validFrom) : null,
      validUntil: input.validUntil ? new Date(`${input.validUntil}T23:59:59+05:30`) : null,
      usageLimit: input.usageLimit && input.usageLimit > 0 ? Math.round(input.usageLimit) : null,
      applicablePlanCodes: JSON.stringify(input.applicablePlanCodes.length ? input.applicablePlanCodes : ['PLUS', 'PRO']),
      isActive: true,
    })
    .returning()

  await logAdminAudit({ actor, action: 'COUPON_CREATED', targetType: 'COUPON', targetId: created.id, details: { code, discountValue } })
  revalidatePath('/admin/coupons')
  return { ok: true }
}

export async function adminToggleCoupon(couponId: string, isActive: boolean) {
  const actor = await requireAdminActor('coupons.manage')
  await db.update(coupons).set({ isActive }).where(eq(coupons.id, couponId))
  await logAdminAudit({ actor, action: 'COUPON_TOGGLED', targetType: 'COUPON', targetId: couponId, details: { isActive } })
  revalidatePath('/admin/coupons')
  return { ok: true }
}

export async function adminDeleteCoupon(couponId: string) {
  const actor = await requireAdminActor('coupons.manage')
  await db.delete(coupons).where(eq(coupons.id, couponId))
  await logAdminAudit({ actor, action: 'COUPON_DELETED', targetType: 'COUPON', targetId: couponId })
  revalidatePath('/admin/coupons')
  return { ok: true }
}

export async function adminMarkPaymentRefunded(paymentId: string) {
  const actor = await requireAdminActor('payments.view')
  const [pay] = await db.select().from(payments).where(eq(payments.id, paymentId)).limit(1)
  if (!pay) throw new Error('Payment not found.')
  await db.update(payments).set({ status: 'REFUNDED' }).where(eq(payments.id, paymentId))
  await logAdminAudit({ actor, action: 'PAYMENT_MARKED_REFUNDED', targetType: 'PAYMENT', targetId: paymentId })
  revalidatePath('/admin/payments')
  return { ok: true }
}

export async function adminSendPaymentReminder(paymentId: string) {
  const actor = await requireAdminActor('payments.view')
  const [pay] = await db
    .select({ id: payments.id, userId: payments.userId, finalAmountInr: payments.finalAmountInr, email: users.email, name: users.name })
    .from(payments)
    .innerJoin(users, eq(users.id, payments.userId))
    .where(eq(payments.id, paymentId))
    .limit(1)
  if (!pay) throw new Error('Payment not found.')
  await sendEmail({
    to: pay.email,
    subject: 'Complete your Trackzy upgrade payment',
    templateKey: 'payment_failure',
    text: `Hi ${pay.name},\n\nWe noticed your recent payment of Rs ${pay.finalAmountInr} did not complete. Please visit the Upgrade Plan page to retry.`,
  })
  await db.insert(notifications).values({
    userId: pay.userId,
    title: 'Payment reminder',
    body: `Your recent upgrade payment (Rs ${pay.finalAmountInr}) needs attention. Retry on the Upgrade page.`,
    category: 'BILLING',
    linkUrl: '/upgrade',
  })
  await logAdminAudit({ actor, action: 'PAYMENT_REMINDER_SENT', targetType: 'PAYMENT', targetId: paymentId, details: { email: pay.email } })
  return { ok: true }
}

export async function adminBroadcastAnnouncement(input: {
  title: string
  body: string
  targetPlanCode: string | null
  sendEmailFlag: boolean
}) {
  const actor = await requireAdminActor('announcements.manage')
  const title = clean(input.title, 150)
  const body = clean(input.body, 2000)
  if (title.length < 3 || body.length < 5) throw new Error('Title and message are required.')

  const [created] = await db
    .insert(announcements)
    .values({
      title,
      body,
      targetPlanCode: input.targetPlanCode || null,
      sendEmail: Boolean(input.sendEmailFlag),
      createdByEmail: actor.email,
    })
    .returning()

  let targetUsers = await db
    .select({ id: users.id, email: users.email, name: users.name, planCode: plans.code })
    .from(users)
    .leftJoin(subscriptions, eq(subscriptions.userId, users.id))
    .leftJoin(plans, eq(plans.id, subscriptions.planId))
    .where(and(eq(users.role, 'FIELD_REP'), eq(users.isActive, true), isNull(users.deletedAt)))

  if (input.targetPlanCode) {
    targetUsers = targetUsers.filter((u) => (u.planCode || 'TRIAL') === input.targetPlanCode)
  }

  if (targetUsers.length > 0) {
    await db.insert(notifications).values(
      targetUsers.map((u) => ({
        userId: u.id,
        title,
        body,
        category: 'ANNOUNCEMENT',
        linkUrl: '/notifications',
      })),
    )
    if (input.sendEmailFlag) {
      await Promise.all(
        targetUsers.slice(0, 100).map((u) =>
          sendEmail({
            to: u.email,
            subject: `[Trackzy] ${title}`,
            templateKey: 'announcement',
            text: `Hi ${u.name},\n\n${body}`,
          }),
        ),
      )
    }
  }

  await logAdminAudit({
    actor,
    action: 'ANNOUNCEMENT_BROADCAST',
    targetType: 'ANNOUNCEMENT',
    targetId: created.id,
    details: { title, targetPlanCode: input.targetPlanCode, recipients: targetUsers.length },
  })
  revalidatePath('/admin/communications')
  revalidatePath('/notifications')
  return { ok: true, recipients: targetUsers.length }
}

export async function adminUpdateEmailTemplate(input: { key: string; subject: string; bodyText: string }) {
  const actor = await requireAdminActor('announcements.manage')
  await db
    .update(emailTemplates)
    .set({
      subject: clean(input.subject, 200),
      bodyText: clean(input.bodyText, 4000),
      updatedAt: new Date(),
    })
    .where(eq(emailTemplates.key, input.key))

  await logAdminAudit({ actor, action: 'EMAIL_TEMPLATE_UPDATED', targetType: 'TEMPLATE', targetId: input.key })
  revalidatePath('/admin/communications')
  return { ok: true }
}

export async function adminReplySupportTicket(input: { ticketId: string; message: string; status: string }) {
  const actor = await requireAdminActor('support.manage')
  const msg = clean(input.message, 2000)
  const [ticket] = await db.select().from(supportTickets).where(eq(supportTickets.id, input.ticketId)).limit(1)
  if (!ticket) throw new Error('Ticket not found.')

  await db.transaction(async (tx) => {
    if (msg) {
      await tx.insert(supportReplies).values({
        ticketId: ticket.id,
        authorId: actor.id,
        authorRole: actor.role,
        authorName: actor.name,
        message: msg,
      })
    }
    await tx
      .update(supportTickets)
      .set({ status: input.status, updatedAt: new Date() })
      .where(eq(supportTickets.id, ticket.id))
    await tx.insert(notifications).values({
      userId: ticket.userId,
      title: `Support ticket updated: ${ticket.subject}`,
      body: msg ? `Reply from ${actor.name}: ${msg.slice(0, 120)}` : `Status changed to ${input.status}`,
      category: 'SUPPORT',
      linkUrl: '/support',
    })
  })

  await logAdminAudit({
    actor,
    action: 'SUPPORT_TICKET_UPDATED',
    targetType: 'TICKET',
    targetId: ticket.id,
    details: { status: input.status },
  })
  revalidatePath('/admin/support')
  revalidatePath('/support')
  return { ok: true }
}

export async function adminSaveSettings(entries: Record<string, string>) {
  const actor = await requireAdminActor('settings.manage')
  const allowedKeys = ['default_trial_days', 'max_upload_mb', 'maintenance_mode', 'app_name', 'support_email']
  for (const key of allowedKeys) {
    if (key in entries) {
      await db
        .insert(platformSettings)
        .values({ key, value: clean(entries[key], 200), updatedAt: new Date() })
        .onConflictDoUpdate({
          target: platformSettings.key,
          set: { value: clean(entries[key], 200), updatedAt: new Date() },
        })
    }
  }
  await logAdminAudit({ actor, action: 'PLATFORM_SETTINGS_UPDATED', targetType: 'SETTINGS', details: entries })
  revalidatePath('/admin/settings')
  revalidatePath('/admin/plans')
  return { ok: true }
}

export async function adminCreateSubAdmin(input: {
  name: string
  email: string
  password: string
  permissions: AdminPermission[]
}) {
  const actor = await requireAdminActor('subadmins.manage')
  const name = clean(input.name, 100)
  const email = clean(input.email, 254).toLowerCase()
  if (name.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Valid name and email are required.')
  }
  const pwdErr = validateStrongPassword(input.password)
  if (pwdErr) throw new Error(pwdErr)

  const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1)
  if (existing) throw new Error('An account with this email already exists.')

  const passwordHash = await hash(input.password, 12)
  const [created] = await db
    .insert(users)
    .values({
      name,
      email,
      passwordHash,
      role: 'SUB_ADMIN',
      permissionsJson: JSON.stringify(input.permissions),
      isActive: true,
    })
    .returning()

  await sendEmail({
    to: email,
    subject: 'Welcome to Trackzy Admin Portal',
    templateKey: 'welcome',
    text: `Hi ${name},\n\nYou have been added as a Sub-Admin on Trackzy.`,
    credentials: {
      email,
      password: input.password,
      note: 'Use these login details to sign in to Trackzy.',
    },
  })

  await logAdminAudit({
    actor,
    action: 'SUB_ADMIN_CREATED',
    targetType: 'USER',
    targetId: created.id,
    details: { email, permissions: input.permissions },
  })
  revalidatePath('/admin/sub-admins')
  return { ok: true }
}

export async function adminUpdateSubAdminPermissions(userId: string, permissions: AdminPermission[], isActive: boolean) {
  const actor = await requireAdminActor('subadmins.manage')
  const [target] = await db.select().from(users).where(and(eq(users.id, userId), eq(users.role, 'SUB_ADMIN'))).limit(1)
  if (!target) throw new Error('Sub-Admin not found.')

  await db
    .update(users)
    .set({ permissionsJson: JSON.stringify(permissions), isActive, updatedAt: new Date() })
    .where(eq(users.id, userId))

  await logAdminAudit({
    actor,
    action: 'SUB_ADMIN_UPDATED',
    targetType: 'USER',
    targetId: userId,
    details: { email: target.email, permissions, isActive },
  })
  revalidatePath('/admin/sub-admins')
  return { ok: true }
}
