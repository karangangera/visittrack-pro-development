'use client'

import Link from 'next/link'
import { useState } from 'react'
import { approveOrRejectVisit, deleteVisitRecord } from '@/app/actions/visits'
import { VisitDetailsModal, VisitDetailsModalData } from '@/components/company-shared'
import { showToast } from '@/components/ui-feedback'
import type { ReportPreset, ReportSortField } from '@/lib/reports-queries'

export type ReportRow = {
  id: string
  userId?: string
  memberName?: string
  memberEmail?: string
  companyId: string
  companyName: string
  companyPriority: string
  dateIst: string
  punchIn: string
  punchOut: string | null
  breakSeconds: number
  durationSeconds: number
  status: 'IN_PROGRESS' | 'COMPLETED'
  approvalStatus?: string
  workNote: string | null
  detailedNotes?: string | null
  attachmentDataUrl?: string | null
  attachmentName?: string | null
}

export type ReportPayload = {
  from: string
  to: string
  rows: ReportRow[]
  totalCount: number
  page: number
  pageSize: number
  pageCount: number
  summary: {
    totalCount: number
    completedVisits: number
    totalWorkSeconds: number
    totalBreakSeconds: number
    highPriorityVisits: number
    highPriorityRatio: number
  }
}

export type TeamMemberOption = {
  id: string
  name: string
  email: string
  isOwner: boolean
}

const icon = (name: string) => (
  <span aria-hidden="true" className="material-symbols-outlined">
    {name}
  </span>
)

const fmt = (seconds: number) =>
  `${String(Math.floor(Math.max(0, seconds) / 3600)).padStart(2, '0')}:${String(Math.floor((Math.max(0, seconds) % 3600) / 60)).padStart(2, '0')}:${String(Math.max(0, seconds) % 60).padStart(2, '0')}`

const timeIst = (value: string | null) =>
  value
    ? new Intl.DateTimeFormat('en-IN', {
        timeZone: 'Asia/Kolkata',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
      }).format(new Date(value))
    : '—'

const PRESETS: { id: ReportPreset; label: string }[] = [
  { id: 'today', label: 'Today' },
  { id: 'yesterday', label: 'Yesterday' },
  { id: 'last7', label: 'Last 7 days' },
  { id: 'thisMonth', label: 'This month' },
  { id: 'lastMonth', label: 'Last month' },
]

