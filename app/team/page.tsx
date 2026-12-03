import { and, desc, eq, gte, isNull } from 'drizzle-orm'
import { redirect } from 'next/navigation'
import { auth } from '@/auth'
import AppShell from '@/components/app-shell'
import TeamView from '@/components/team-view'
import { db } from '@/lib/db'
import { companies, punchRecords, users } from '@/lib/db/schema'
import { getDashboardData, getIstDate } from '@/lib/queries'

export const dynamic = 'force-dynamic'

export default async function TeamPage() {
  const session = await auth()
  if (!session?.user?.id) redirect('/sign-in')

  const dashboard = await getDashboardData()
  if (!dashboard) redirect('/sign-in?error=inactive')

  const teamPolicy = dashboard.subscription.features?.team_members_limit
  const hasAccess = Boolean(dashboard.subscription.canAddData && teamPolicy?.enabled)
  const today = getIstDate()
  const monthStart = `${today.slice(0, 7)}-01`

  const memberUsers = hasAccess
    ? await db
        .select({ id: users.id, name: users.name, email: users.email })
        .from(users)
        .where(and(eq(users.teamOwnerId, dashboard.user.id), isNull(users.deletedAt)))
    : []

  const memberStats = await Promise.all(
    memberUsers.map(async (m) => {
      const rows = await db
        .select({
          dateIst: punchRecords.dateIst,
          status: punchRecords.status,
          durationSeconds: punchRecords.durationSeconds,
          companyName: companies.name,
        })
        .from(punchRecords)
        .innerJoin(companies, eq(companies.id, punchRecords.companyId))
        .where(and(eq(punchRecords.userId, m.id), gte(punchRecords.dateIst, monthStart)))
        .orderBy(desc(punchRecords.punchIn))

      const active = rows.find((r) => r.status === 'IN_PROGRESS')
      return {
        id: m.id,
        name: m.name,
        email: m.email,
        activeCompany: active?.companyName ?? null,
        todayVisits: rows.filter((r) => String(r.dateIst) === today).length,
        monthVisits: rows.length,
        monthWorkSeconds: rows.reduce((s, r) => s + r.durationSeconds, 0),
      }
    }),
  )

  return (
    <AppShell
      user={{
        id: dashboard.user.id,
        name: dashboard.user.name,
        email: dashboard.user.email,
        role: dashboard.user.role,
        streakDays: dashboard.user.streakDays,
        subscriptionStatus: dashboard.subscription.status,
        daysRemaining: dashboard.subscription.daysRemaining,
        planCode: dashboard.subscription.planCode,
        planName: dashboard.subscription.planName,
        unreadNotifications: dashboard.unreadNotifications,
      }}
      title="Team Management"
      subtitle="Invite field representatives and monitor live punch-ins and monthly team activity."
      impersonating={dashboard.impersonating}
    >
      <TeamView hasAccess={hasAccess} limit={teamPolicy?.limitValue ?? 0} members={memberStats} />
    </AppShell>
  )
}
