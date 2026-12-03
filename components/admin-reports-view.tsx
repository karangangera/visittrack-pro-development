'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'

type ReportData = {
  from: string
  to: string
  signups: number
  paymentsCount: number
  revenueInr: number
  churnRatePct: number
  trialToPaidPct: number
  conversionsTotal: number
  conversionsSuccess: number
  planDistribution: { planCode: string; planName: string; total: number }[]
}

const icon = (name: string) => (
  <span aria-hidden="true" className="material-symbols-outlined">
    {name}
  </span>
)

export default function AdminReportsView({ data }: { data: ReportData }) {
  const router = useRouter()
  const [from, setFrom] = useState(data.from)
  const [to, setTo] = useState(data.to)

  return (
    <div className="convert-stack">
      <section className="section-card upgrade-toolbar">
        <form
          className="custom-date-range"
          onSubmit={(e) => {
            e.preventDefault()
            router.push(`/admin/reports?from=${from}&to=${to}`)
          }}
        >
          <label>From <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
          <label>To <input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
          <button type="submit" className="map-button">Apply Range</button>
        </form>
        <a download href={`/api/admin/reports/export?from=${data.from}&to=${data.to}`} className="primary-button">
          {icon('download')} Export Excel (.xlsx)
        </a>
      </section>

      <div className="admin-kpi-grid">
        <article className="admin-kpi-card"><span className="metric-label">NEW SIGNUPS</span><strong className="numeric">{data.signups}</strong><small>{data.from} to {data.to}</small></article>
        <article className="admin-kpi-card"><span className="metric-label">REVENUE (INR)</span><strong className="numeric">Rs {data.revenueInr}</strong><small>{data.paymentsCount} paid orders</small></article>
        <article className="admin-kpi-card"><span className="metric-label">TRIAL-TO-PAID / CHURN</span><strong className="numeric">{data.trialToPaidPct}% / {data.churnRatePct}%</strong><small>Conversion vs auto-renew off</small></article>
        <article className="admin-kpi-card"><span className="metric-label">DOC-TO-EXCEL USAGE</span><strong className="numeric">{data.conversionsSuccess}/{data.conversionsTotal}</strong><small>Successful conversions</small></article>
      </div>

      <section className="admin-table-card" style={{ marginTop: 0 }}>
        <div className="admin-section-heading">
          <div><h2>Plan Distribution</h2><p>Active &amp; trial subscribers by plan</p></div>
        </div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>PLAN CODE</th><th>PLAN NAME</th><th>SUBSCRIBERS</th></tr></thead>
            <tbody>
              {data.planDistribution.map((p) => (
                <tr key={p.planCode}>
                  <td><strong>{p.planCode}</strong></td>
                  <td>{p.planName}</td>
                  <td className="numeric">{p.total}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  )
}
