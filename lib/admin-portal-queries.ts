import { and, count, desc, eq, gte, isNotNull, isNull, lte, sql } from 'drizzle-orm'
import { db } from '@/lib/db'
import {
  announcements,
  auditLogs,
  companies,
  conversionLogs,
  coupons,
  emailLogs,
  emailTemplates,
  errorLogs,
  features,
  payments,
  planFeatures,
  plans,
  platformSettings,
  punchRecords,
  subscriptions,
  supportReplies,
  supportTickets,
  users,
} from '@/lib/db/schema'

export async function getAdminDashboardData() {
  const now = new Date()
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1)
  const sevenDaysAhead = new Date(now.getTime() + 7 * 86_400_000)
  const sevenDaysAgo = new Date(now.getTime() - 7 * 86_400_000)

  const [
    [userStats],
    [newSignups],
    [revenueStats],
    mrrRows,
    expiringSoon,
    failedPayments,
    conversionFailures,
    recentAudit,
  ] = await Promise.all([
    db
      .select({
        totalUsers: sql<number>`count(*) filter (where ${users.role} = 'FIELD_REP')::int`,
        activeUsers: sql<number>`count(*) filter (where ${users.role} = 'FIELD_REP' and ${users.isActive} = true and ${users.deletedAt} is null)::int`,
        deletedUsers: sql<number>`count(*) filter (where ${users.deletedAt} is not null)::int`,
      })
      .from(users),
    db
      .select({ total: count() })
      .from(users)
      .where(and(eq(users.role, 'FIELD_REP'), gte(users.createdAt, sevenDaysAgo))),
    db
      .select({
        totalRevenue: sql<number>`coalesce(sum(${payments.finalAmountInr}) filter (where ${payments.status} = 'PAID'), 0)::int`,
        monthRevenue: sql<number>`coalesce(sum(${payments.finalAmountInr}) filter (where ${payments.status} = 'PAID' and ${payments.paidAt} >= ${monthStart}), 0)::int`,
      })
      .from(payments),
    db
      .select({
        status: subscriptions.status,
        expiryDate: subscriptions.expiryDate,
        billingCycle: subscriptions.billingCycle,
        planCode: plans.code,
        monthlyPrice: plans.monthlyPriceInr,
        yearlyPrice: plans.yearlyPriceInr,
      })
      .from(subscriptions)
      .innerJoin(users, eq(users.id, subscriptions.userId))
      .leftJoin(plans, eq(plans.id, subscriptions.planId))
      .where(and(eq(users.role, 'FIELD_REP'), isNull(users.deletedAt))),
    db
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        status: subscriptions.status,
        expiryDate: subscriptions.expiryDate,
        planName: plans.name,
      })
      .from(subscriptions)
      .innerJoin(users, eq(users.id, subscriptions.userId))
      .leftJoin(plans, eq(plans.id, subscriptions.planId))
      .where(
        and(
          eq(users.role, 'FIELD_REP'),
          isNull(users.deletedAt),
          gte(subscriptions.expiryDate, now),
          lte(subscriptions.expiryDate, sevenDaysAhead),
        ),
      )
      .orderBy(subscriptions.expiryDate),
    db
      .select({
        id: payments.id,
        email: users.email,
        amountInr: payments.finalAmountInr,
        reason: payments.failureReason,
        createdAt: payments.createdAt,
      })
      .from(payments)
      .innerJoin(users, eq(users.id, payments.userId))
      .where(eq(payments.status, 'FAILED'))
      .orderBy(desc(payments.createdAt)),
    db
      .select({
        fileType: conversionLogs.fileType,
        total: count(),
        failed: sql<number>`count(*) filter (where ${conversionLogs.status} = 'FAILED')::int`,
      })
      .from(conversionLogs)
      .groupBy(conversionLogs.fileType),
    db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(500),
  ])

  let trialCount = 0
  let expiredCount = 0
  let paidActiveCount = 0
  let mrrInr = 0

  for (const s of mrrRows) {
    if (s.expiryDate <= now || s.status === 'EXPIRED' || s.status === 'SUSPENDED') {
      expiredCount += 1
    } else if (s.status === 'TRIAL') {
      trialCount += 1
    } else if (s.status === 'ACTIVE') {
      paidActiveCount += 1
      mrrInr += s.billingCycle === 'YEARLY' ? Math.round((s.yearlyPrice ?? 0) / 12) : (s.monthlyPrice ?? 0)
    }
  }

  return {
    kpis: {
      totalUsers: userStats?.totalUsers ?? 0,
      activeUsers: userStats?.activeUsers ?? 0,
      trialUsers: trialCount,
      expiredUsers: expiredCount,
      deletedUsers: userStats?.deletedUsers ?? 0,
      paidActiveUsers: paidActiveCount,
      newSignups7d: newSignups?.total ?? 0,
      mrrInr,
      totalRevenueInr: revenueStats?.totalRevenue ?? 0,
      monthRevenueInr: revenueStats?.monthRevenue ?? 0,
    },
    expiringSoon: expiringSoon.map((r) => ({ ...r, expiryDate: r.expiryDate.toISOString() })),
    failedPayments: failedPayments.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })),
    conversionAttention: conversionFailures,
    recentAudit: recentAudit.map((a) => ({ ...a, createdAt: a.createdAt.toISOString() })),
  }
}

