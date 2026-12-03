import { eq } from 'drizzle-orm'
import { redirect } from 'next/navigation'
import AppShell from '@/components/app-shell'
import SettingsView from '@/components/settings-view'
import { db } from '@/lib/db'
import { users } from '@/lib/db/schema'
import { getDashboardData } from '@/lib/queries'
import { requirePageAccess } from '@/lib/tenant-auth'

export const dynamic = 'force-dynamic'

export default async function SettingsPage() {
  const actor = await requirePageAccess('settings')

  const [dashboard, [u]] = await Promise.all([
    getDashboardData(),
    db
      .select({
        preferredTheme: users.preferredTheme,
        notifyEmailReminders: users.notifyEmailReminders,
        notifyInApp: users.notifyInApp,
        notifyBillingAlerts: users.notifyBillingAlerts,
      })
      .from(users)
      .where(eq(users.id, actor.userId))
      .limit(1),
  ])
  if (!dashboard || !u) redirect('/sign-in?error=inactive')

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
      title="Settings"
      subtitle="Manage appearance theme, notification preferences, and account shortcuts."
      impersonating={dashboard.impersonating}
    >
      <SettingsView initial={u} />
    </AppShell>
  )
}
