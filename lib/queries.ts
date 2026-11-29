import { and, desc, eq } from 'drizzle-orm'
import { auth } from '@/auth'
import { db } from '@/lib/db'
import { companies, punchRecords, subscriptions, users } from '@/lib/db/schema'

export const getIstDate = (date = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(date)

export async function getDashboardData() {
  const session = await auth()
  if (!session?.user?.id) return null
  const userId = session.user.id
  const serverNow = new Date()
  const today = getIstDate(serverNow)
  const [profile] = await db.select({ id: users.id, name: users.name, email: users.email, role: users.role, dailyTarget: users.dailyTarget, streakDays: users.streakDays, isActive: users.isActive, createdAt: users.createdAt })
    .from(users).where(eq(users.id, userId)).limit(1)
  if (!profile || !profile.isActive) return null

  const [subscription] = await db.select().from(subscriptions).where(eq(subscriptions.userId, userId)).limit(1)
  const companyRows = await db.select().from(companies).where(eq(companies.userId, userId)).orderBy(desc(companies.createdAt))
  const visitRows = await db.select({
    id: punchRecords.id, companyId: punchRecords.companyId, companyName: companies.name,
    punchIn: punchRecords.punchIn, punchOut: punchRecords.punchOut, dateIst: punchRecords.dateIst,
    isOnBreak: punchRecords.isOnBreak, breakStart: punchRecords.breakStart,
    breakSeconds: punchRecords.breakSeconds, durationMinutes: punchRecords.durationMinutes,
    durationSeconds: punchRecords.durationSeconds, status: punchRecords.status, workNote: punchRecords.workNote,
  }).from(punchRecords).innerJoin(companies, eq(punchRecords.companyId, companies.id))
    .where(and(eq(punchRecords.userId, userId), eq(punchRecords.dateIst, today))).orderBy(desc(punchRecords.punchIn))
  const historyRows = await db.select({
    id: punchRecords.id, companyId: punchRecords.companyId, companyName: companies.name,
    punchIn: punchRecords.punchIn, punchOut: punchRecords.punchOut, dateIst: punchRecords.dateIst,
    breakSeconds: punchRecords.breakSeconds, durationSeconds: punchRecords.durationSeconds,
    status: punchRecords.status, workNote: punchRecords.workNote,
  }).from(punchRecords).innerJoin(companies, eq(punchRecords.companyId, companies.id))
    .where(eq(punchRecords.userId, userId)).orderBy(desc(punchRecords.punchIn)).limit(500)
  const [active] = await db.select({
    id: punchRecords.id, companyId: punchRecords.companyId, companyName: companies.name,
    punchIn: punchRecords.punchIn, isOnBreak: punchRecords.isOnBreak, breakStart: punchRecords.breakStart,
    breakSeconds: punchRecords.breakSeconds,
  }).from(punchRecords).innerJoin(companies, eq(punchRecords.companyId, companies.id))
    .where(and(eq(punchRecords.userId, userId), eq(punchRecords.status, 'IN_PROGRESS'))).limit(1)

  const expiryDate = subscription?.expiryDate ?? new Date()
  const canAddData = Boolean(subscription && ['TRIAL', 'ACTIVE'].includes(subscription.status) && expiryDate > serverNow)
  const daysRemaining = Math.max(0, Math.ceil((expiryDate.getTime() - serverNow.getTime()) / 86_400_000))
  return {
    user: { id: profile.id, name: profile.name, email: profile.email, role: profile.role, dailyTarget: profile.dailyTarget, streakDays: profile.streakDays, createdAt: profile.createdAt.toISOString() },
    subscription: { status: subscription?.status ?? 'EXPIRED', expiryDate: expiryDate.toISOString(), daysRemaining, canAddData },
    companies: companyRows.map((company) => ({ ...company, createdAt: company.createdAt.toISOString() })),
    visits: visitRows.map((visit) => ({ ...visit, punchIn: visit.punchIn.toISOString(), punchOut: visit.punchOut?.toISOString() ?? null, dateIst: String(visit.dateIst), breakStart: visit.breakStart?.toISOString() ?? null })),
    history: historyRows.map((visit) => ({ ...visit, punchIn: visit.punchIn.toISOString(), punchOut: visit.punchOut?.toISOString() ?? null, dateIst: String(visit.dateIst) })),
    active: active ? { ...active, punchIn: active.punchIn.toISOString(), breakStart: active.breakStart?.toISOString() ?? null } : null,
    today,
    serverNow: serverNow.toISOString(),
  }
}