export async function getAdminUsersList() {
  const [rows, compCounts, visitCounts, convCounts, allPlans] = await Promise.all([
    db
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        phone: users.phone,
        role: users.role,
        isActive: users.isActive,
        deletedAt: users.deletedAt,
        deletedReason: users.deletedReason,
        lastLoginAt: users.lastLoginAt,
        createdAt: users.createdAt,
        subStatus: subscriptions.status,
        expiryDate: subscriptions.expiryDate,
        planCode: plans.code,
        planName: plans.name,
      })
      .from(users)
      .leftJoin(subscriptions, eq(subscriptions.userId, users.id))
      .leftJoin(plans, eq(plans.id, subscriptions.planId))
      .where(eq(users.role, 'FIELD_REP'))
      .orderBy(desc(users.createdAt)),
    db.select({ userId: companies.userId, total: count() }).from(companies).groupBy(companies.userId),
    db.select({ userId: punchRecords.userId, total: count() }).from(punchRecords).groupBy(punchRecords.userId),
    db
      .select({ userId: conversionLogs.userId, total: count() })
      .from(conversionLogs)
      .where(eq(conversionLogs.status, 'SUCCESS'))
      .groupBy(conversionLogs.userId),
    db.select({ code: plans.code, name: plans.name }).from(plans).orderBy(plans.sortOrder),
  ])

  const cMap = new Map(compCounts.map((r) => [r.userId, r.total]))
  const vMap = new Map(visitCounts.map((r) => [r.userId, r.total]))
  const xMap = new Map(convCounts.map((r) => [r.userId, r.total]))

  return {
    plans: allPlans,
    users: rows.map((u) => ({
      ...u,
      createdAt: u.createdAt.toISOString(),
      lastLoginAt: u.lastLoginAt?.toISOString() ?? null,
      deletedAt: u.deletedAt?.toISOString() ?? null,
      expiryDate: u.expiryDate?.toISOString() ?? null,
      companyCount: cMap.get(u.id) ?? 0,
      visitCount: vMap.get(u.id) ?? 0,
      conversionCount: xMap.get(u.id) ?? 0,
    })),
  }
}

export async function getAdminPlansAndFeatures() {
  const [allPlans, allFeatures, allCells, settingsRows] = await Promise.all([
    db.select().from(plans).orderBy(plans.sortOrder, plans.name),
    db.select().from(features).orderBy(features.sortOrder, features.name),
    db.select().from(planFeatures),
    db.select().from(platformSettings),
  ])
  const settings = Object.fromEntries(settingsRows.map((s) => [s.key, s.value]))
  return {
    plans: allPlans.map((p) => ({ ...p, createdAt: p.createdAt.toISOString(), updatedAt: p.updatedAt.toISOString() })),
    features: allFeatures.map((f) => ({ ...f, createdAt: f.createdAt.toISOString() })),
    cells: allCells,
    defaultTrialDays: Number(settings.default_trial_days || 60),
  }
}

