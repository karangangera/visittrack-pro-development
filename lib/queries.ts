import { and, count, desc, eq } from 'drizzle-orm'
import { auth } from '@/auth'
import { getImpersonatedUserId } from '@/lib/admin-rbac'
import { db } from '@/lib/db'
import { companies, notifications, punchRecords, users } from '@/lib/db/schema'
import { getUserEntitlements } from '@/lib/plans'
import { calculateStreak } from '@/lib/streak'

export const getIstDate = (date = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(date)

export async function getDashboardData() {
  const session = await auth()
  if (!session?.user?.id) return null
  const isAdminActor = session.user.role === 'SUPER_ADMIN' || session.user.role === 'SUB_ADMIN'
  const impersonatedId = isAdminActor ? await getImpersonatedUserId() : null
  const userId = impersonatedId ?? session.user.id
  const serverNow = new Date()
  const today = getIstDate(serverNow)

  const [profile] = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      role: users.role,
      dailyTarget: users.dailyTarget,
      streakDays: users.streakDays,
      isActive: users.isActive,
      deletedAt: users.deletedAt,
      createdAt: users.createdAt,
    })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1)
  if (!profile || !profile.isActive || profile.deletedAt !== null) return null

  const [entitlements, companyRows, visitRows, historyRows, [active], punchDateRows, [unreadNotif]] = await Promise.all([
    getUserEntitlements(userId),
    db.select().from(companies).where(eq(companies.userId, userId)).orderBy(desc(companies.createdAt)),
    db
      .select({
        id: punchRecords.id,
        companyId: punchRecords.companyId,
        companyName: companies.name,
        punchIn: punchRecords.punchIn,
        punchOut: punchRecords.punchOut,
        dateIst: punchRecords.dateIst,
        isOnBreak: punchRecords.isOnBreak,
        breakStart: punchRecords.breakStart,
        breakSeconds: punchRecords.breakSeconds,
        durationMinutes: punchRecords.durationMinutes,
        durationSeconds: punchRecords.durationSeconds,
        status: punchRecords.status,
        workNote: punchRecords.workNote,
        detailedNotes: punchRecords.detailedNotes,
        attachmentDataUrl: punchRecords.attachmentDataUrl,
        attachmentName: punchRecords.attachmentName,
      })
      .from(punchRecords)
      .innerJoin(companies, eq(punchRecords.companyId, companies.id))
      .where(and(eq(punchRecords.userId, userId), eq(punchRecords.dateIst, today)))
      .orderBy(desc(punchRecords.punchIn)),
    db
      .select({
        id: punchRecords.id,
        companyId: punchRecords.companyId,
        companyName: companies.name,
        punchIn: punchRecords.punchIn,
        punchOut: punchRecords.punchOut,
        dateIst: punchRecords.dateIst,
        breakSeconds: punchRecords.breakSeconds,
        durationSeconds: punchRecords.durationSeconds,
        status: punchRecords.status,
        workNote: punchRecords.workNote,
        detailedNotes: punchRecords.detailedNotes,
        attachmentDataUrl: punchRecords.attachmentDataUrl,
        attachmentName: punchRecords.attachmentName,
      })
      .from(punchRecords)
      .innerJoin(companies, eq(punchRecords.companyId, companies.id))
      .where(eq(punchRecords.userId, userId))
      .orderBy(desc(punchRecords.punchIn))
      .limit(500),
    db
      .select({
        id: punchRecords.id,
        companyId: punchRecords.companyId,
        companyName: companies.name,
        punchIn: punchRecords.punchIn,
        isOnBreak: punchRecords.isOnBreak,
        breakStart: punchRecords.breakStart,
        breakSeconds: punchRecords.breakSeconds,
      })
      .from(punchRecords)
      .innerJoin(companies, eq(punchRecords.companyId, companies.id))
      .where(and(eq(punchRecords.userId, userId), eq(punchRecords.status, 'IN_PROGRESS')))
      .limit(1),
    db
      .selectDistinct({ dateIst: punchRecords.dateIst })
      .from(punchRecords)
      .where(eq(punchRecords.userId, userId))
      .orderBy(desc(punchRecords.dateIst)),
    db
      .select({ total: count() })
      .from(notifications)
      .where(and(eq(notifications.userId, userId), eq(notifications.isRead, false))),
  ])

  const liveStreakDays = calculateStreak(
    punchDateRows.map((row) => String(row.dateIst)),
    today,
  )

  return {
    user: {
      id: profile.id,
      name: profile.name,
      email: profile.email,
      role: profile.role,
      dailyTarget: profile.dailyTarget,
      streakDays: liveStreakDays,
      createdAt: profile.createdAt.toISOString(),
    },
    subscription: {
      status: entitlements.subscriptionStatus,
      expiryDate: entitlements.expiryDate.toISOString(),
      daysRemaining: entitlements.daysRemaining,
      canAddData: entitlements.canAddData,
      planCode: entitlements.planCode,
      planName: entitlements.planName,
      isExpired: entitlements.isExpired,
      features: entitlements.features,
    },
    unreadNotifications: unreadNotif?.total ?? 0,
    impersonating: Boolean(impersonatedId),
    companies: companyRows.map((company) => ({ ...company, createdAt: company.createdAt.toISOString() })),
    visits: visitRows.map((visit) => ({
      ...visit,
      punchIn: visit.punchIn.toISOString(),
      punchOut: visit.punchOut?.toISOString() ?? null,
      dateIst: String(visit.dateIst),
      breakStart: visit.breakStart?.toISOString() ?? null,
    })),
    history: historyRows.map((visit) => ({
      ...visit,
      punchIn: visit.punchIn.toISOString(),
      punchOut: visit.punchOut?.toISOString() ?? null,
      dateIst: String(visit.dateIst),
    })),
    active: active
      ? {
          ...active,
          punchIn: active.punchIn.toISOString(),
          breakStart: active.breakStart?.toISOString() ?? null,
        }
      : null,
    today,
    serverNow: serverNow.toISOString(),
  }
}
