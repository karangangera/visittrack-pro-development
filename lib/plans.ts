import { and, count, eq, gte, inArray, isNull, sql } from 'drizzle-orm'
import { db } from '@/lib/db'
import {
  companies,
  conversionLogs,
  coupons,
  features,
  notifications,
  planFeatures,
  plans,
  platformSettings,
  punchRecords,
  subscriptions,
  users,
} from '@/lib/db/schema'
import { sendEmail } from '@/lib/email'
import { ensurePlatformBootstrapped } from '@/lib/seed-platform'

export type FeaturePolicy = {
  enabled: boolean
  limitValue: number | null
  tierValue: string | null
  displayValue: string
}

export type UserEntitlements = {
  userId: string
  planCode: string
  planName: string
  subscriptionStatus: string
  billingCycle: string
  expiryDate: Date
  daysRemaining: number
  isExpired: boolean
  canAddData: boolean
  features: Record<string, FeaturePolicy>
}

export async function getSettingNumber(key: string, fallback: number): Promise<number> {
  await ensurePlatformBootstrapped()
  const [row] = await db.select().from(platformSettings).where(eq(platformSettings.key, key)).limit(1)
  const parsed = Number(row?.value)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback
}

export async function getSettingString(key: string, fallback = ''): Promise<string> {
  await ensurePlatformBootstrapped()
  const [row] = await db.select().from(platformSettings).where(eq(platformSettings.key, key)).limit(1)
  return row?.value ?? fallback
}

export async function getUserEntitlements(userId: string): Promise<UserEntitlements> {
  await ensurePlatformBootstrapped()
  const now = new Date()

  const [user] = await db
    .select({ role: users.role, teamOwnerId: users.teamOwnerId, name: users.name, email: users.email })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1)

  const billingOwnerId = user?.teamOwnerId || userId
  const [[sub], [ownerUser]] = await Promise.all([
    db.select().from(subscriptions).where(eq(subscriptions.userId, billingOwnerId)).limit(1),
    billingOwnerId === userId
      ? Promise.resolve([user])
      : db.select({ role: users.role, teamOwnerId: users.teamOwnerId, name: users.name, email: users.email }).from(users).where(eq(users.id, billingOwnerId)).limit(1),
  ])

  const allPlans = await db.select().from(plans)
  const planById = new Map(allPlans.map((p) => [p.id, p]))
  const trialPlan = allPlans.find((p) => p.code === 'TRIAL') ?? allPlans[0]

  const activePlan = (sub?.planId ? planById.get(sub.planId) : null) ?? trialPlan
  const expiryDate = sub?.expiryDate ?? new Date(0)
  const isExpired = !sub || !['TRIAL', 'ACTIVE'].includes(sub.status) || expiryDate <= now
  const daysRemaining = Math.max(0, Math.ceil((expiryDate.getTime() - now.getTime()) / 86_400_000))

  // Load feature matrix for activePlan
  const rows = await db
    .select({
      key: features.key,
      enabled: planFeatures.enabled,
      limitValue: planFeatures.limitValue,
      tierValue: planFeatures.tierValue,
      displayValue: planFeatures.displayValue,
    })
    .from(planFeatures)
    .innerJoin(features, eq(features.id, planFeatures.featureId))
    .where(eq(planFeatures.planId, activePlan.id))

  const featureMap: Record<string, FeaturePolicy> = {}
  for (const r of rows) {
    featureMap[r.key] = {
      enabled: isExpired ? false : r.enabled,
      limitValue: isExpired ? 0 : r.limitValue,
      tierValue: isExpired ? 'NO' : r.tierValue,
      displayValue: isExpired ? 'Expired' : r.displayValue,
    }
  }

  // Trigger 3-day / 1-day expiry reminder non-blocking for workspace owner only
  if (sub && !isExpired && ownerUser && daysRemaining <= 3 && ['TRIAL', 'ACTIVE'].includes(sub.status) && !user?.teamOwnerId) {
    void maybeSendExpiryReminder(sub, ownerUser, daysRemaining, activePlan.name)
  }

  return {
    userId,
    planCode: isExpired ? 'EXPIRED' : activePlan.code,
    planName: isExpired ? `${activePlan.name} (Expired)` : activePlan.name,
    subscriptionStatus: isExpired && sub?.status !== 'SUSPENDED' ? 'EXPIRED' : (sub?.status ?? 'EXPIRED'),
    billingCycle: sub?.billingCycle ?? 'TRIAL',
    expiryDate,
    daysRemaining,
    isExpired,
    canAddData: !isExpired,
    features: featureMap,
  }
}

