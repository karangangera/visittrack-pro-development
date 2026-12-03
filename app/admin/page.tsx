import Link from 'next/link'
import { redirect } from 'next/navigation'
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
  const k = data.kpis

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
      <div className="admin-kpi-grid">
        <KpiCard label="TOTAL USERS" value={String(k.totalUsers)} detail={`${k.activeUsers} active`} icon="groups" color="teal" />
        <KpiCard label="TRIAL / PAID / EXPIRED" value={`${k.trialUsers} / ${k.paidActiveUsers} / ${k.expiredUsers}`} detail={`${k.deletedUsers} deleted`} icon="workspace_premium" color="sage" />
        <KpiCard label="NEW SIGNUPS (7D)" value={String(k.newSignups7d)} detail="Recent registrations" icon="person_add" color="amber" />
        <KpiCard label="MRR (ESTIMATED)" value={`Rs ${k.mrrInr}`} detail={`Total revenue Rs ${k.totalRevenueInr} (Month Rs ${k.monthRevenueInr})`} icon="payments" color="teal" />
      </div>

      <div className="admin-two-col">
        <section className="admin-table-card">
          <div className="admin-section-heading">
            <div>
              <h2>Expiring Soon (Next 7 Days)</h2>
              <p>Trials &amp; subscriptions ending soon</p>
            </div>
            <Link href="/admin/users" className="text-link">Manage users →</Link>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>USER</th><th>PLAN</th><th>STATUS</th><th>EXPIRES</th></tr>
              </thead>
              <tbody>
                {data.expiringSoon.map((r) => (
                  <tr key={r.id}>
                    <td><strong>{r.name}</strong><br /><small>{r.email}</small></td>
                    <td>{r.planName || 'Trial'}</td>
                    <td><span className="status-chip status-live">{r.status}</span></td>
                    <td className="numeric">{r.expiryDate.slice(0, 10)}</td>
                  </tr>
                ))}
                {data.expiringSoon.length === 0 && (
                  <tr><td colSpan={4} className="empty-row">No accounts expiring in the next 7 days.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="admin-table-card">
          <div className="admin-section-heading">
            <div>
              <h2>Failed Payments</h2>
              <p>Requires follow-up or retry</p>
            </div>
            <Link href="/admin/payments" className="text-link">View payments →</Link>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>USER</th><th>AMOUNT</th><th>REASON</th></tr>
              </thead>
              <tbody>
                {data.failedPayments.map((p) => (
                  <tr key={p.id}>
                    <td><strong>{p.email}</strong></td>
                    <td className="numeric">Rs {p.amountInr}</td>
                    <td>{p.reason || 'Failed'}</td>
                  </tr>
                ))}
                {data.failedPayments.length === 0 && (
                  <tr><td colSpan={3} className="empty-row">No failed payments.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <div className="admin-two-col">
        <section className="admin-table-card">
          <div className="admin-section-heading">
            <div>
              <h2>Convert-to-Excel Attention</h2>
              <p>Aggregate failure counts by file type (no contents stored)</p>
            </div>
            <Link href="/admin/usage" className="text-link">Excel monitor →</Link>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>FILE TYPE</th><th>TOTAL</th><th>FAILED</th></tr>
              </thead>
              <tbody>
                {data.conversionAttention.map((c) => (
                  <tr key={c.fileType}>
                    <td><strong>{c.fileType}</strong></td>
                    <td className="numeric">{c.total}</td>
                    <td className="numeric">{c.failed}</td>
                  </tr>
                ))}
                {data.conversionAttention.length === 0 && (
                  <tr><td colSpan={3} className="empty-row">No conversion logs yet.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="admin-table-card">
          <div className="admin-section-heading">
            <div>
              <h2>Recent Admin Activity</h2>
              <p>Latest audited platform actions</p>
            </div>
            <Link href="/admin/audit" className="text-link">Full audit log →</Link>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>ACTION</th><th>ACTOR</th><th>WHEN</th></tr>
              </thead>
              <tbody>
                {data.recentAudit.map((a) => (
                  <tr key={a.id}>
                    <td><strong>{a.action}</strong></td>
                    <td>{a.actorEmail}</td>
                    <td className="numeric">{a.createdAt.slice(0, 16).replace('T', ' ')}</td>
                  </tr>
                ))}
                {data.recentAudit.length === 0 && (
                  <tr><td colSpan={3} className="empty-row">No audit entries yet.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </AdminShell>
  )
}

function KpiCard({ label, value, detail, icon, color }: { label: string; value: string; detail: string; icon: string; color: string }) {
  return (
    <article className="admin-kpi-card">
      <span className={`metric-icon ${color}`}>
        <span aria-hidden="true" className="material-symbols-outlined">{icon}</span>
      </span>
      <span className="metric-label">{label}</span>
      <strong className="numeric">{value}</strong>
      <small>{detail}</small>
    </article>
  )
}
