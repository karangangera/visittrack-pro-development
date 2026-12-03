import { desc, eq } from 'drizzle-orm'
import { redirect } from 'next/navigation'
import AppShell from '@/components/app-shell'
import FollowUpsView from '@/components/followups-view'
import { db } from '@/lib/db'
import { companies, followUps } from '@/lib/db/schema'
import { getDashboardData } from '@/lib/queries'
import { canPerform, requirePageAccess } from '@/lib/tenant-auth'

export const dynamic = 'force-dynamic'

export default async function FollowUpsPage() {
  const actor = await requirePageAccess('follow_ups')
  const canViewTeam = actor.isParent || canPerform(actor, 'reports.view_team')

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
      .where(canViewTeam ? eq(followUps.tenantId, actor.tenantId) : eq(followUps.userId, actor.userId))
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
        isParent: dashboard.user.isParent,
        isTeamMember: dashboard.user.isTeamMember,
        allowedPages: dashboard.user.allowedPages,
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
        canCreate={canPerform(actor, 'followups.create')}
        canUpdate={canPerform(actor, 'followups.update')}
        canDelete={canPerform(actor, 'followups.delete')}
      />
    </AppShell>
  )
}