export async function getAdminUsageAndMonitor() {
  const monthStart = new Date()
  monthStart.setDate(1)
  monthStart.setHours(0, 0, 0, 0)

  const [convSummary, userRows, compCounts, monthVisits, monthConvs, planLimits] = await Promise.all([
    db
      .select({
        fileType: conversionLogs.fileType,
        total: count(),
        success: sql<number>`count(*) filter (where ${conversionLogs.status} = 'SUCCESS')::int`,
        failed: sql<number>`count(*) filter (where ${conversionLogs.status} = 'FAILED')::int`,
        avgMs: sql<number>`coalesce(avg(${conversionLogs.durationMs}), 0)::int`,
      })
      .from(conversionLogs)
      .groupBy(conversionLogs.fileType),
    db
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        planId: subscriptions.planId,
        planCode: plans.code,
        planName: plans.name,
      })
      .from(users)
      .leftJoin(subscriptions, eq(subscriptions.userId, users.id))
      .leftJoin(plans, eq(plans.id, subscriptions.planId))
      .where(and(eq(users.role, 'FIELD_REP'), isNull(users.deletedAt))),
    db.select({ userId: companies.userId, total: count() }).from(companies).groupBy(companies.userId),
    db.select({ userId: punchRecords.userId, total: count() }).from(punchRecords).where(gte(punchRecords.createdAt, monthStart)).groupBy(punchRecords.userId),
    db.select({ userId: conversionLogs.userId, total: count() }).from(conversionLogs).where(and(eq(conversionLogs.status, 'SUCCESS'), gte(conversionLogs.createdAt, monthStart))).groupBy(conversionLogs.userId),
    db
      .select({ planId: planFeatures.planId, key: features.key, limitValue: planFeatures.limitValue })
      .from(planFeatures)
      .innerJoin(features, eq(features.id, planFeatures.featureId)),
  ])

  const cMap = new Map(compCounts.map((r) => [r.userId, r.total]))
  const vMap = new Map(monthVisits.map((r) => [r.userId, r.total]))
  const xMap = new Map(monthConvs.map((r) => [r.userId, r.total]))
  const limMap = new Map(planLimits.map((l) => [`${l.planId}:${l.key}`, l.limitValue]))

  const perUser = userRows.map((u) => {
    const compUsed = cMap.get(u.id) ?? 0
    const visitUsed = vMap.get(u.id) ?? 0
    const convUsed = xMap.get(u.id) ?? 0
    const compLim = u.planId ? limMap.get(`${u.planId}:companies_limit`) ?? null : 10
    const visitLim = u.planId ? limMap.get(`${u.planId}:visits_per_month`) ?? null : 50
    const convLim = u.planId ? limMap.get(`${u.planId}:doc_to_excel_per_month`) ?? null : 0

    const nearLimit =
      (compLim && compLim > 0 && compUsed / compLim >= 0.75) ||
      (visitLim && visitLim > 0 && visitUsed / visitLim >= 0.75) ||
      (convLim && convLim > 0 && convUsed / convLim >= 0.75)

    return {
      ...u,
      compUsed,
      compLim,
      visitUsed,
      visitLim,
      convUsed,
      convLim,
      nearLimit: Boolean(nearLimit),
    }
  })

  return {
    conversionByType: convSummary,
    perUser,
  }
}

export async function getAdminReportsData(from: string, to: string) {
  const fromDate = new Date(`${from}T00:00:00+05:30`)
  const toDate = new Date(`${to}T23:59:59.999+05:30`)

  const [signups, paidPayments, planDist, convStats, subStatusStats] = await Promise.all([
    db
      .select({ total: count() })
      .from(users)
      .where(and(eq(users.role, 'FIELD_REP'), gte(users.createdAt, fromDate), lte(users.createdAt, toDate))),
    db
      .select({
        count: count(),
        revenueInr: sql<number>`coalesce(sum(${payments.finalAmountInr}), 0)::int`,
      })
      .from(payments)
      .where(and(eq(payments.status, 'PAID'), gte(payments.paidAt, fromDate), lte(payments.paidAt, toDate))),
    db
      .select({
        planName: plans.name,
        planCode: plans.code,
        total: count(),
      })
      .from(subscriptions)
      .leftJoin(plans, eq(plans.id, subscriptions.planId))
      .groupBy(plans.name, plans.code),
    db
      .select({
        total: count(),
        success: sql<number>`count(*) filter (where ${conversionLogs.status} = 'SUCCESS')::int`,
      })
      .from(conversionLogs)
      .where(and(gte(conversionLogs.createdAt, fromDate), lte(conversionLogs.createdAt, toDate))),
    db
      .select({
        totalReps: sql<number>`count(*)::int`,
        cancelled: sql<number>`count(*) filter (where ${subscriptions.autoRenew} = false)::int`,
        activePaid: sql<number>`count(*) filter (where ${subscriptions.status} = 'ACTIVE')::int`,
      })
      .from(subscriptions),
  ])

  const totalReps = subStatusStats[0]?.totalReps || 1
  const churnRatePct = Math.round(((subStatusStats[0]?.cancelled ?? 0) / totalReps) * 100)
  const trialToPaidPct = Math.round(((subStatusStats[0]?.activePaid ?? 0) / totalReps) * 100)

  return {
    from,
    to,
    signups: signups[0]?.total ?? 0,
    paymentsCount: paidPayments[0]?.count ?? 0,
    revenueInr: paidPayments[0]?.revenueInr ?? 0,
    churnRatePct,
    trialToPaidPct,
    conversionsTotal: convStats[0]?.total ?? 0,
    conversionsSuccess: convStats[0]?.success ?? 0,
    planDistribution: planDist.map((p) => ({ planName: p.planName || 'Trial', planCode: p.planCode || 'TRIAL', total: p.total })),
  }
}

export async function getAdminCommunicationsData() {
  const [annList, tplList] = await Promise.all([
    db.select().from(announcements).orderBy(desc(announcements.createdAt)).limit(30),
    db.select().from(emailTemplates).orderBy(emailTemplates.key),
  ])
  return {
    announcements: annList.map((a) => ({ ...a, createdAt: a.createdAt.toISOString() })),
    templates: tplList.map((t) => ({ ...t, updatedAt: t.updatedAt.toISOString() })),
  }
}

