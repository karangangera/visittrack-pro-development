import { desc, eq } from 'drizzle-orm'
import { redirect } from 'next/navigation'
import { auth } from '@/auth'
import AppShell from '@/components/app-shell'
import NotificationsView from '@/components/notifications-view'
import { db } from '@/lib/db'
import { notifications } from '@/lib/db/schema'
import { getDashboardData } from '@/lib/queries'

export const dynamic = 'force-dynamic'

export default async function NotificationsPage() {
  const session = await auth()
  if (!session?.user?.id) redirect('/sign-in')

  const [dashboard, rows] = await Promise.all([
    getDashboardData(),
    db.select().from(notifications).where(eq(notifications.userId, session.user.id)).orderBy(desc(notifications.createdAt)).limit(100),
  ])
  if (!dashboard) redirect('/sign-in?error=inactive')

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
      title="Notifications Centre"
      subtitle="Stay updated on announcements, reminders, plan alerts, and support replies."
      impersonating={dashboard.impersonating}
    >
      <NotificationsView items={rows.map((r) => ({ ...r, createdAt: r.createdAt.toISOString() }))} />
    </AppShell>
  )
}
