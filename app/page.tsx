'use client'

import { useEffect, useMemo, useState } from 'react'

type Company = { id: number; name: string; city: string; contact: string; phone: string; priority: 'High' | 'Medium' | 'Low'; archived?: boolean }
type Visit = { company: string; start: string; end?: string; duration: number; note: string; breakSeconds: number }

const initialCompanies: Company[] = [
  { id: 1, name: 'Tata Consultancy Services', city: 'Mumbai, Maharashtra', contact: 'Ananya Sharma', phone: '+91 98765 43210', priority: 'High' },
  { id: 2, name: 'Reliance Industries', city: 'Navi Mumbai, Maharashtra', contact: 'Rohan Mehta', phone: '+91 98200 11342', priority: 'High' },
  { id: 3, name: 'Apex Infotech', city: 'Pune, Maharashtra', contact: 'Priya Desai', phone: '+91 97654 88721', priority: 'Medium' },
  { id: 4, name: 'Infosys Limited', city: 'Pune, Maharashtra', contact: 'Karan Kulkarni', phone: '+91 98900 22114', priority: 'Medium' },
  { id: 5, name: 'Mahindra Logistics', city: 'Thane, Maharashtra', contact: 'Ishita Rao', phone: '+91 98190 14322', priority: 'Low' },
]
const quickNotes = ['Delivery & Verification', 'Contract Proposal Signed', 'Follow-up Scheduled', 'Initial Client Meeting', 'Support & Maintenance']
const navItems = [
  { label: 'Dashboard', icon: 'space_dashboard' }, { label: 'Companies', icon: 'domain' },
  { label: 'Reports', icon: 'bar_chart' }, { label: 'Profile', icon: 'person' },
]
const fmt = (seconds: number) => `${String(Math.floor(Math.max(0, seconds) / 3600)).padStart(2, '0')}:${String(Math.floor((Math.max(0, seconds) % 3600) / 60)).padStart(2, '0')}:${String(Math.max(0, seconds) % 60).padStart(2, '0')}`
const icon = (name: string, extra = '') => <span aria-hidden="true" className={`material-symbols-outlined ${extra}`}>{name}</span>

