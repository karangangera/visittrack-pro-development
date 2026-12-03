import { desc, eq, inArray } from 'drizzle-orm'
import { redirect } from 'next/navigation'
import AppShell from '@/components/app-shell'
import SupportView from '@/components/support-view'
import { db } from '@/lib/db'
import { supportReplies, supportTickets } from '@/lib/db/schema'
import { getDashboardData } from '@/lib/queries'
import { requirePageAccess } from '@/lib/tenant-auth'

export const dynamic = 'force-dynamic'

export default async function SupportPage() {
  const actor = await requirePageAccess('support')

  const [dashboard, tickets] = await Promise.all([
    getDashboardData(),
    db.select().from(supportTickets).where(eq(supportTickets.userId, actor.userId)).orderBy(desc(supportTickets.updatedAt)),
  ])
  if (!dashboard) redirect('/sign-in?error=inactive')

  const replies = tickets.length
    ? await db.select().from(supportReplies).where(inArray(supportReplies.ticketId, tickets.map((t) => t.id))).orderBy(supportReplies.createdAt)
    : []

  const rMap = new Map<string, typeof replies>()
  for (const r of replies) {
    const arr = rMap.get(r.ticketId) ?? []
    arr.push(r)
    rMap.set(r.ticketId, arr)
  }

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
      title="Help & Support"
      subtitle="Browse FAQs or raise a support ticket directly to our team."
      impersonating={dashboard.impersonating}
    >
      <SupportView
        supportEmail={process.env.SUPPORT_EMAIL || ''}
        hasPrioritySupport={Boolean(dashboard.subscription.features?.priority_support?.enabled)}
        tickets={tickets.map((t) => ({
          ...t,
          createdAt: t.createdAt.toISOString(),
          replies: (rMap.get(t.id) ?? []).map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })),
        }))}
      />
    </AppShell>
  )
}
