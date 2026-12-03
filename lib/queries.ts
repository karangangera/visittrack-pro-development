import { and, count, desc, eq, isNull } from 'drizzle-orm'
import { db } from '@/lib/db'
import { companies, notifications, punchRecords } from '@/lib/db/schema'
import { getUserEntitlements } from '@/lib/plans'
import { calculateStreak } from '@/lib/streak'
import { getWorkspaceActor } from '@/lib/tenant-auth'

export const getIstDate = (date = new Date()) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(date)

export async function getDashboardData() {
  const actor = await getWorkspaceActor()
  if (!actor) return null

  const userId = actor.userId
  const tenantId = actor.tenantId
  const serverNow = new Date()
  const today = getIstDate(serverNow)

  const [entitlements, companyRows, visitRows, historyRows, [active], punchDateRows, [unreadNotif]] = await Promise.all([
    getUserEntitlements(userId),
    db
      .select()
      .from(companies)
      .where(and(eq(companies.tenantId, tenantId), isNull(companies.deletedAt)))
      .orderBy(desc(companies.createdAt)),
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
      .where(eq(punchRecords.tenantId, tenantId))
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

  const canSeeCompanies = actor.isParent || actor.actions.has('companies.view')

  return {
    user: {
      id: actor.userId,
      tenantId: actor.tenantId,
      name: actor.name,
      email: actor.email,
      role: actor.role,
      isParent: actor.isParent,
      isTeamMember: actor.isTeamMember,
      teamRole: actor.teamRole,
      allowedPages: Array.from(actor.pages),
      allowedActions: Array.from(actor.actions),
      dailyTarget: actor.dailyTarget,
      streakDays: liveStreakDays,
      createdAt: actor.createdAt.toISOString(),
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
    impersonating: actor.impersonating,
    companies: canSeeCompanies
      ? companyRows.map((company) => ({ ...company, createdAt: company.createdAt.toISOString(), updatedAt: company.updatedAt.toISOString(), deletedAt: company.deletedAt?.toISOString() ?? null }))
      : [],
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
