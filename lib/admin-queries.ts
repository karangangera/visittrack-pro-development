import { and, count, desc, eq, gte } from 'drizzle-orm'
import { auth } from '@/auth'
import { db } from '@/lib/db'
import { companies, punchRecords, subscriptions, users } from '@/lib/db/schema'
import { getIstDate } from '@/lib/queries'

export async function getAdminData() {
  const session = await auth()
  if (!session?.user?.id || session.user.role !== 'SUPER_ADMIN') return null
  const [admin] = await db.select({ role: users.role, isActive: users.isActive }).from(users).where(eq(users.id, session.user.id)).limit(1)
  if (!admin?.isActive || admin.role !== 'SUPER_ADMIN') return null
  const today = getIstDate()
  const [repCount] = await db.select({ total: count() }).from(users).where(eq(users.role, 'FIELD_REP'))
  const [companyCount] = await db.select({ total: count() }).from(companies)
  const [todayVisits] = await db.select({ total: count() }).from(punchRecords).where(eq(punchRecords.dateIst, today))
  const [activeVisits] = await db.select({ total: count() }).from(punchRecords).where(and(eq(punchRecords.status, 'IN_PROGRESS'), gte(punchRecords.dateIst, today)))
  const rows = await db.select({
    id: users.id, name: users.name, email: users.email, role: users.role, phone: users.phone,
    isActive: users.isActive, createdAt: users.createdAt, dailyTarget: users.dailyTarget,
    subscriptionStatus: subscriptions.status, expiryDate: subscriptions.expiryDate,
  }).from(users).leftJoin(subscriptions, eq(subscriptions.userId, users.id)).orderBy(desc(users.createdAt))
  const recentVisits = await db.select({ userId: punchRecords.userId, companyName: companies.name, punchIn: punchRecords.punchIn, punchOut: punchRecords.punchOut, durationSeconds: punchRecords.durationSeconds, status: punchRecords.status })
    .from(punchRecords).innerJoin(companies, eq(companies.id, punchRecords.companyId)).orderBy(desc(punchRecords.punchIn)).limit(100)
  const companyCounts = await db.select({ userId: companies.userId, total: count() }).from(companies).groupBy(companies.userId)
  const counts = new Map(companyCounts.map((row) => [row.userId, row.total]))
  return {
    stats: { reps: repCount.total, companies: companyCount.total, visitsToday: todayVisits.total, activeVisits: activeVisits.total },
    reps: rows.map((row) => ({ ...row, createdAt: row.createdAt.toISOString(), expiryDate: row.expiryDate?.toISOString() ?? null, companyCount: counts.get(row.id) ?? 0 })),
    recentVisits: recentVisits.map((visit) => ({ ...visit, punchIn: visit.punchIn.toISOString(), punchOut: visit.punchOut?.toISOString() ?? null })),
  }
}
