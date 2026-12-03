import { desc, eq } from 'drizzle-orm'
import { redirect } from 'next/navigation'
import { auth } from '@/auth'
import AppShell from '@/components/app-shell'
import FollowUpsView from '@/components/followups-view'
import { db } from '@/lib/db'
import { companies, followUps } from '@/lib/db/schema'
import { getDashboardData } from '@/lib/queries'

export const dynamic = 'force-dynamic'

export default async function FollowUpsPage() {
  const session = await auth()
  if (!session?.user?.id) redirect('/sign-in')

  const [dashboard, rows] = await Promise.all([
    getDashboardData(),
    db
      .select({
        id: followUps.id,
        companyId: followUps.companyId,
        companyName: companies.name,
        title: followUps.title,
        notes: followUps.notes,
        dueAt: followUps.dueAt,
        status: followUps.status,
      })
      .from(followUps)
      .innerJoin(companies, eq(companies.id, followUps.companyId))
      .where(eq(followUps.userId, session.user.id))
      .orderBy(desc(followUps.dueAt)),
  ])
  if (!dashboard) redirect('/sign-in?error=inactive')

  const hasAccess = Boolean(dashboard.subscription.canAddData && dashboard.subscription.features?.follow_up_reminders?.enabled)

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
      title="Follow-ups & Reminders"
      subtitle="Schedule company follow-ups and track due or overdue tasks."
      impersonating={dashboard.impersonating}
    >
      <FollowUpsView
        hasAccess={hasAccess}
        companies={dashboard.companies.filter((c) => !c.isArchived).map((c) => ({ id: c.id, name: c.name }))}
        items={rows.map((r) => ({ ...r, dueAt: r.dueAt.toISOString() }))}
      />
    </AppShell>
  )
}
