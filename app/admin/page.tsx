import { redirect } from 'next/navigation'
import AdminDashboardView from '@/components/admin-dashboard-view'
import AdminShell from '@/components/admin-shell'
import { getAdminDashboardData } from '@/lib/admin-portal-queries'
import { hasPermission, requireAdminActor } from '@/lib/admin-rbac'

export const dynamic = 'force-dynamic'
export const revalidate = 0

const ROUTE_PRIORITY: { perm: Parameters<typeof hasPermission>[1]; href: string }[] = [
  { perm: 'dashboard.view', href: '/admin' },
  { perm: 'users.view', href: '/admin/users' },
  { perm: 'plans.manage', href: '/admin/plans' },
  { perm: 'coupons.manage', href: '/admin/coupons' },
  { perm: 'payments.view', href: '/admin/payments' },
  { perm: 'usage.view', href: '/admin/usage' },
  { perm: 'reports.view', href: '/admin/reports' },
  { perm: 'announcements.manage', href: '/admin/communications' },
  { perm: 'support.manage', href: '/admin/support' },
  { perm: 'audit.view', href: '/admin/audit' },
  { perm: 'settings.manage', href: '/admin/settings' },
]

export default async function AdminDashboardPage() {
  let actor
  try {
    actor = await requireAdminActor()
  } catch (err) {
    const msg = err instanceof Error ? err.message : ''
    if (msg === 'UNAUTHENTICATED') redirect('/sign-in')
    redirect('/')
  }
  if (actor.mustChangePassword) redirect('/admin/profile?forcePasswordChange=1')

  if (!hasPermission(actor, 'dashboard.view')) {
    const fallback = ROUTE_PRIORITY.find((r) => hasPermission(actor, r.perm))
    if (fallback && fallback.href !== '/admin') redirect(fallback.href)
    redirect('/admin/forbidden')
  }

  const data = await getAdminDashboardData()

  return (
    <AdminShell
      actor={{
        id: actor.id,
        name: actor.name,
        email: actor.email,
        role: actor.role,
        permissions: Array.from(actor.permissions),
      }}
      title="Platform Dashboard"
      subtitle="Platform KPIs, MRR & revenue, expiring trials, failed payments, and conversion health."
    >
      <AdminDashboardView data={data} />
    </AdminShell>
  )
}