export async function getAdminSupportData() {
  const [tickets, replies] = await Promise.all([
    db
      .select({
        id: supportTickets.id,
        userId: supportTickets.userId,
        userName: users.name,
        userEmail: users.email,
        subject: supportTickets.subject,
        category: supportTickets.category,
        priority: supportTickets.priority,
        status: supportTickets.status,
        message: supportTickets.message,
        createdAt: supportTickets.createdAt,
        updatedAt: supportTickets.updatedAt,
      })
      .from(supportTickets)
      .innerJoin(users, eq(users.id, supportTickets.userId))
      .orderBy(desc(supportTickets.updatedAt)),
    db.select().from(supportReplies).orderBy(supportReplies.createdAt),
  ])
  const replyMap = new Map<string, typeof replies>()
  for (const r of replies) {
    const arr = replyMap.get(r.ticketId) ?? []
    arr.push(r)
    replyMap.set(r.ticketId, arr)
  }
  return tickets.map((t) => ({
    ...t,
    createdAt: t.createdAt.toISOString(),
    updatedAt: t.updatedAt.toISOString(),
    replies: (replyMap.get(t.id) ?? []).map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })),
  }))
}

export async function getAdminAuditAndHealthData() {
  const [audits, errors, failedEmails, failedPayments] = await Promise.all([
    db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(100),
    db.select().from(errorLogs).orderBy(desc(errorLogs.createdAt)).limit(50),
    db.select().from(emailLogs).where(eq(emailLogs.status, 'FAILED')).orderBy(desc(emailLogs.createdAt)).limit(30),
    db
      .select({
        id: payments.id,
        email: users.email,
        finalAmountInr: payments.finalAmountInr,
        failureReason: payments.failureReason,
        createdAt: payments.createdAt,
      })
      .from(payments)
      .innerJoin(users, eq(users.id, payments.userId))
      .where(eq(payments.status, 'FAILED'))
      .orderBy(desc(payments.createdAt))
      .limit(30),
  ])

  return {
    audits: audits.map((a) => ({ ...a, createdAt: a.createdAt.toISOString() })),
    errors: errors.map((e) => ({ ...e, createdAt: e.createdAt.toISOString() })),
    failedEmails: failedEmails.map((m) => ({ ...m, createdAt: m.createdAt.toISOString() })),
    failedPayments: failedPayments.map((p) => ({ ...p, createdAt: p.createdAt.toISOString() })),
  }
}

export async function getAdminPaymentsData() {
  const rows = await db
    .select({
      id: payments.id,
      userName: users.name,
      userEmail: users.email,
      retainedPayerLabel: payments.retainedPayerLabel,
      deletedAccountRef: payments.deletedAccountRef,
      planName: plans.name,
      billingCycle: payments.billingCycle,
      amountInr: payments.amountInr,
      discountInr: payments.discountInr,
      finalAmountInr: payments.finalAmountInr,
      status: payments.status,
      invoiceNumber: payments.invoiceNumber,
      failureReason: payments.failureReason,
      razorpayOrderId: payments.razorpayOrderId,
      razorpayPaymentId: payments.razorpayPaymentId,
      createdAt: payments.createdAt,
    })
    .from(payments)
    .leftJoin(users, eq(users.id, payments.userId))
    .leftJoin(plans, eq(plans.id, payments.planId))
    .orderBy(desc(payments.createdAt))
    .limit(200)

  return rows.map((r) => ({
    ...r,
    userName: r.userName || r.retainedPayerLabel || 'Deleted Account',
    userEmail: r.userEmail || r.deletedAccountRef || 'redacted',
    planName: r.planName || 'Plan',
    createdAt: r.createdAt.toISOString(),
  }))
}

export async function getAdminCouponsData() {
  const rows = await db.select().from(coupons).orderBy(desc(coupons.createdAt))
  return rows.map((c) => ({
    ...c,
    validFrom: c.validFrom?.toISOString() ?? null,
    validUntil: c.validUntil?.toISOString() ?? null,
    createdAt: c.createdAt.toISOString(),
  }))
}

export async function getAdminSubAdminsData() {
  const rows = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      isActive: users.isActive,
      permissionsJson: users.permissionsJson,
      lastLoginAt: users.lastLoginAt,
      createdAt: users.createdAt,
    })
    .from(users)
    .where(and(eq(users.role, 'SUB_ADMIN'), isNull(users.deletedAt)))
    .orderBy(desc(users.createdAt))
  return rows.map((r) => ({
    ...r,
    lastLoginAt: r.lastLoginAt?.toISOString() ?? null,
    createdAt: r.createdAt.toISOString(),
  }))
}
