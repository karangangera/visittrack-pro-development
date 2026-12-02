'use client'

import { useState } from 'react'
import { fmt, time } from '@/lib/visit-format'

type ReportCompany = { id: string; name: string; priority: 'HIGH' | 'MEDIUM' | 'LOW' }
type ReportHistoryVisit = { id: string; companyId: string; companyName: string; punchIn: string; punchOut: string | null; dateIst: string; breakSeconds: number; durationSeconds: number; status: 'IN_PROGRESS' | 'COMPLETED'; workNote: string | null }
type RangeKey = 'Today' | 'Yesterday' | 'Last 7 Days' | 'This Month' | 'Custom'

const rangeOptions: RangeKey[] = ['Today', 'Yesterday', 'Last 7 Days', 'This Month', 'Custom']
const pageSizes = [10, 25, 50]
const priorityLabel = { HIGH: 'High', MEDIUM: 'Medium', LOW: 'Low' }
const icon = (name: string) => <span aria-hidden="true" className="material-symbols-outlined">{name}</span>

function shiftDate(date: string, days: number) {
  const shifted = new Date(`${date}T00:00:00Z`)
  shifted.setUTCDate(shifted.getUTCDate() + days)
  return shifted.toISOString().slice(0, 10)
}

function rangeBounds(range: RangeKey, today: string, customFrom: string, customTo: string) {
  if (range === 'Yesterday') { const day = shiftDate(today, -1); return { start: day, end: day } }
  if (range === 'Last 7 Days') return { start: shiftDate(today, -6), end: today }
  if (range === 'This Month') return { start: `${today.slice(0, 7)}-01`, end: today }
  if (range === 'Custom') return customFrom && customTo && customFrom <= customTo ? { start: customFrom, end: customTo } : null
  return { start: today, end: today }
}