export default function Home() {
  const [section, setSection] = useState('Dashboard')
  const [companies, setCompanies] = useState(initialCompanies)
  const [visits, setVisits] = useState<Visit[]>([
    { company: 'Tata Consultancy Services', start: '09:12:08', end: '10:28:41', duration: 4593, note: 'Follow-up Scheduled', breakSeconds: 0 },
    { company: 'Apex Infotech', start: '11:04:16', end: '12:16:02', duration: 4306, note: 'Contract Proposal Signed', breakSeconds: 240 },
  ])
  const [active, setActive] = useState<{ company: Company; startedAt: number; breakAt?: number; breakSeconds: number } | null>(null)
  const [now, setNow] = useState(Date.now())
  const [elapsed, setElapsed] = useState(0)
  const [target, setTarget] = useState(4)
  const [targetOpen, setTargetOpen] = useState(false)
  const [addOpen, setAddOpen] = useState(false)
  const [noteOpen, setNoteOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')
  const [note, setNote] = useState(quickNotes[2])
  const [mobileNav, setMobileNav] = useState(false)

  useEffect(() => {
    const timer = window.setInterval(() => {
      const stamp = Date.now()
      setNow(stamp)
      if (active) setElapsed(Math.max(0, Math.floor((stamp - active.startedAt) / 1000) - active.breakSeconds - (active.breakAt ? Math.floor((stamp - active.breakAt) / 1000) : 0)))
    }, 1000)
    return () => window.clearInterval(timer)
  }, [active])

  const totalSeconds = visits.reduce((sum, visit) => sum + visit.duration, 0) + (active ? elapsed : 0)
  const matchingCompanies = useMemo(() => companies.filter((company) => !company.archived && `${company.name} ${company.city} ${company.contact}`.toLowerCase().includes(query.toLowerCase())), [companies, query])
  const dateLabel = new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }).format(now)

  function startVisit(company: Company) {
    setActive({ company, startedAt: Date.now(), breakSeconds: 0 })
    setElapsed(0)
  }
  function finishVisit(workNote = note) {
    if (!active) return
    const precise = Math.max(0, Math.floor((Date.now() - active.startedAt) / 1000) - active.breakSeconds - (active.breakAt ? Math.floor((Date.now() - active.breakAt) / 1000) : 0))
    setVisits((current) => [...current, { company: active.company.name, start: new Date(active.startedAt).toLocaleTimeString('en-IN', { hour12: false }), end: new Date().toLocaleTimeString('en-IN', { hour12: false }), duration: precise, note: workNote, breakSeconds: active.breakSeconds + (active.breakAt ? Math.floor((Date.now() - active.breakAt) / 1000) : 0) }])
    setActive(null); setElapsed(0); setNoteOpen(false)
  }
  function exportCsv() {
    const rows = [['Company', 'Punch in (IST)', 'Punch out (IST)', 'Net work time', 'Break time', 'Work note'], ...visits.map((v) => [v.company, v.start, v.end ?? '', fmt(v.duration), fmt(v.breakSeconds), v.note])]
    const content = '\uFEFF' + rows.map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(',')).join('\r\n')
    const link = document.createElement('a'); link.href = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' })); link.download = 'visittrack-visits.csv'; link.click(); URL.revokeObjectURL(link.href)
  }

  return (
    <main className="app-shell">
      <header className="topbar">
        <a href="#dashboard" className="brand" onClick={(e) => { e.preventDefault(); setSection('Dashboard') }}>
          <span className="brand-mark">{icon('pin_drop')}</span><span className="brand-name">VisitTrack</span><span className="pro-badge">PRO</span>
        </a>
        <button className="mobile-menu" aria-label="Toggle navigation" onClick={() => setMobileNav(!mobileNav)}>{icon('menu')}</button>
        <nav className={`nav-pills ${mobileNav ? 'nav-open' : ''}`} aria-label="Main navigation">
          {navItems.map((item) => <button key={item.label} className={`nav-item ${section === item.label ? 'selected' : ''}`} onClick={() => { setSection(item.label); setMobileNav(false) }}>{icon(item.icon)}<span>{item.label}</span></button>)}
        </nav>
        <div className="top-actions"><span className="streak-pill">{icon('local_fire_department')} <strong>5-day streak</strong></span><span className="date-chip">{icon('calendar_today')}<span>{dateLabel}</span></span><button className="avatar" aria-label="User profile">RS</button></div>
      </header>
      <div className="workspace">
        <aside className="sidebar">
          <div className="workspace-label">WORKSPACE</div>
          {navItems.map((item) => <button key={item.label} className={`side-link ${section === item.label ? 'side-active' : ''}`} onClick={() => setSection(item.label)}>{icon(item.icon)}{item.label}</button>)}
          <div className="side-bottom"><div className="trial-card"><div className="trial-icon">{icon('hourglass_top')}</div><div><strong>Free trial</strong><p>58 days remaining</p></div><span className="trial-arrow">{icon('chevron_right')}</span><div className="trial-meter"><span /></div></div><div className="account-row"><div className="avatar small">RS</div><div className="account-copy"><strong>Riya Sharma</strong><span>Field representative</span></div>{icon('more_horiz')}</div></div>
        </aside>
        <section className="content">
          <div className="mobile-heading"><span>VisitTrack PRO</span><span className="online-status"><i /> Online</span></div>
          <div className="page-heading"><div><div className="eyebrow">FIELD OPERATIONS <span>·</span> {dateLabel.toUpperCase()}</div><h1>{section === 'Dashboard' ? 'Good afternoon, Riya' : section}</h1><p>{section === 'Dashboard' ? 'Make today count. Your next client is one visit away.' : `Your field activity and ${section.toLowerCase()} at a glance.`}</p></div><div className="heading-right"><span className="greeting-date">{icon('calendar_month')} {new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' }).format(now)}</span><span className="greeting-streak">{icon('local_fire_department')} 5-day streak</span></div></div>
          {active && <div className="active-bar"><div className="active-company"><span className="live-dot" /><div><strong>{active.company.name}</strong><span>{active.breakAt ? 'On break' : 'Visit in progress'} · Started {new Date(active.startedAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</span></div></div><div className="active-timer">{fmt(elapsed)}</div><div className="active-actions"><button className="break-button" onClick={() => setActive((current) => current ? current.breakAt ? { ...current, breakSeconds: current.breakSeconds + Math.floor((Date.now() - current.breakAt) / 1000), breakAt: undefined } : { ...current, breakAt: Date.now() } : null)}>{icon(active.breakAt ? 'play_arrow' : 'coffee')} {active.breakAt ? 'Resume' : 'Take break'}</button><button className="punch-out" onClick={() => setNoteOpen(true)}>{icon('stop_circle')} Punch out</button></div></div>}
          {section === 'Dashboard' && <>
            <section className="target-card"><div className="target-top"><div className="target-title"><span className="target-icon">{icon('flag')}</span><div><div className="eyebrow">YOUR DAILY GOAL</div><h2>Today's field target <span>{target} visits</span></h2></div></div><button className="tune-button" onClick={() => setTargetOpen(true)}>{icon('tune')} Tune target</button></div><div className="target-meta"><span className="complete-pill">{visits.length}/{target} completed</span><span className="hours-today"><span>HOURS LOGGED TODAY</span><strong className="numeric">{fmt(totalSeconds)}</strong></span></div><div className="progress-track"><span style={{ width: `${Math.min(100, visits.length / target * 100)}%` }} /></div><div className="progress-labels"><span>{visits.length === 0 ? 'Start your first visit to get moving' : 'Great pace — keep the momentum going'}</span><span>{Math.min(100, Math.round(visits.length / target * 100))}%</span></div></section>
            <section className="section-block"><div className="section-heading"><div className="section-title"><span className="bolt-icon">{icon('bolt')}</span><div><h2>Quick punch in</h2><p>Choose a client to start tracking your visit.</p></div><span className="count-pill">{companies.length} companies</span></div><div className="carousel-controls"><button aria-label="Scroll companies left" onClick={() => document.getElementById('company-strip')?.scrollBy({ left: -320, behavior: 'smooth' })}>{icon('chevron_left')}</button><button aria-label="Scroll companies right" onClick={() => document.getElementById('company-strip')?.scrollBy({ left: 320, behavior: 'smooth' })}>{icon('chevron_right')}</button><button className="text-link" onClick={() => setSection('Companies')}>All companies {icon('arrow_forward')}</button></div></div><div className="company-strip" id="company-strip">{companies.filter((company) => !company.archived).map((company) => <article className="company-card" key={company.id}><div className="company-card-top"><span className={`priority priority-${company.priority.toLowerCase()}`}><i />{company.priority} priority</span><span className="visit-count">{visits.filter((v) => v.company === company.name).length} visits</span></div><h3>{company.name}</h3><p className="company-location">{icon('location_on')}{company.city}</p><div className="contact-line"><span className="contact-avatar">{company.contact.split(' ').map((part) => part[0]).join('').slice(0, 2)}</span><span className="contact-name">{company.contact}</span><a href={`tel:${company.phone.replaceAll(' ', '')}`}>{company.phone}</a></div><div className="company-card-actions"><a className="map-button" target="_blank" rel="noreferrer" href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(company.name + ' ' + company.city)}`}>{icon('near_me')} Map</a><button className={`punch-button ${active?.company.id === company.id ? 'is-punched' : ''}`} disabled={!!active && active.company.id !== company.id} onClick={() => active?.company.id === company.id ? setNoteOpen(true) : startVisit(company)}>{icon(active?.company.id === company.id ? 'stop_circle' : 'play_arrow')} {active?.company.id === company.id ? 'Punch out' : active ? 'In progress' : 'Punch in'}</button></div></article>)}</div></section>
            <section className="logs-card"><div className="logs-header"><div className="logs-title">{icon('calendar_month')}<div><h2>Today's visit log</h2><span>{visits.length} visits logged</span></div></div><div className="logs-total"><span>TOTAL WORK TIME</span><strong className="numeric">{fmt(totalSeconds)}</strong></div></div><div className="table-wrap"><table><thead><tr><th>COMPANY</th><th>PUNCH IN (IST)</th><th>PUNCH OUT (IST)</th><th>DURATION</th><th>BREAK</th><th>WORK NOTE</th></tr></thead><tbody>{visits.map((visit, index) => <tr key={`${visit.company}-${index}`}><td><strong>{visit.company}</strong></td><td className="numeric">{visit.start}</td><td className="numeric">{visit.end}</td><td className="numeric duration-cell">{fmt(visit.duration)}</td><td className="numeric">{fmt(visit.breakSeconds)}</td><td><span className="work-note">{visit.note}</span></td></tr>)}{visits.length === 0 && <tr><td colSpan={6} className="empty-row">Your completed visits will appear here.</td></tr>}</tbody></table></div></section>
          </>}
          {section === 'Companies' && <section className="directory-card"><div className="directory-top"><div><h2>Your companies</h2><p>Manage your client relationships and field visits.</p></div><button className="primary-button" onClick={() => setAddOpen(true)}>{icon('add')} Add company</button></div><div className="directory-tools"><div className="search-box">{icon('search')}<input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search name, city or contact" /></div><div className="filter-pills"><button className="filter-active">Active <span>{companies.filter((c) => !c.archived).length}</span></button><button onClick={() => setCompanies((current) => current.map((c) => ({ ...c, archived: !c.archived })))}>Archived</button></div></div><div className="directory-grid">{matchingCompanies.map((company) => <article key={company.id} className="company-card"><div className="company-card-top"><span className={`priority priority-${company.priority.toLowerCase()}`}><i />{company.priority} priority</span><span className="visit-count">{visits.filter((v) => v.company === company.name).length} visits</span></div><h3>{company.name}</h3><p className="company-location">{icon('location_on')}{company.city}</p><div className="contact-line"><span className="contact-avatar">{company.contact.split(' ').map((part) => part[0]).join('').slice(0, 2)}</span><span className="contact-name">{company.contact}</span><a href={`tel:${company.phone.replaceAll(' ', '')}`}>{company.phone}</a></div><div className="company-card-actions"><a className="map-button" target="_blank" rel="noreferrer" href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(company.name + ' ' + company.city)}`}>{icon('near_me')} Map</a><button className="punch-button" disabled={!!active} onClick={() => startVisit(company)}>{icon('play_arrow')} Punch in</button></div></article>)}</div>{matchingCompanies.length === 0 && <div className="empty-state">No companies match your search yet.</div>}</section>}
          {section === 'Reports' && <section className="reports-view"><div className="report-toolbar"><div><h2>Field activity report</h2><p>A clear picture of your visits and working hours.</p></div><button className="primary-button" onClick={exportCsv}>{icon('download')} Export CSV</button></div><div className="report-range">{['Today', 'Yesterday', 'This week', 'This month'].map((range, index) => <button key={range} className={index === 0 ? 'range-active' : ''}>{range}</button>)}</div><div className="report-metrics"><article><span className="metric-icon teal">{icon('pin_drop')}</span><span className="metric-label">TOTAL VISITS</span><strong className="numeric">{visits.length}</strong><small>Today</small></article><article><span className="metric-icon amber">{icon('schedule')}</span><span className="metric-label">WORK DURATION</span><strong className="numeric">{fmt(totalSeconds)}</strong><small>Net hours</small></article><article><span className="metric-icon coral">{icon('coffee')}</span><span className="metric-label">BREAK TIME</span><strong className="numeric">{fmt(visits.reduce((sum, v) => sum + v.breakSeconds, 0))}</strong><small>Across all visits</small></article><article><span className="metric-icon sage">{icon('domain')}</span><span className="metric-label">ACTIVE CLIENTS</span><strong className="numeric">{companies.length}</strong><small>In your directory</small></article></div><div className="logs-card"><div className="logs-header"><div className="logs-title">{icon('format_list_bulleted')}<div><h2>Detailed visits</h2><span>Export-ready visit records</span></div></div></div><div className="table-wrap"><table><thead><tr><th>COMPANY</th><th>PUNCH IN (IST)</th><th>PUNCH OUT (IST)</th><th>DURATION</th><th>BREAK</th><th>WORK NOTE</th></tr></thead><tbody>{visits.map((visit, i) => <tr key={i}><td><strong>{visit.company}</strong></td><td className="numeric">{visit.start}</td><td className="numeric">{visit.end}</td><td className="numeric duration-cell">{fmt(visit.duration)}</td><td className="numeric">{fmt(visit.breakSeconds)}</td><td><span className="work-note">{visit.note}</span></td></tr>)}</tbody></table></div></div></section>}
          {section === 'Profile' && <section className="profile-card"><div className="profile-avatar">RS</div><div><span className="eyebrow">YOUR ACCOUNT</span><h2>Riya Sharma</h2><p>riya.sharma@visittrack.com · Field representative</p><div className="profile-detail"><span>Subscription</span><strong className="trial-status">Trial · 58 days left</strong></div><div className="profile-detail"><span>Daily visit target</span><strong>{target} visits</strong></div><button className="map-button" onClick={() => setTargetOpen(true)}>{icon('tune')} Edit daily target</button></div></section>}
          <footer className="page-footer"><span>VisitTrack PRO <span className="footer-dot">·</span> Field time, accounted for.</span><span>{icon('verified_user')} Secure workspace <span className="footer-dot">·</span> v2.4.0</span></footer>
        </section>
      </div>
      {targetOpen && <div className="modal-backdrop" onClick={() => setTargetOpen(false)}><section className="modal" role="dialog" aria-modal="true" aria-labelledby="target-title" onClick={(e) => e.stopPropagation()}><button className="modal-close" aria-label="Close" onClick={() => setTargetOpen(false)}>{icon('close')}</button><span className="modal-symbol">{icon('flag')}</span><h2 id="target-title">Set your daily target</h2><p>Choose the number of client visits you want to complete each day.</p><div className="target-choices">{[2, 3, 4, 5, 6, 8].map((value) => <button key={value} className={target === value ? 'choice-selected' : ''} onClick={() => setTarget(value)}>{value}<small>visits</small></button>)}</div><button className="primary-button full-button" onClick={() => setTargetOpen(false)}>Save target</button></section></div>}
      {noteOpen && <div className="modal-backdrop" onClick={() => setNoteOpen(false)}><section className="modal" role="dialog" aria-modal="true" aria-labelledby="note-title" onClick={(e) => e.stopPropagation()}><button className="modal-close" aria-label="Close" onClick={() => setNoteOpen(false)}>{icon('close')}</button><span className="modal-symbol">{icon('task_alt')}</span><h2 id="note-title">Wrap up your visit</h2><p>Select a note to keep your client history useful.</p><div className="note-choices">{quickNotes.map((value) => <button key={value} className={note === value ? 'note-selected' : ''} onClick={() => setNote(value)}>{value}{note === value && icon('check')}</button>)}</div><button className="punch-out full-button" onClick={() => finishVisit(note)}>{icon('stop_circle')} Punch out & save</button></section></div>}
      {addOpen && <div className="modal-backdrop" onClick={() => setAddOpen(false)}><form className="modal add-modal" onSubmit={(event) => { event.preventDefault(); const data = new FormData(event.currentTarget); const name = String(data.get('name') || '').trim(); if (!name) return; setCompanies((current) => [...current, { id: Date.now(), name, city: String(data.get('city') || 'India'), contact: String(data.get('contact') || 'New contact'), phone: String(data.get('phone') || ''), priority: String(data.get('priority') || 'Medium') as Company['priority'] }]); setAddOpen(false) }} onClick={(e) => e.stopPropagation()}><button type="button" className="modal-close" aria-label="Close" onClick={() => setAddOpen(false)}>{icon('close')}</button><span className="modal-symbol">{icon('domain_add')}</span><h2>Add a company</h2><p>Add a client to your field directory.</p><label>Company name<input name="name" required placeholder="e.g. Northstar Systems" /></label><div className="form-row"><label>City<input name="city" placeholder="Pune, Maharashtra" /></label><label>Priority<select name="priority"><option>High</option><option selected>Medium</option><option>Low</option></select></label></div><div className="form-row"><label>Contact person<input name="contact" placeholder="Full name" /></label><label>Phone<input name="phone" type="tel" placeholder="+91 ..." /></label></div><button className="primary-button full-button" type="submit">Save company</button></form></div>}
    </main>
  )
}