export default function ReportsView({
  initialReport,
  canExportExcel = true,
  excelRowLimit = null,
  historyLimitDays = null,
  canViewTeam = false,
  canApproveVisits = false,
  canDeleteVisits = false,
  teamMembers = [],
}: {
  initialReport: ReportPayload
  canExportExcel?: boolean
  excelRowLimit?: number | null
  historyLimitDays?: number | null
  canViewTeam?: boolean
  canApproveVisits?: boolean
  canDeleteVisits?: boolean
  teamMembers?: TeamMemberOption[]
}) {
  const [report, setReport] = useState<ReportPayload>(initialReport)
  const [preset, setPreset] = useState<ReportPreset>('today')
  const [fromDate, setFromDate] = useState(initialReport.from)
  const [toDate, setToDate] = useState(initialReport.to)
  const [memberId, setMemberId] = useState(canViewTeam ? 'ALL' : 'SELF')
  const [sortBy, setSortBy] = useState<ReportSortField>('punchIn')
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc')
  const [page, setPage] = useState(initialReport.page)
  const [pageSize, setPageSize] = useState(initialReport.pageSize)
  const [loading, setLoading] = useState(false)
  const [exporting, setExporting] = useState(false)
  const [busyRowId, setBusyRowId] = useState('')
  const [selectedVisit, setSelectedVisit] = useState<VisitDetailsModalData | null>(null)
  const [error, setError] = useState('')

  async function loadReports(next: {
    preset?: ReportPreset
    from?: string
    to?: string
    memberId?: string
    sortBy?: ReportSortField
    sortDir?: 'asc' | 'desc'
    page?: number
    pageSize?: number
  }) {
    const p = next.preset ?? preset
    const f = next.from ?? fromDate
    const t = next.to ?? toDate
    const mid = next.memberId ?? memberId
    const sb = next.sortBy ?? sortBy
    const sd = next.sortDir ?? sortDir
    const pg = next.page ?? page
    const ps = next.pageSize ?? pageSize

    setLoading(true)
    setError('')
    try {
      const qs = new URLSearchParams({
        preset: p,
        from: f,
        to: t,
        memberId: mid,
        sortBy: sb,
        sortDir: sd,
        page: String(pg),
        pageSize: String(ps),
      })
      const res = await fetch(`/api/reports?${qs.toString()}`, { cache: 'no-store' })
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}))
        throw new Error(errBody.error || 'Failed to load reports')
      }
      const data: ReportPayload = await res.json()
      setReport(data)
      setPreset(p)
      setFromDate(data.from)
      setToDate(data.to)
      setMemberId(mid)
      setSortBy(sb)
      setSortDir(sd)
      setPage(data.page)
      setPageSize(data.pageSize)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load reports')
    } finally {
      setLoading(false)
    }
  }

  function handleSort(field: ReportSortField) {
    const nextDir = sortBy === field ? (sortDir === 'asc' ? 'desc' : 'asc') : 'asc'
    void loadReports({ sortBy: field, sortDir: nextDir, page: 1 })
  }

  async function handleExportExcel() {
    setExporting(true)
    setError('')
    try {
      const qs = new URLSearchParams({
        preset,
        from: fromDate,
        to: toDate,
        memberId,
        sortBy,
        sortDir,
      })
      const res = await fetch(`/api/reports/export?${qs.toString()}`, { cache: 'no-store' })
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}))
        throw new Error(errBody.error || 'Could not export Excel report')
      }
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = `trackzysoft-report-${report.from}-to-${report.to}.xlsx`
      link.click()
      URL.revokeObjectURL(url)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not export Excel report')
    } finally {
      setExporting(false)
    }
  }

  async function handleApproval(visitId: string, decision: 'APPROVED' | 'REJECTED') {
    setBusyRowId(visitId)
    try {
      await approveOrRejectVisit(visitId, decision)
      showToast({
        type: 'success',
        title: decision === 'APPROVED' ? 'Visit Approved' : 'Visit Rejected',
        message: `Visit marked as ${decision.toLowerCase()}.`,
      })
      await loadReports({})
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update approval status.')
    } finally {
      setBusyRowId('')
    }
  }

  async function handleDeleteVisit(visitId: string) {
    setBusyRowId(visitId)
    try {
      await deleteVisitRecord(visitId)
      showToast({ type: 'success', title: 'Visit Deleted', message: 'Visit entry removed.' })
      await loadReports({})
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not delete visit.')
    } finally {
      setBusyRowId('')
    }
  }

  const sortIndicator = (field: ReportSortField) =>
    sortBy === field ? (sortDir === 'asc' ? ' ↑' : ' ↓') : ''

  const colCount = 10 + (canViewTeam ? 1 : 0) + (canApproveVisits || canDeleteVisits ? 1 : 0)

  return (
    <section className="reports-view">
      {error && (
        <div className="action-error" role="alert">
          {icon('error')}
          <span>{error}</span>
        </div>
      )}
      {historyLimitDays && (
        <div className="history-policy-banner" role="status">
          <span className="history-policy-icon">{icon('verified_user')}</span>
          <div className="history-policy-copy">
            <strong>History Access Policy ({historyLimitDays}-Day Window)</strong>
            <p>
              Your visit data is never automatically deleted. All historical visits remain safely stored. Your subscription plan determines how far back you can access and query visit history and generate/export reports.
            </p>
          </div>
          <Link href="/upgrade" className="map-button" style={{ flex: 'none' }}>
            {icon('workspace_premium')} Unlock More History
          </Link>
        </div>
      )}
      <div className="report-toolbar">
        <div>
          <h2>Field activity report</h2>
          <p>
            Showing <strong className="numeric">{report.from}</strong> to <strong className="numeric">{report.to}</strong>
          </p>
          {canExportExcel && excelRowLimit && (
            <small>Excel export includes the first {excelRowLimit} rows on your current plan.</small>
          )}
        </div>
        <button
          type="button"
          className="primary-button"
          disabled={exporting || !canExportExcel}
          onClick={handleExportExcel}
        >
          {icon('download')} {exporting ? 'Generating .xlsx…' : 'Export Excel (.xlsx)'}
        </button>
      </div>
      <div className="report-filters-bar">
        <div className="report-range-group">
          <span className="filter-group-label">{icon('schedule')} QUICK RANGES</span>
          <div className="report-range" role="group" aria-label="Date range presets">
            {PRESETS.map((p) => (
              <button
                type="button"
                key={p.id}
                className={preset === p.id ? 'range-active' : ''}
                disabled={loading}
                onClick={() => void loadReports({ preset: p.id, page: 1 })}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>
        <div className="report-right-filters">
          {canViewTeam && teamMembers.length > 0 && (
            <label className="report-member-select">
              <span>Team Member</span>
              <select
                aria-label="Filter by team member"
                value={memberId}
                disabled={loading}
                onChange={(e) => void loadReports({ memberId: e.target.value, page: 1 })}
              >
                <option value="ALL">All Team Members</option>
                <option value="SELF">My Visits Only</option>
                {teamMembers.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} {m.isOwner ? '(Owner)' : ''}
                  </option>
                ))}
              </select>
            </label>
          )}
          <form
            className="custom-date-range"
            onSubmit={(e) => {
              e.preventDefault()
              void loadReports({ preset: 'custom', from: fromDate, to: toDate, page: 1 })
            }}
          >
            <label>
              From
              <input
                type="date"
                aria-label="From date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
              />
            </label>
            <label>
              To
              <input
                type="date"
                aria-label="To date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
              />
            </label>
            <button type="submit" className="primary-button" style={{ flex: 'none', minHeight: '34px', padding: '0 14px' }} disabled={loading}>
              {icon('filter_alt')} Apply
            </button>
          </form>
        </div>
      </div>
      <div className="report-metrics">
        <article>
          <span className="metric-icon teal">{icon('pin_drop')}</span>
          <span className="metric-label">TOTAL VISITS</span>
          <strong className="numeric">{report.summary.completedVisits}</strong>
          <small>{report.summary.totalCount} total records</small>
        </article>
        <article>
          <span className="metric-icon amber">{icon('schedule')}</span>
          <span className="metric-label">WORK DURATION</span>
          <strong className="numeric">{fmt(report.summary.totalWorkSeconds)}</strong>
          <small>Net hours</small>
        </article>
        <article>
          <span className="metric-icon coral">{icon('coffee')}</span>
          <span className="metric-label">BREAK TIME</span>
          <strong className="numeric">{fmt(report.summary.totalBreakSeconds)}</strong>
          <small>Exact HH:MM:SS</small>
        </article>
        <article>
          <span className="metric-icon sage">{icon('priority_high')}</span>
          <span className="metric-label">HIGH PRIORITY RATIO</span>
          <strong className="numeric">{report.summary.highPriorityRatio}%</strong>
          <small>{report.summary.highPriorityVisits} high-priority visits</small>
        </article>
      </div>
      <div className="logs-card">
        <div className="logs-header">
          <div className="logs-title">
            {icon('format_list_bulleted')}
            <div>
              <h2>Detailed visits</h2>
              <span>
                {report.totalCount} records · {report.from} to {report.to}
                {loading ? ' · Refreshing…' : ''}
              </span>
            </div>
          </div>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>
                  <button type="button" className="sort-th" onClick={() => handleSort('dateIst')}>
                    DATE (IST){sortIndicator('dateIst')}
                  </button>
                </th>
                <th>
                  <button type="button" className="sort-th" onClick={() => handleSort('companyName')}>
                    COMPANY{sortIndicator('companyName')}
                  </button>
                </th>
                {canViewTeam && (
                  <th>
                    <button type="button" className="sort-th" onClick={() => handleSort('memberName')}>
                      MEMBER{sortIndicator('memberName')}
                    </button>
                  </th>
                )}
                <th>
                  <button type="button" className="sort-th" onClick={() => handleSort('punchIn')}>
                    PUNCH IN (IST){sortIndicator('punchIn')}
                  </button>
                </th>
                <th>
                  <button type="button" className="sort-th" onClick={() => handleSort('punchOut')}>
                    PUNCH OUT (IST){sortIndicator('punchOut')}
                  </button>
                </th>
                <th>
                  <button type="button" className="sort-th" onClick={() => handleSort('durationSeconds')}>
                    WORK TIME{sortIndicator('durationSeconds')}
                  </button>
                </th>
                <th>
                  <button type="button" className="sort-th" onClick={() => handleSort('breakSeconds')}>
                    BREAK TIME{sortIndicator('breakSeconds')}
                  </button>
                </th>
                <th>
                  <button type="button" className="sort-th" onClick={() => handleSort('status')}>
                    STATUS{sortIndicator('status')}
                  </button>
                </th>
                <th>APPROVAL</th>
                <th>
                  <button type="button" className="sort-th" onClick={() => handleSort('workNote')}>
                    WORK NOTE{sortIndicator('workNote')}
                  </button>
                </th>
                <th>DETAILS / PHOTO</th>
                {(canApproveVisits || canDeleteVisits) && <th>ACTIONS</th>}
              </tr>
            </thead>
            <tbody>
              {report.rows.map((visit) => {
                const approval = visit.approvalStatus || 'PENDING'
                return (
                <tr key={visit.id}>
                  <td className="numeric">{visit.dateIst}</td>
                  <td>
                    <strong>{visit.companyName}</strong>
                  </td>
                  {canViewTeam && (
                    <td>
                      <strong>{visit.memberName || '—'}</strong>
                    </td>
                  )}
                  <td className="numeric">{timeIst(visit.punchIn)}</td>
                  <td className="numeric">{timeIst(visit.punchOut)}</td>
                  <td className="numeric duration-cell">{fmt(visit.durationSeconds)}</td>
                  <td className="numeric">{fmt(visit.breakSeconds)}</td>
                  <td>
                    <span className={`status-chip ${visit.status === 'COMPLETED' ? 'status-complete' : 'status-live'}`}>
                      {visit.status === 'COMPLETED' ? 'Completed' : 'In progress'}
                    </span>
                  </td>
                  <td>
                    <span className={`approval-tag approval-${approval.toLowerCase()}`}>
                      {approval === 'APPROVED' ? 'Approved' : approval === 'REJECTED' ? 'Rejected' : 'Pending'}
                    </span>
                  </td>
                  <td>
                    <span className="work-note">{visit.workNote || '—'}</span>
                  </td>
                  <td>
                    {visit.attachmentDataUrl || visit.detailedNotes ? (
                      <button
                        type="button"
                        className="visit-thumb-btn"
                        onClick={() => setSelectedVisit(visit)}
                      >
                        {visit.attachmentDataUrl && (
                          /* eslint-disable-next-line @next/next/no-img-element */
                          <img src={visit.attachmentDataUrl} alt="Visit thumbnail" className="visit-thumb-img" />
                        )}
                        <span>{visit.attachmentDataUrl ? 'Photo & Note' : 'View Note'}</span>
                      </button>
                    ) : (
                      <span>—</span>
                    )}
                  </td>
                  {(canApproveVisits || canDeleteVisits) && (
                    <td>
                      <div className="admin-actions">
                        {canApproveVisits && (
                          <>
                            <button
                              type="button"
                              title="Approve visit"
                              aria-pressed={approval === 'APPROVED'}
                              className={approval === 'APPROVED' ? 'action-btn-approved' : ''}
                              disabled={busyRowId === visit.id}
                              onClick={() => void handleApproval(visit.id, 'APPROVED')}
                            >
                              {icon('thumb_up')}
                            </button>
                            <button
                              type="button"
                              title="Reject visit"
                              aria-pressed={approval === 'REJECTED'}
                              className={approval === 'REJECTED' ? 'action-btn-rejected' : ''}
                              disabled={busyRowId === visit.id}
                              onClick={() => void handleApproval(visit.id, 'REJECTED')}
                            >
                              {icon('thumb_down')}
                            </button>
                          </>
                        )}
                        {canDeleteVisits && (
                          <button
                            type="button"
                            title="Delete visit"
                            disabled={busyRowId === visit.id}
                            onClick={() => void handleDeleteVisit(visit.id)}
                          >
                            {icon('delete')}
                          </button>
                        )}
                      </div>
                    </td>
                  )}
                </tr>
                )
              })}
              {report.rows.length === 0 && (
                <tr>
                  <td colSpan={colCount} className="empty-row">
                    No visits in this date range.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <div className="pagination data-pagination">
          <label>
            Rows per page{' '}
            <select
              value={pageSize}
              disabled={loading}
              onChange={(e) => void loadReports({ pageSize: Number(e.target.value), page: 1 })}
            >
              {[5, 10, 50, 100].map((val) => (
                <option key={val} value={val}>
                  {val}
                </option>
              ))}
            </select>
          </label>
          <span>
            {report.totalCount === 0
              ? '0 records'
              : `Showing ${(report.page - 1) * report.pageSize + 1} to ${Math.min(report.page * report.pageSize, report.totalCount)} of ${report.totalCount} records (Page ${report.page} of ${report.pageCount})`}
          </span>
          <div>
            <button
              type="button"
              disabled={loading || report.page <= 1}
              onClick={() => void loadReports({ page: report.page - 1 })}
            >
              Prev
            </button>
            <button
              type="button"
              disabled={loading || report.page >= report.pageCount}
              onClick={() => void loadReports({ page: report.page + 1 })}
            >
              Next
            </button>
          </div>
        </div>
      </div>
      {selectedVisit && <VisitDetailsModal visit={selectedVisit} onClose={() => setSelectedVisit(null)} />}
    </section>
  )
}
