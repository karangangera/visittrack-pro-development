'use client'

import { useState } from 'react'
import { DataPagination } from '@/components/ui-feedback'

type AuditItem = {
  id: string
  actorEmail: string
  actorRole: string
  action: string
  targetType: string | null
  targetId: string | null
  detailsJson: string | null
  createdAt: string
}

type ErrorItem = {
  id: string
  source: string
  severity: string
  message: string
  createdAt: string
}

type FailedEmailItem = {
  id: string
  toEmail: string
  subject: string
  errorMessage: string | null
}

type FailedPaymentItem = {
  id: string
  email: string
  amountInr: number
  reason: string | null
}

export default function AdminAuditView({
  audits,
  errors,
  failedEmails,
  failedPayments,
}: {
  audits: AuditItem[]
  errors: ErrorItem[]
  failedEmails: FailedEmailItem[]
  failedPayments: FailedPaymentItem[]
}) {
  const [auditPage, setAuditPage] = useState(1)
  const [auditSize, setAuditSize] = useState(10)
  const [errPage, setErrPage] = useState(1)
  const [errSize, setErrSize] = useState(10)

  const pagedAudits = audits.slice((auditPage - 1) * auditSize, auditPage * auditSize)
  const pagedErrors = errors.slice((errPage - 1) * errSize, errPage * errSize)

  return (
    <div className="convert-stack">
      <section className="admin-table-card" style={{ marginTop: 0 }}>
        <div className="admin-section-heading">
          <div><h2>Audit Log</h2><p>Who did what and when ({audits.length} recent entries)</p></div>
        </div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>TIMESTAMP</th><th>ACTOR</th><th>ROLE</th><th>ACTION</th><th>TARGET</th><th>DETAILS</th></tr></thead>
            <tbody>
              {pagedAudits.map((a) => (
                <tr key={a.id}>
                  <td className="numeric">{a.createdAt.slice(0, 19).replace('T', ' ')}</td>
                  <td>{a.actorEmail}</td>
                  <td>{a.actorRole}</td>
                  <td><strong>{a.action}</strong></td>
                  <td>{a.targetType || '—'} {a.targetId ? a.targetId.slice(0, 8) : ''}</td>
                  <td><small>{a.detailsJson || '—'}</small></td>
                </tr>
              ))}
              {audits.length === 0 && <tr><td colSpan={6} className="empty-row">No audit records yet.</td></tr>}
            </tbody>
          </table>
        </div>
        <DataPagination
          totalItems={audits.length}
          page={auditPage}
          pageSize={auditSize}
          onPageChange={setAuditPage}
          onPageSizeChange={setAuditSize}
          label="audit entries"
        />
      </section>

      <section className="admin-table-card" style={{ marginTop: 0 }}>
        <div className="admin-section-heading">
          <div><h2>System Error Log</h2><p>Recent application &amp; payment verification errors</p></div>
        </div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>TIMESTAMP</th><th>SOURCE</th><th>SEVERITY</th><th>MESSAGE</th></tr></thead>
            <tbody>
              {pagedErrors.map((e) => (
                <tr key={e.id}>
                  <td className="numeric">{e.createdAt.slice(0, 19).replace('T', ' ')}</td>
                  <td><strong>{e.source}</strong></td>
                  <td><span className="status-chip status-disabled">{e.severity}</span></td>
                  <td>{e.message}</td>
                </tr>
              ))}
              {errors.length === 0 && <tr><td colSpan={4} className="empty-row">No application errors logged.</td></tr>}
            </tbody>
          </table>
        </div>
        <DataPagination
          totalItems={errors.length}
          page={errPage}
          pageSize={errSize}
          onPageChange={setErrPage}
          onPageSizeChange={setErrSize}
          label="error logs"
        />
      </section>

      <div className="admin-two-col">
        <section className="admin-table-card">
          <div className="admin-section-heading"><div><h2>Failed Emails</h2><p>{failedEmails.length} failed</p></div></div>
          <div className="table-wrap">
            <table>
              <thead><tr><th>TO</th><th>SUBJECT</th><th>ERROR</th></tr></thead>
              <tbody>
                {failedEmails.map((m) => (
                  <tr key={m.id}><td>{m.toEmail}</td><td>{m.subject}</td><td>{m.errorMessage || 'Failed'}</td></tr>
                ))}
                {failedEmails.length === 0 && <tr><td colSpan={3} className="empty-row">No failed emails.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>

        <section className="admin-table-card">
          <div className="admin-section-heading"><div><h2>Failed Payments</h2><p>{failedPayments.length} failed</p></div></div>
          <div className="table-wrap">
            <table>
              <thead><tr><th>USER</th><th>AMOUNT</th><th>REASON</th></tr></thead>
              <tbody>
                {failedPayments.map((p) => (
                  <tr key={p.id}><td>{p.email}</td><td className="numeric">Rs {p.amountInr}</td><td>{p.reason || 'Failed'}</td></tr>
                ))}
                {failedPayments.length === 0 && <tr><td colSpan={3} className="empty-row">No failed payments.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  )
}