async function maybeSendExpiryReminder(
  sub: typeof subscriptions.$inferSelect,
  user: { name: string; email: string },
  daysRemaining: number,
  planName: string,
) {
  try {
    if (daysRemaining <= 1 && !sub.reminder1dSentAt) {
      await db.update(subscriptions).set({ reminder1dSentAt: new Date() }).where(eq(subscriptions.id, sub.id))
      await db.insert(notifications).values({
        userId: sub.userId,
        title: `${planName} expires tomorrow`,
        body: `Your ${planName} subscription has ${daysRemaining} day(s) left. Upgrade now to avoid interruption.`,
        category: 'BILLING',
        linkUrl: '/upgrade',
      })
      await sendEmail({
        to: user.email,
        subject: `Reminder: Your TrackzySoft ${planName} expires in 1 day`,
        templateKey: 'trial_ending',
        text: `Hi ${user.name},\n\nYour ${planName} plan expires in ${daysRemaining} day(s). Visit Upgrade Plan to renew.`,
      })
    } else if (daysRemaining <= 3 && daysRemaining > 1 && !sub.reminder3dSentAt) {
      await db.update(subscriptions).set({ reminder3dSentAt: new Date() }).where(eq(subscriptions.id, sub.id))
      await db.insert(notifications).values({
        userId: sub.userId,
        title: `${planName} ends in ${daysRemaining} days`,
        body: `Your ${planName} access expires in ${daysRemaining} days. Upgrade anytime to keep your features active.`,
        category: 'BILLING',
        linkUrl: '/upgrade',
      })
      await sendEmail({
        to: user.email,
        subject: `Reminder: Your TrackzySoft ${planName} expires in ${daysRemaining} days`,
        templateKey: 'trial_ending',
        text: `Hi ${user.name},\n\nYour ${planName} plan expires in ${daysRemaining} days. Visit Upgrade Plan to continue smoothly.`,
      })
    }
  } catch {
    // Do not fail user page render if reminder logging fails
  }
}

export async function getMonthlyUsage(userId: string) {
  const [u] = await db.select({ teamOwnerId: users.teamOwnerId }).from(users).where(eq(users.id, userId)).limit(1)
  const tenantId = u?.teamOwnerId || userId
  const monthStart = new Date()
  monthStart.setDate(1)
  monthStart.setHours(0, 0, 0, 0)

  const tenantUsers = await db
    .select({ id: users.id })
    .from(users)
    .where(and(sql`(${users.id} = ${tenantId} OR ${users.teamOwnerId} = ${tenantId})`, isNull(users.deletedAt)))
  const tenantUserIds = tenantUsers.length ? tenantUsers.map((r) => r.id) : [tenantId]

  const [[compCount], [visitsMonth], [conversionsMonth], [teamCount]] = await Promise.all([
    db.select({ total: count() }).from(companies).where(and(eq(companies.tenantId, tenantId), isNull(companies.deletedAt))),
    db
      .select({ total: count() })
      .from(punchRecords)
      .where(and(eq(punchRecords.tenantId, tenantId), gte(punchRecords.createdAt, monthStart))),
    db
      .select({ total: count() })
      .from(conversionLogs)
      .where(
        and(
          inArray(conversionLogs.userId, tenantUserIds),
          eq(conversionLogs.status, 'SUCCESS'),
          gte(conversionLogs.createdAt, monthStart),
        ),
      ),
    db
      .select({ total: count() })
      .from(users)
      .where(and(eq(users.teamOwnerId, tenantId), isNull(users.deletedAt))),
  ])

  return {
    companiesUsed: compCount.total,
    visitsThisMonth: visitsMonth.total,
    conversionsThisMonth: conversionsMonth.total,
    teamMembersUsed: teamCount.total,
  }
}

export async function assertFeatureAllowed(userId: string, featureKey: string): Promise<{ entitlements: UserEntitlements; policy: FeaturePolicy }> {
  const entitlements = await getUserEntitlements(userId)
  if (entitlements.isExpired) {
    throw new Error('Your trial or subscription has expired. Please upgrade your plan to continue.')
  }
  const policy = entitlements.features[featureKey]
  if (!policy || !policy.enabled) {
    throw new Error(`This feature requires an upgraded plan. Please upgrade on the Upgrade Plan page.`)
  }
  return { entitlements, policy }
}

export async function validateCouponForPlan(codeRaw: string, planCode: string, grossAmountInr: number) {
  const code = codeRaw.trim().toUpperCase()
  if (!code) return { error: 'Enter a coupon code.' }
  const [coupon] = await db.select().from(coupons).where(eq(coupons.code, code)).limit(1)
  const now = new Date()
  if (!coupon || !coupon.isActive) return { error: 'Invalid or inactive coupon code.' }
  if (coupon.validFrom && coupon.validFrom > now) return { error: 'This coupon is not active yet.' }
  if (coupon.validUntil && coupon.validUntil < now) return { error: 'This coupon has expired.' }
  if (coupon.usageLimit !== null && coupon.usedCount >= coupon.usageLimit) {
    return { error: 'This coupon has reached its usage limit.' }
  }

  let applicable: string[] = []
  try {
    applicable = JSON.parse(coupon.applicablePlanCodes)
  } catch {
    applicable = []
  }
  if (applicable.length > 0 && !applicable.includes(planCode)) {
    return { error: `Coupon ${code} does not apply to the ${planCode} plan.` }
  }

  const discountInr =
    coupon.discountType === 'PERCENT'
      ? Math.min(grossAmountInr, Math.round((grossAmountInr * coupon.discountValue) / 100))
      : Math.min(grossAmountInr, coupon.discountValue)
  const finalAmountInr = Math.max(1, grossAmountInr - discountInr)

  return {
    ok: true as const,
    coupon,
    discountInr,
    finalAmountInr,
  }
}
