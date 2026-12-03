import AdminShell from '@/components/admin-shell'
import { getAdminUsageAndMonitor } from '@/lib/admin-portal-queries'
import { requireAdminPage } from '@/lib/admin-rbac'

export const dynamic = 'force-dynamic'

export default async function AdminUsagePage() {
  const actor = await requireAdminPage('usage.view')
  const data = await getAdminUsageAndMonitor()

  const upsellUsers = data.perUser.filter((u) => u.nearLimit)

  return (
    <AdminShell
      actor={{
        id: actor.id,
        name: actor.name,
        email: actor.email,
        role: actor.role,
        permissions: Array.from(actor.permissions),
      }}
      title="Usage, Limits & Convert-to-Excel Monitor"
      subtitle="Platform quota usage, near-limit upsell opportunities, and document conversion telemetry (zero file content stored)."
    >
      <div className="convert-stack">
        <section className="admin-table-card" style={{ marginTop: 0 }}>
          <div className="admin-section-heading">
            <div>
              <h2>Convert-to-Excel Monitor (Metadata Only)</h2>
              <p>Counts, success rate, and failures by file type</p>
            </div>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>FILE TYPE</th><th>TOTAL</th><th>SUCCESS</th><th>FAILED</th><th>SUCCESS RATE</th><th>AVG DURATION</th></tr>
              </thead>
              <tbody>
                {data.conversionByType.map((row) => {
                  const rate = row.total ? Math.round((row.success / Number(row.total)) * 100) : 0
                  return (
                    <tr key={row.fileType}>
                      <td><strong>{row.fileType}</strong></td>
                      <td className="numeric">{row.total}</td>
                      <td className="numeric">{row.success}</td>
                      <td className="numeric">{row.failed}</td>
                      <td className="numeric">{rate}%</td>
                      <td className="numeric">{row.avgMs} ms</td>
                    </tr>
                  )
                })}
                {data.conversionByType.length === 0 && (
                  <tr><td colSpan={6} className="empty-row">No conversions recorded yet.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="admin-table-card" style={{ marginTop: 0 }}>
          <div className="admin-section-heading">
            <div>
              <h2>Upsell Candidates (Near Plan Limits ≥ 75%)</h2>
              <p>{upsellUsers.length} user(s) approaching quota</p>
            </div>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>USER</th><th>PLAN</th><th>COMPANIES</th><th>VISITS (MO)</th><th>EXCEL CONVERSIONS (MO)</th></tr>
              </thead>
              <tbody>
                {upsellUsers.map((u) => (
                  <tr key={u.id}>
                    <td><strong>{u.name}</strong><br /><small>{u.email}</small></td>
                    <td>{u.planName || 'Trial'}</td>
                    <td className="numeric">{u.compUsed} / {u.compLim ?? '∞'}</td>
                    <td className="numeric">{u.visitUsed} / {u.visitLim ?? '∞'}</td>
                    <td className="numeric">{u.convUsed} / {u.convLim ?? '∞'}</td>
                  </tr>
                ))}
                {upsellUsers.length === 0 && (
                  <tr><td colSpan={5} className="empty-row">No users near their limits right now.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="admin-table-card" style={{ marginTop: 0 }}>
          <div className="admin-section-heading">
            <div>
              <h2>Per-User Monthly Usage</h2>
              <p>All active users sorted by usage</p>
            </div>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>USER</th><th>PLAN</th><th>COMPANIES</th><th>VISITS (MO)</th><th>CONVERSIONS (MO)</th></tr>
              </thead>
              <tbody>
                {data.perUser.map((u) => (
                  <tr key={u.id}>
                    <td><strong>{u.name}</strong><br /><small>{u.email}</small></td>
                    <td>{u.planName || 'Trial'}</td>
                    <td className="numeric">{u.compUsed} / {u.compLim ?? '∞'}</td>
                    <td className="numeric">{u.visitUsed} / {u.visitLim ?? '∞'}</td>
                    <td className="numeric">{u.convUsed} / {u.convLim ?? '∞'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </AdminShell>
  )
}
