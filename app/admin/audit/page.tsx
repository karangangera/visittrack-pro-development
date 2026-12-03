import AdminShell from '@/components/admin-shell'
import { getAdminAuditAndHealthData } from '@/lib/admin-portal-queries'
import { requireAdminPage } from '@/lib/admin-rbac'

export const dynamic = 'force-dynamic'

export default async function AdminAuditPage() {
  const actor = await requireAdminPage('audit.view')
  const data = await getAdminAuditAndHealthData()

  return (
    <AdminShell
      actor={{
        id: actor.id,
        name: actor.name,
        email: actor.email,
        role: actor.role,
        permissions: Array.from(actor.permissions),
      }}
      title="Audit Log & System Health"
      subtitle="Complete Super Admin & Sub-Admin action trail plus error, email, and payment diagnostics."
    >
      <div className="convert-stack">
        <section className="admin-table-card" style={{ marginTop: 0 }}>
          <div className="admin-section-heading">
            <div><h2>Audit Log</h2><p>Who did what and when ({data.audits.length} recent entries)</p></div>
          </div>
          <div className="table-wrap">
            <table>
              <thead><tr><th>TIMESTAMP</th><th>ACTOR</th><th>ROLE</th><th>ACTION</th><th>TARGET</th><th>DETAILS</th></tr></thead>
              <tbody>
                {data.audits.map((a) => (
                  <tr key={a.id}>
                    <td className="numeric">{a.createdAt.slice(0, 19).replace('T', ' ')}</td>
                    <td>{a.actorEmail}</td>
                    <td>{a.actorRole}</td>
                    <td><strong>{a.action}</strong></td>
                    <td>{a.targetType || '—'} {a.targetId ? a.targetId.slice(0, 8) : ''}</td>
                    <td><small>{a.detailsJson || '—'}</small></td>
                  </tr>
                ))}
                {data.audits.length === 0 && <tr><td colSpan={6} className="empty-row">No audit records yet.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>

        <section className="admin-table-card" style={{ marginTop: 0 }}>
          <div className="admin-section-heading">
            <div><h2>System Error Log</h2><p>Recent application &amp; payment verification errors</p></div>
          </div>
          <div className="table-wrap">
            <table>
              <thead><tr><th>TIMESTAMP</th><th>SOURCE</th><th>SEVERITY</th><th>MESSAGE</th></tr></thead>
              <tbody>
                {data.errors.map((e) => (
                  <tr key={e.id}>
                    <td className="numeric">{e.createdAt.slice(0, 19).replace('T', ' ')}</td>
                    <td><strong>{e.source}</strong></td>
                    <td><span className="status-chip status-disabled">{e.severity}</span></td>
                    <td>{e.message}</td>
                  </tr>
                ))}
                {data.errors.length === 0 && <tr><td colSpan={4} className="empty-row">No application errors logged.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>

        <div className="admin-two-col">
          <section className="admin-table-card">
            <div className="admin-section-heading"><div><h2>Failed Emails</h2><p>{data.failedEmails.length} failed</p></div></div>
            <div className="table-wrap">
              <table>
                <thead><tr><th>TO</th><th>SUBJECT</th><th>ERROR</th></tr></thead>
                <tbody>
                  {data.failedEmails.map((m) => (
                    <tr key={m.id}><td>{m.toEmail}</td><td>{m.subject}</td><td>{m.errorMessage}</td></tr>
                  ))}
                  {data.failedEmails.length === 0 && <tr><td colSpan={3} className="empty-row">No failed emails.</td></tr>}
                </tbody>
              </table>
            </div>
          </section>

          <section className="admin-table-card">
            <div className="admin-section-heading"><div><h2>Failed Payments</h2><p>{data.failedPayments.length} failed</p></div></div>
            <div className="table-wrap">
              <table>
                <thead><tr><th>USER</th><th>AMOUNT</th><th>REASON</th></tr></thead>
                <tbody>
                  {data.failedPayments.map((p) => (
                    <tr key={p.id}><td>{p.email}</td><td className="numeric">Rs {p.finalAmountInr}</td><td>{p.failureReason}</td></tr>
                  ))}
                  {data.failedPayments.length === 0 && <tr><td colSpan={3} className="empty-row">No failed payments.</td></tr>}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      </div>
    </AdminShell>
  )
}
