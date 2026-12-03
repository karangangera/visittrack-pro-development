'use client'

import Link from 'next/link'
import { useState } from 'react'
import { DataPagination } from '@/components/ui-feedback'

type AdminDashboardData = {
  kpis: {
    totalUsers: number
    activeUsers: number
    trialUsers: number
    expiredUsers: number
    deletedUsers: number
    paidActiveUsers: number
    newSignups7d: number
    mrrInr: number
    totalRevenueInr: number
    monthRevenueInr: number
  }
  expiringSoon: {
    id: string
    name: string
    email: string
    status: string
    expiryDate: string
    planName: string | null
  }[]
  failedPayments: {
    id: string
    email: string
    amountInr: number
    reason: string | null
    createdAt: string
  }[]
  conversionAttention: {
    fileType: string
    total: number
    failed: number
  }[]
  recentAudit: {
    id: string
    action: string
    actorEmail: string
    createdAt: string
  }[]
}

export default function AdminDashboardView({ data }: { data: AdminDashboardData }) {
  const k = data.kpis

  const [expPage, setExpPage] = useState(1)
  const [expSize, setExpSize] = useState(5)
  const [failPage, setFailPage] = useState(1)
  const [failSize, setFailSize] = useState(5)
  const [convPage, setConvPage] = useState(1)
  const [convSize, setConvSize] = useState(5)
  const [auditPage, setAuditPage] = useState(1)
  const [auditSize, setAuditSize] = useState(5)

  const paginate = <T,>(items: T[], page: number, size: number) => {
    const pageCount = Math.max(1, Math.ceil(items.length / size))
    const safePage = Math.min(page, pageCount)
    return {
      safePage,
      rows: items.slice((safePage - 1) * size, safePage * size),
    }
  }

  const exp = paginate(data.expiringSoon, expPage, expSize)
  const fail = paginate(data.failedPayments, failPage, failSize)
  const conv = paginate(data.conversionAttention, convPage, convSize)
  const audit = paginate(data.recentAudit, auditPage, auditSize)

  return (
    <>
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
              <p>Trials &amp; subscriptions ending soon ({data.expiringSoon.length} total)</p>
            </div>
            <Link href="/admin/users" className="text-link">Manage users →</Link>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>USER</th><th>PLAN</th><th>STATUS</th><th>EXPIRES</th></tr>
              </thead>
              <tbody>
                {exp.rows.map((r) => (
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
          <DataPagination
            totalItems={data.expiringSoon.length}
            page={exp.safePage}
            pageSize={expSize}
            onPageChange={setExpPage}
            onPageSizeChange={setExpSize}
            label="expiring accounts"
          />
        </section>

        <section className="admin-table-card">
          <div className="admin-section-heading">
            <div>
              <h2>Failed Payments</h2>
              <p>Requires follow-up or retry ({data.failedPayments.length} total)</p>
            </div>
            <Link href="/admin/payments" className="text-link">View payments →</Link>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>USER</th><th>AMOUNT</th><th>REASON</th></tr>
              </thead>
              <tbody>
                {fail.rows.map((p) => (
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
          <DataPagination
            totalItems={data.failedPayments.length}
            page={fail.safePage}
            pageSize={failSize}
            onPageChange={setFailPage}
            onPageSizeChange={setFailSize}
            label="failed payments"
          />
        </section>
      </div>

      <div className="admin-two-col">
        <section className="admin-table-card">
          <div className="admin-section-heading">
            <div>
              <h2>Convert-to-Excel Attention</h2>
              <p>Aggregate failure counts by file type ({data.conversionAttention.length} total)</p>
            </div>
            <Link href="/admin/usage" className="text-link">Excel monitor →</Link>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>FILE TYPE</th><th>TOTAL</th><th>FAILED</th></tr>
              </thead>
              <tbody>
                {conv.rows.map((c) => (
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
          <DataPagination
            totalItems={data.conversionAttention.length}
            page={conv.safePage}
            pageSize={convSize}
            onPageChange={setConvPage}
            onPageSizeChange={setConvSize}
            label="file types"
          />
        </section>

        <section className="admin-table-card">
          <div className="admin-section-heading">
            <div>
              <h2>Recent Admin Activity</h2>
              <p>Latest audited platform actions ({data.recentAudit.length} total)</p>
            </div>
            <Link href="/admin/audit" className="text-link">Full audit log →</Link>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr><th>ACTION</th><th>ACTOR</th><th>WHEN</th></tr>
              </thead>
              <tbody>
                {audit.rows.map((a) => (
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
          <DataPagination
            totalItems={data.recentAudit.length}
            page={audit.safePage}
            pageSize={auditSize}
            onPageChange={setAuditPage}
            onPageSizeChange={setAuditSize}
            label="audit entries"
          />
        </section>
      </div>
    </>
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