export function ReportView({ history, companies, today, activeId, activeSeconds, currentBreak }: { history: ReportHistoryVisit[]; companies: ReportCompany[]; today: string; activeId: string | null; activeSeconds: number; currentBreak: number }) {
  const [range, setRange] = useState<RangeKey>('Today')
  const [customFrom, setCustomFrom] = useState(today)
  const [customTo, setCustomTo] = useState(today)
  const [page, setPage] = useState(1)
  const [perPage, setPerPage] = useState(10)

  const bounds = rangeBounds(range, today, customFrom, customTo)
  const visits = bounds ? history
    .filter((visit) => visit.dateIst >= bounds.start && visit.dateIst <= bounds.end)
    .map((visit) => visit.id === activeId ? { ...visit, durationSeconds: activeSeconds, breakSeconds: visit.breakSeconds + currentBreak } : visit) : []
  const priorityByCompany = new Map(companies.map((company) => [company.id, company.priority]))
  const completedVisits = visits.filter((visit) => visit.status === 'COMPLETED').length
  const workSeconds = visits.reduce((sum, visit) => sum + visit.durationSeconds, 0)
  const breakSecondsTotal = visits.reduce((sum, visit) => sum + visit.breakSeconds, 0)
  const highPriorityVisits = visits.filter((visit) => priorityByCompany.get(visit.companyId) === 'HIGH').length
  const highPriorityRatio = visits.length ? Math.round(highPriorityVisits / visits.length * 100) : 0
  const rangeLabel = range === 'Custom' ? `${customFrom} to ${customTo}` : range
  const pageCount = Math.max(1, Math.ceil(visits.length / perPage))
  const currentPage = Math.min(page, pageCount)
  const pageRows = visits.slice((currentPage - 1) * perPage, currentPage * perPage)

  function chooseRange(value: RangeKey) { setRange(value); setPage(1) }
  function changePerPage(value: number) { setPerPage(value); setPage(1) }

  async function exportExcel() {
    const XLSX = await import('xlsx')
    const header = ['Date (IST)', 'Company', 'Priority', 'Punch in (IST)', 'Punch out (IST)', 'Work time', 'Break time', 'Status', 'Work note']
    const rows = visits.map((visit) => {
      const priority = priorityByCompany.get(visit.companyId)
      return [visit.dateIst, visit.companyName, priority ? priorityLabel[priority] : '', time(visit.punchIn), time(visit.punchOut), fmt(visit.durationSeconds), fmt(visit.breakSeconds), visit.status === 'COMPLETED' ? 'Completed' : 'In progress', visit.workNote ?? '']
    })
    const visitSheet = XLSX.utils.aoa_to_sheet([header, ...rows])
    visitSheet['!cols'] = [{ wch: 12 }, { wch: 28 }, { wch: 10 }, { wch: 14 }, { wch: 14 }, { wch: 12 }, { wch: 12 }, { wch: 14 }, { wch: 30 }]
    const summarySheet = XLSX.utils.aoa_to_sheet([['Range', rangeLabel], ['Completed visits', completedVisits], ['Work duration', fmt(workSeconds)], ['Break time', fmt(breakSecondsTotal)], ['High priority ratio', `${highPriorityRatio}%`]])
    summarySheet['!cols'] = [{ wch: 20 }, { wch: 22 }]
    const workbook = XLSX.utils.book_new()
    XLSX.utils.book_append_sheet(workbook, summarySheet, 'Summary')
    XLSX.utils.book_append_sheet(workbook, visitSheet, 'Visits')
    const slug = range === 'Custom' ? `${customFrom}-to-${customTo}` : range.toLowerCase().replaceAll(' ', '-')
    XLSX.writeFile(workbook, `visittrack-${slug}.xlsx`)
  }

  return <section className="reports-view">
    <div className="report-toolbar">
      <div><h2>Field activity report</h2><p>Review visits, net hours, and breaks for your selected range.</p></div>
      <button className="primary-button" onClick={exportExcel} disabled={visits.length === 0}>{icon('download')} Export Excel</button>
    </div>
    <div className="report-range" role="group" aria-label="Date range">
      {rangeOptions.map((value) => <button key={value} className={range === value ? 'range-active' : ''} aria-pressed={range === value} onClick={() => chooseRange(value)}>{value}</button>)}
    </div>
    {range === 'Custom' && <div className="report-custom">
      <label>From<input type="date" value={customFrom} max={customTo} onChange={(event) => { setCustomFrom(event.target.value); setPage(1) }} /></label>
      <label>To<input type="date" value={customTo} min={customFrom} onChange={(event) => { setCustomTo(event.target.value); setPage(1) }} /></label>
      {!bounds && <p className="report-date-error" role="alert">Choose a start date that is on or before the end date.</p>}
    </div>}
    <div className="report-metrics">
      <Metric iconName="pin_drop" label="TOTAL VISITS" value={String(completedVisits)} caption={rangeLabel} color="teal" />
      <Metric iconName="schedule" label="WORK DURATION" value={fmt(workSeconds)} caption="Net hours" color="amber" />
      <Metric iconName="coffee" label="BREAK TIME" value={fmt(breakSecondsTotal)} caption="Across visits" color="coral" />
      <Metric iconName="priority_high" label="HIGH PRIORITY RATIO" value={`${highPriorityRatio}%`} caption={`${highPriorityVisits} high-priority visits`} color="sage" />
    </div>
    <div className="logs-card">
      <div className="logs-header">
        <div className="logs-title">{icon('format_list_bulleted')}<div><h2>Detailed visits</h2><span>{visits.length} records · {rangeLabel}</span></div></div>
      </div>
      <div className="table-wrap">
        <table>
          <thead><tr><th>DATE</th><th>COMPANY</th><th>PUNCH IN (IST)</th><th>PUNCH OUT (IST)</th><th>WORK TIME</th><th>BREAK TIME</th><th>STATUS</th><th>WORK NOTE</th></tr></thead>
          <tbody>
            {pageRows.map((visit) => <tr key={visit.id}>
              <td className="numeric">{visit.dateIst}</td>
              <td><strong>{visit.companyName}</strong></td>
              <td className="numeric">{time(visit.punchIn)}</td>
              <td className="numeric">{time(visit.punchOut)}</td>
              <td className="numeric duration-cell">{fmt(visit.durationSeconds)}</td>
              <td className="numeric">{fmt(visit.breakSeconds)}</td>
              <td><span className={`status-chip ${visit.status === 'COMPLETED' ? 'status-complete' : 'status-live'}`}>{visit.status === 'COMPLETED' ? 'Completed' : 'In progress'}</span></td>
              <td><span className="work-note">{visit.workNote || '—'}</span></td>
            </tr>)}
            {visits.length === 0 && <tr><td colSpan={8} className="empty-row">{bounds ? 'No visits in this date range.' : 'Choose a valid date range to see visits.'}</td></tr>}
          </tbody>
        </table>
      </div>
      {visits.length > 0 && <div className="pagination">
        <label>SHOW <select value={perPage} onChange={(event) => changePerPage(Number(event.target.value))}>{pageSizes.map((value) => <option key={value} value={value}>{value}</option>)}</select> PER PAGE</label>
        <span>Showing {(currentPage - 1) * perPage + 1} to {Math.min(currentPage * perPage, visits.length)} of {visits.length} visits</span>
        <div>
          <button disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}>Prev</button>
          <button disabled={currentPage >= pageCount} onClick={() => setPage(currentPage + 1)}>Next</button>
        </div>
      </div>}
    </div>
  </section>
}

function Metric({ iconName, label, value, caption, color }: { iconName: string; label: string; value: string; caption: string; color: string }) {
  return <article><span className={`metric-icon ${color}`}>{icon(iconName)}</span><span className="metric-label">{label}</span><strong className="numeric">{value}</strong><small>{caption}</small></article>
}
