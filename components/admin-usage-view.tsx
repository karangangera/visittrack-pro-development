'use client'

import { useState } from 'react'
import { DataPagination } from '@/components/ui-feedback'

type ConversionSummary = {
  fileType: string
  total: number
  success: number
  failed: number
  avgMs: number
}

type UserUsageRow = {
  id: string
  name: string
  email: string
  planName: string | null
  compUsed: number
  compLim: number | null
  visitUsed: number
  visitLim: number | null
  convUsed: number
  convLim: number | null
  nearLimit: boolean
}

export default function AdminUsageView({
  conversionByType,
  perUser,
}: {
  conversionByType: ConversionSummary[]
  perUser: UserUsageRow[]
}) {
  const upsellUsers = perUser.filter((u) => u.nearLimit)
  const [upsellPage, setUpsellPage] = useState(1)
  const [upsellSize, setUpsellSize] = useState(10)
  const [userPage, setUserPage] = useState(1)
  const [userSize, setUserSize] = useState(10)

  const pagedUpsell = upsellUsers.slice((upsellPage - 1) * upsellSize, upsellPage * upsellSize)
  const pagedUsers = perUser.slice((userPage - 1) * userSize, userPage * userSize)

  return (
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
              {conversionByType.map((row) => {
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
              {conversionByType.length === 0 && (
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
              {pagedUpsell.map((u) => (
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
        {upsellUsers.length > 0 && (
          <DataPagination
            totalItems={upsellUsers.length}
            page={upsellPage}
            pageSize={upsellSize}
            onPageChange={setUpsellPage}
            onPageSizeChange={setUpsellSize}
            label="upsell candidates"
          />
        )}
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
              {pagedUsers.map((u) => (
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
        <DataPagination
          totalItems={perUser.length}
          page={userPage}
          pageSize={userSize}
          onPageChange={setUserPage}
          onPageSizeChange={setUserSize}
          label="users"
        />
      </section>
    </div>
  )
}
