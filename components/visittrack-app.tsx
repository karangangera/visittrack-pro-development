'use client'

import Link from 'next/link'
import { useEffect, useMemo, useState, useRef } from 'react'
import { useRouter } from 'next/navigation'
import AppShell from '@/components/app-shell'
import { TrackzyLogo } from '@/components/trackzy-logo'
import { ActiveVisitInfo, CompanyCard, CompanyFormModal, CompanyItem, VisitDetailsModal, VisitDetailsModalData } from '@/components/company-shared'
import { DataPagination, showToast } from '@/components/ui-feedback'
import { compressImageFileInBrowser } from '@/lib/image-compression-client'
import { createCompany, finishVisit, startVisit, toggleBreak, updateCompany, updateDailyTarget } from '@/app/actions/visits'

type Visit = {
  id: string
  companyId: string
  companyName: string
  punchIn: string
  punchOut: string | null
  dateIst: string
  isOnBreak: boolean
  breakStart: string | null
  breakSeconds: number
  durationMinutes: number
  durationSeconds: number
  status: 'IN_PROGRESS' | 'COMPLETED'
  workNote: string | null
  detailedNotes?: string | null
  attachmentDataUrl?: string | null
  attachmentName?: string | null
}

type HistoryVisit = {
  id: string
  companyId: string
  companyName: string
  punchIn: string
  punchOut: string | null
  dateIst: string
  breakSeconds: number
  durationSeconds: number
  status: 'IN_PROGRESS' | 'COMPLETED'
  workNote: string | null
}

type DashboardData = {
  user: {
    id: string
    name: string
    email: string
    role: 'FIELD_REP' | 'SUB_ADMIN' | 'SUPER_ADMIN'
    tenantId?: string
    isParent?: boolean
    isTeamMember?: boolean
    teamRole?: string
    allowedPages?: string[]
    allowedActions?: string[]
    dailyTarget: number
    streakDays: number
    createdAt: string
  }
  subscription: {
    status: string
    expiryDate: string
    daysRemaining: number
    canAddData: boolean
    planCode?: string
    planName?: string
    isExpired?: boolean
    features?: Record<string, { enabled: boolean; limitValue: number | null; tierValue: string | null; displayValue: string }>
  }
  unreadNotifications?: number
  impersonating?: boolean
  companies: CompanyItem[]
  visits: Visit[]
  history: HistoryVisit[]
  active: ActiveVisitInfo | null
  today: string
  serverNow: string
}

const quickNotes = [
  'Follow-up Scheduled',
  'Delivery & Verification',
  'Product Demo',
  'Payment Collection',
  'Initial Inquiry',
]
const priorityRank = { HIGH: 0, MEDIUM: 1, LOW: 2 }
const priorityLabel = { HIGH: 'High', MEDIUM: 'Medium', LOW: 'Low' }
const fmt = (seconds: number) =>
  `${String(Math.floor(Math.max(0, seconds) / 3600)).padStart(2, '0')}:${String(Math.floor((Math.max(0, seconds) % 3600) / 60)).padStart(2, '0')}:${String(Math.max(0, seconds) % 60).padStart(2, '0')}`
const icon = (name: string, extra = '') => (
  <span aria-hidden="true" className={`material-symbols-outlined ${extra}`}>
    {name}
  </span>
)
const time = (value: string | null) =>
  value
    ? new Intl.DateTimeFormat('en-IN', {
        timeZone: 'Asia/Kolkata',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
      }).format(new Date(value))
    : '—'
const displayDate = (value: string) =>
  new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(`${value}T12:00:00+05:30`))

function useLiveNow(enabled: boolean, initialIso: string) {
  const [now, setNow] = useState(() => new Date(initialIso).getTime())
  useEffect(() => {
    if (!enabled) return
    setNow(Date.now())
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [enabled])
  return now
}

function computeActiveTimers(active: ActiveVisitInfo | null, nowMs: number) {
  if (!active) return { activeWorkSeconds: 0, activeBreakSeconds: 0 }
  const currentBreakDelta =
    active.isOnBreak && active.breakStart
      ? Math.max(0, Math.floor((nowMs - new Date(active.breakStart).getTime()) / 1000))
      : 0
  const activeBreakSeconds = active.breakSeconds + currentBreakDelta
  const elapsedTotal = Math.max(0, Math.floor((nowMs - new Date(active.punchIn).getTime()) / 1000))
  const activeWorkSeconds = Math.max(0, elapsedTotal - activeBreakSeconds)
  return { activeWorkSeconds, activeBreakSeconds }
}

export default function VisitTrackApp({ initialData }: { initialData: DashboardData }) {
  const router = useRouter()
  const [companies, setCompanies] = useState(initialData.companies)
  const [visits, setVisits] = useState(initialData.visits)
  const [history, setHistory] = useState(initialData.history)
  const [active, setActive] = useState(initialData.active)
  const [target, setTarget] = useState(initialData.user.dailyTarget)
  const [streakDays, setStreakDays] = useState(initialData.user.streakDays)
  const [targetOpen, setTargetOpen] = useState(false)
  const [addOpen, setAddOpen] = useState(false)
  const [editingCompany, setEditingCompany] = useState<CompanyItem | null>(null)
  const [noteOpen, setNoteOpen] = useState(false)
  const [note, setNote] = useState(quickNotes[0])
  const [detailedNotes, setDetailedNotes] = useState('')
  const [attachmentDataUrl, setAttachmentDataUrl] = useState('')
  const [attachmentName, setAttachmentName] = useState('')
  const [selectedVisit, setSelectedVisit] = useState<VisitDetailsModalData | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [page, setPage] = useState(1)
  const [perPage, setPerPage] = useState(5)

  useEffect(() => {
    setCompanies(initialData.companies)
    setVisits(initialData.visits)
    setHistory(initialData.history)
    setActive(initialData.active)
    setTarget(initialData.user.dailyTarget)
    setStreakDays(initialData.user.streakDays)
  }, [initialData])

  useEffect(() => {
    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') router.refresh()
    }
    const timer = window.setInterval(refreshWhenVisible, 30_000)
    window.addEventListener('focus', refreshWhenVisible)
    document.addEventListener('visibilitychange', refreshWhenVisible)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', refreshWhenVisible)
      document.removeEventListener('visibilitychange', refreshWhenVisible)
    }
  }, [router])

  const todayCompleted = visits.filter((visit) => visit.status === 'COMPLETED').length
  const completedWorkedSeconds = useMemo(
    () => visits.filter((v) => v.status === 'COMPLETED').reduce((sum, visit) => sum + visit.durationSeconds, 0),
    [visits],
  )
  const completedBreakSeconds = useMemo(
    () => visits.filter((v) => v.status === 'COMPLETED').reduce((sum, visit) => sum + visit.breakSeconds, 0),
    [visits],
  )

  const dateLabel = displayDate(initialData.today)
  const visitedToday = useMemo(() => new Set(visits.map((visit) => visit.companyId)), [visits])

  const companyStats = useMemo(() => {
    const map = new Map<string, { count: number; lastVisit: string | null }>()
    for (const visit of history) {
      const existing = map.get(visit.companyId)
      if (!existing) {
        map.set(visit.companyId, { count: 1, lastVisit: visit.punchIn })
      } else {
        existing.count += 1
        if (!existing.lastVisit || visit.punchIn > existing.lastVisit) {
          existing.lastVisit = visit.punchIn
        }
      }
    }
    return map
  }, [history])

  const queue = useMemo(
    () =>
      companies
        .filter((company) => !company.isArchived && !visitedToday.has(company.id))
        .sort(
          (a, b) =>
            priorityRank[a.priority] - priorityRank[b.priority] ||
            (companyStats.get(a.id)?.lastVisit ?? '').localeCompare(companyStats.get(b.id)?.lastVisit ?? '') ||
            a.name.localeCompare(b.name),
        ),
    [companies, visitedToday, companyStats],
  )

  const activeCompaniesOrdered = useMemo(
    () =>
      companies
        .filter((company) => !company.isArchived)
        .sort((a, b) => priorityRank[a.priority] - priorityRank[b.priority] || a.name.localeCompare(b.name)),
    [companies],
  )

  const greetingHour = Number(
    new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', hour: 'numeric', hour12: false }).format(
      new Date(initialData.serverNow),
    ),
  )
  const greetingText = greetingHour < 12 ? 'Good morning' : greetingHour < 17 ? 'Good afternoon' : 'Good evening'

  async function perform<T>(operation: () => Promise<T>, onSuccess?: (value: T) => void) {
    setError('')
    setBusy(true)
    try {
      const value = await operation()
      onSuccess?.(value)
      router.refresh()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Something went wrong. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  async function punchIn(company: CompanyItem) {
    await perform(
      () => startVisit(company.id),
      (record) => {
        setActive({
          id: record.id,
          companyId: company.id,
          companyName: company.name,
          punchIn: record.punchIn,
          isOnBreak: false,
          breakStart: null,
          breakSeconds: 0,
        })
        const newVisit: Visit = {
          id: record.id,
          companyId: company.id,
          companyName: company.name,
          punchIn: record.punchIn,
          punchOut: null,
          dateIst: record.dateIst,
          isOnBreak: false,
          breakStart: null,
          breakSeconds: 0,
          durationMinutes: 0,
          durationSeconds: 0,
          status: 'IN_PROGRESS',
          workNote: null,
        }
        setVisits((current) => [newVisit, ...current])
        setHistory((current) => [
          {
            id: record.id,
            companyId: company.id,
            companyName: company.name,
            punchIn: record.punchIn,
            punchOut: null,
            dateIst: record.dateIst,
            breakSeconds: 0,
            durationSeconds: 0,
            status: 'IN_PROGRESS',
            workNote: null,
          },
          ...current,
        ])
        if (typeof record.streakDays === 'number') setStreakDays(record.streakDays)
        showToast({ type: 'success', title: 'Punched In', message: `Visit started at ${company.name}.` })
      },
    )
  }

  const canAction = (key: string) =>
    initialData.user.isParent !== false || Boolean(initialData.user.allowedActions?.includes(key))
  const canPage = (key: string) =>
    initialData.user.isParent !== false || Boolean(initialData.user.allowedPages?.includes(key))
  const canAttach = Boolean(initialData.subscription.features?.visit_attachments?.enabled) && canAction('visits.update')

  async function punchOut() {
    await perform(
      () =>
        finishVisit(
          note,
          canAttach && (detailedNotes || attachmentDataUrl)
            ? { detailedNotes, attachmentDataUrl: attachmentDataUrl || undefined, attachmentName: attachmentName || undefined }
            : undefined,
        ),
      (result) => {
        setVisits((current) =>
          current.map((v) =>
            v.id === result.id
              ? {
                  ...v,
                  punchOut: result.punchOut,
                  isOnBreak: false,
                  breakStart: null,
                  breakSeconds: result.breakSeconds,
                  durationSeconds: result.durationSeconds,
                  durationMinutes: Math.round(result.durationSeconds / 60),
                  status: 'COMPLETED',
                  workNote: result.workNote,
                  detailedNotes: result.detailedNotes ?? null,
                  attachmentDataUrl: result.attachmentDataUrl ?? null,
                  attachmentName: result.attachmentName ?? null,
                }
              : v,
          ),
        )
        setHistory((current) =>
          current.map((v) =>
            v.id === result.id
              ? {
                  ...v,
                  punchOut: result.punchOut,
                  breakSeconds: result.breakSeconds,
                  durationSeconds: result.durationSeconds,
                  status: 'COMPLETED',
                  workNote: result.workNote,
                }
              : v,
          ),
        )
        if (typeof result.streakDays === 'number') setStreakDays(result.streakDays)
        setActive(null)
        setNoteOpen(false)
        setNote(quickNotes[0])
        setDetailedNotes('')
        setAttachmentDataUrl('')
        setAttachmentName('')
        showToast({ type: 'success', title: 'Visit Saved', message: `Punched out with note "${result.workNote}".` })
      },
    )
  }

  async function handleToggleBreak() {
    await perform(toggleBreak, () => {
      const nowIso = new Date().toISOString()
      setActive((current) => {
        if (!current) return null
        if (current.isOnBreak && current.breakStart) {
          const delta = Math.max(0, Math.floor((Date.now() - new Date(current.breakStart).getTime()) / 1000))
          const nextBreak = current.breakSeconds + delta
          setVisits((vs) =>
            vs.map((v) => (v.id === current.id ? { ...v, isOnBreak: false, breakStart: null, breakSeconds: nextBreak } : v)),
          )
          return { ...current, isOnBreak: false, breakSeconds: nextBreak, breakStart: null }
        }
        setVisits((vs) =>
          vs.map((v) => (v.id === current.id ? { ...v, isOnBreak: true, breakStart: nowIso } : v)),
        )
        return { ...current, isOnBreak: true, breakStart: nowIso }
      })
    })
  }

  async function saveTarget(value: number) {
    await perform(
      () => updateDailyTarget(value),
      () => {
        setTarget(value)
        setTargetOpen(false)
      },
    )
  }

  async function saveCompany(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const priority = String(data.get('priority')) as CompanyItem['priority']
    const payload = {
      name: String(data.get('name') ?? ''),
      city: String(data.get('city') ?? ''),
      address: String(data.get('address') ?? ''),
      contactPerson: String(data.get('contact') ?? ''),
      phone: String(data.get('phone') ?? ''),
      priority,
      notes: String(data.get('notes') ?? ''),
    }
    await perform(
      () => (editingCompany ? updateCompany(editingCompany.id, payload) : createCompany(payload)),
      (company) => {
        setCompanies((current) =>
          editingCompany
            ? current.map((item) => (item.id === editingCompany.id ? (company as CompanyItem) : item))
            : [(company as CompanyItem), ...current],
        )
        setAddOpen(false)
        setEditingCompany(null)
        showToast({
          type: 'success',
          title: editingCompany ? 'Company Updated' : 'Company Added',
          message: `${(company as CompanyItem).name} saved.`,
        })
      },
    )
  }

  const stripRef = useRef<HTMLDivElement>(null)
  const [scrollEdges, setScrollEdges] = useState({ left: false, right: false })
  useEffect(() => {
    const strip = stripRef.current
    if (!strip) return
    const measure = () => setScrollEdges({
      left: strip.scrollLeft > 1,
      right: strip.scrollLeft + strip.clientWidth < strip.scrollWidth - 1,
    })
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(strip)
    Array.from(strip.children).forEach(child => observer.observe(child))
    strip.addEventListener('scroll', measure, { passive: true })
    return () => { observer.disconnect(); strip.removeEventListener('scroll', measure) }
  }, [activeCompaniesOrdered])
  const pageCount = Math.max(1, Math.ceil(visits.length / perPage))
  const safePage = Math.min(page, pageCount)
  const pageRows = visits.slice((safePage - 1) * perPage, safePage * perPage)

  return (
    <AppShell
      user={{
        id: initialData.user.id,
        name: initialData.user.name,
        email: initialData.user.email,
        role: initialData.user.role,
        isParent: initialData.user.isParent,
        isTeamMember: initialData.user.isTeamMember,
        allowedPages: initialData.user.allowedPages,
        streakDays,
        subscriptionStatus: initialData.subscription.status,
        daysRemaining: initialData.subscription.daysRemaining,
        planCode: initialData.subscription.planCode,
        planName: initialData.subscription.planName,
        unreadNotifications: initialData.unreadNotifications,
      }}
      title={`${greetingText}, ${initialData.user.name.split(' ')[0]}`}
      subtitle="Priority queue visit planner, live hours tracker, and field execution dashboard."
      dateLabel={dateLabel}
      impersonating={initialData.impersonating}
    >
      {busy && <div className="global-busy-bar" role="status" aria-label="Updating..." />}
      {error && (
        <div className="action-error" role="alert">
          {icon('error')}
          <span>{error}</span>
          <button type="button" onClick={() => setError('')} aria-label="Dismiss error">
            {icon('close')}
          </button>
        </div>
      )}
      {!initialData.subscription.canAddData && (
        <div className="subscription-notice" role="status">
          {icon('info')} Your free trial or subscription has expired. Visit <Link href="/upgrade">Upgrade Plan</Link> to resume field activity.
        </div>
      )}
      {active && (
        <ActiveVisitBar
          active={active}
          serverNow={initialData.serverNow}
          busy={busy}
          onToggleBreak={handleToggleBreak}
          onPunchOutClick={() => setNoteOpen(true)}
        />
      )}
      <section className="summary-grid dashboard-summary">
        <article className="hero-card">
          <div className="hero-top">
            <span className="hero-chip">{icon('near_me')} NEXT VISIT</span>
            {queue[0] && (
              <>
                <span className={`priority priority-${queue[0].priority.toLowerCase()}`}>
                  <i />
                  {priorityLabel[queue[0].priority]} priority
                </span>
                <span className="queue-position">1st of {queue.length} in queue</span>
              </>
            )}
          </div>
          {queue[0] ? (
            <>
              <h2>{queue[0].name}</h2>
              <p className="hero-location">
                {icon('location_on')} {queue[0].address || queue[0].city}
                {queue[0].address && queue[0].city ? ` · ${queue[0].city}` : ''}
              </p>
              <p className="hero-contact">
                {icon('person')} <span className="hero-contact-name">{queue[0].contactPerson || 'No contact added'}</span>
                {queue[0].phone && (
                  <>
                    <a href={`tel:${queue[0].phone.replaceAll(' ', '')}`}>{queue[0].phone}</a>
                  </>
                )}
              </p>
              {queue.length > 1 && (
                <p className="hero-up-next">
                  Up next: {queue.slice(1, 3).map((c) => `${c.name} (${priorityLabel[c.priority]})`).join(' → ')}
                </p>
              )}
              <div className="hero-actions">
                <button
                  type="button"
                  className="hero-punch"
                  disabled={!initialData.subscription.canAddData || !canAction('visits.create') || !!active || busy}
                  title={!canAction('visits.create') ? 'Your team role cannot punch in' : active ? 'Punch out of active visit first' : undefined}
                  onClick={() => punchIn(queue[0])}
                >
                  {icon('play_arrow')} Punch in
                </button>
                <a
                  className="hero-map"
                  target="_blank"
                  rel="noreferrer"
                  href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(
                    [queue[0].name, queue[0].address, queue[0].city].filter(Boolean).join(' '),
                  )}`}
                >
                  {icon('near_me')} Map
                </a>
              </div>
              <span className="hero-decoration">{icon('alt_route')}</span>
            </>
          ) : (
            <div className="queue-empty">
              <span className="material-symbols-outlined" aria-hidden="true">
                task_alt
              </span>
              <h2>{active ? 'You are all set' : 'All caught up for today'}</h2>
              <p>{active ? 'Finish your current visit to see the next priority.' : 'Every active company has been visited today.'}</p>
            </div>
          )}
        </article>
        <article className="target-card">
          <div className="target-title">
            <span className="target-icon">{icon('flag')}</span>
            <div>
              <div className="eyebrow">YOUR DAILY GOAL</div>
              <h2>Today&apos;s field target</h2>
            </div>
          </div>
          <div className="ring-wrap">
            <svg
              className="progress-ring"
              viewBox="0 0 120 120"
              role="img"
              aria-label={`${todayCompleted} of ${target} visits completed`}
            >
              <circle cx="60" cy="60" r="49" fill="none" stroke="#E6F4F1" strokeWidth="10" />
              <circle
                cx="60"
                cy="60"
                r="49"
                fill="none"
                stroke="#0B4F4A"
                strokeWidth="10"
                strokeLinecap="round"
                strokeDasharray={`${Math.min(1, todayCompleted / target) * 308} 308`}
                transform="rotate(-90 60 60)"
              />
              <text x="60" y="56" textAnchor="middle" className="ring-value">
                {todayCompleted}/{target}
              </text>
              <text x="60" y="73" textAnchor="middle" className="ring-caption">
                VISITS
              </text>
            </svg>
            <button
              type="button"
              className="tune-button"
              disabled={!initialData.subscription.canAddData}
              onClick={() => setTargetOpen(true)}
            >
              {icon('tune')} Edit target
            </button>
          </div>
          <div className="target-meta">
            <span className="complete-pill">
              {todayCompleted}/{target} completed
            </span>
            <span className="completion-rate">{Math.min(100, Math.round((todayCompleted / target) * 100))}%</span>
          </div>
        </article>
        <HoursSummaryCard
          active={active}
          serverNow={initialData.serverNow}
          completedWorkedSeconds={completedWorkedSeconds}
          completedBreakSeconds={completedBreakSeconds}
          todayCompleted={todayCompleted}
        />
      </section>
      <section className="section-block dashboard-quick" id="quick-punch">
        <div className="section-heading">
          <div className="section-title">
            <span className="bolt-icon">{icon('bolt')}</span>
            <div>
              <h2>Quick punch in <span className="count-pill">{activeCompaniesOrdered.length} {activeCompaniesOrdered.length === 1 ? 'company' : 'companies'}</span></h2>
              <p>Ordered by priority: High, then Medium, then Low.</p>
            </div>
          </div>
          <div className="carousel-controls">
            <button
              type="button"
              aria-label="Scroll companies left"
              aria-controls="company-strip"
              disabled={!scrollEdges.left}
              onClick={() => document.getElementById('company-strip')?.scrollBy({ left: -320, behavior: 'smooth' })}
            >
              {icon('chevron_left')}
            </button>
            <button
              type="button"
              aria-label="Scroll companies right"
              aria-controls="company-strip"
              disabled={!scrollEdges.right}
              onClick={() => document.getElementById('company-strip')?.scrollBy({ left: 320, behavior: 'smooth' })}
            >
              {icon('chevron_right')}
            </button>
            {canPage('companies') && (
              <Link className="text-link" href="/companies">
                All companies {icon('arrow_forward')}
              </Link>
            )}
          </div>
        </div>
        <div className="company-strip" id="company-strip" ref={stripRef}>
          {activeCompaniesOrdered.map((company) => {
            const stats = companyStats.get(company.id)
            return (
              <CompanyCard
                key={company.id}
                company={company}
                visits={stats?.count ?? 0}
                lastVisit={stats?.lastVisit ?? null}
                active={active}
                busy={busy}
                canAddData={initialData.subscription.canAddData}
                canPunch={canAction('visits.create')}
                canUpdate={canAction('companies.update')}
                canDelete={canAction('companies.delete')}
                onPunch={() => punchIn(company)}
                onEdit={() => {
                  setEditingCompany(company)
                  setAddOpen(true)
                }}
              />
            )
          })}
        </div>
      </section>
      <TodayVisitLogs
        visits={visits}
        pageRows={pageRows}
        active={active}
        serverNow={initialData.serverNow}
        completedWorkedSeconds={completedWorkedSeconds}
        todayCompleted={todayCompleted}
        page={safePage}
        perPage={perPage}
        pageCount={pageCount}
        setPage={setPage}
        setPerPage={setPerPage}
        onSelectVisit={setSelectedVisit}
      />
      {targetOpen && (
        <div className="modal-backdrop" onClick={() => setTargetOpen(false)}>
          <section
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="target-title"
            onClick={(event) => event.stopPropagation()}
          >
            <button type="button" className="modal-close" aria-label="Close" onClick={() => setTargetOpen(false)}>
              {icon('close')}
            </button>
            <span className="modal-symbol">{icon('flag')}</span>
            <h2 id="target-title">Set your daily target</h2>
            <p>Choose the number of client visits you want to complete each day.</p>
            <div className="target-choices">
              {Array.from({ length: 10 }, (_, index) => index + 1).map((value) => (
                <button
                  type="button"
                  key={value}
                  className={target === value ? 'choice-selected' : ''}
                  onClick={() => setTarget(value)}
                >
                  {value}
                  <small>visits</small>
                </button>
              ))}
            </div>
            <button type="button" className="primary-button full-button" disabled={busy} onClick={() => saveTarget(target)}>
              {busy ? 'Saving…' : 'Save target'}
            </button>
          </section>
        </div>
      )}
      {noteOpen && (
        <div className="modal-backdrop" onClick={() => setNoteOpen(false)}>
          <section
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="note-title"
            onClick={(event) => event.stopPropagation()}
          >
            <button type="button" className="modal-close" aria-label="Close" onClick={() => setNoteOpen(false)}>
              {icon('close')}
            </button>
            <span className="modal-symbol">{icon('task_alt')}</span>
            <h2 id="note-title">Wrap up your visit</h2>
            <p>Select a note to keep your client history useful.</p>
            <div className="note-choices">
              {quickNotes.map((value) => (
                <button
                  type="button"
                  key={value}
                  className={note === value ? 'note-selected' : ''}
                  onClick={() => setNote(value)}
                >
                  {value}
                  {note === value && icon('check')}
                </button>
              ))}
            </div>
            {canAttach ? (
              <div className="visit-extra-fields">
                <label>
                  Detailed visit notes
                  <textarea
                    rows={2}
                    maxLength={1000}
                    value={detailedNotes}
                    onChange={(e) => setDetailedNotes(e.target.value)}
                    placeholder="Optional observations, next steps..."
                  />
                </label>
                <label>
                  Photo attachment (JPG, PNG, WEBP, BMP, AVIF — auto-compressed)
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/bmp,image/avif"
                    onChange={async (e) => {
                      const f = e.target.files?.[0]
                      if (!f) return
                      setError('')
                      try {
                        const { dataUrl } = await compressImageFileInBrowser(f, {
                          maxDimension: 960,
                          targetMaxBytes: 75_000,
                        })
                        setAttachmentName(f.name)
                        setAttachmentDataUrl(dataUrl)
                      } catch (err) {
                        setError(err instanceof Error ? err.message : 'Could not compress image.')
                      }
                    }}
                  />
                </label>
                {attachmentDataUrl && (
                  <div className="punchout-photo-preview">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={attachmentDataUrl} alt="Compressed visit preview" />
                    <div>
                      <strong>{attachmentName || 'Visit photo'}</strong>
                      <small>Compressed &amp; ready ({Math.round(((attachmentDataUrl.length - (attachmentDataUrl.indexOf(',') + 1)) * 3) / 4 / 1024)} KB)</small>
                    </div>
                    <button
                      type="button"
                      className="map-button"
                      style={{ flex: 'none' }}
                      onClick={() => {
                        setAttachmentDataUrl('')
                        setAttachmentName('')
                      }}
                    >
                      Remove
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <p className="upgrade-hint-inline">
                Detailed visit notes &amp; photo attachments are available on Plus and Pro plans. <Link href="/upgrade">Upgrade</Link>
              </p>
            )}
            <button type="button" className="punch-out full-button" disabled={busy} onClick={punchOut}>
              {icon('stop_circle')} {busy ? 'Saving…' : 'Punch out & save'}
            </button>
          </section>
        </div>
      )}
      {addOpen && (
        <CompanyFormModal
          editingCompany={editingCompany}
          busy={busy}
          onClose={() => {
            setAddOpen(false)
            setEditingCompany(null)
          }}
          onSubmit={saveCompany}
        />
      )}
      {selectedVisit && <VisitDetailsModal visit={selectedVisit} onClose={() => setSelectedVisit(null)} />}
    </AppShell>
  )
}

function ActiveVisitBar({
  active,
  serverNow,
  busy,
  onToggleBreak,
  onPunchOutClick,
}: {
  active: ActiveVisitInfo
  serverNow: string
  busy: boolean
  onToggleBreak: () => void
  onPunchOutClick: () => void
}) {
  const now = useLiveNow(true, serverNow)
  const { activeWorkSeconds, activeBreakSeconds } = computeActiveTimers(active, now)

  return (
    <div className="active-bar">
      <div className="active-company">
        <TrackzyLogo variant="symbol-dark" height={24} />
        <span className="live-dot" />
        <div>
          <strong>{active.companyName}</strong>
          <span>
            {active.isOnBreak ? 'On break' : 'Visit in progress'} · Started {time(active.punchIn).slice(0, 5)} IST
          </span>
        </div>
      </div>
      <div className="active-timers">
        <div className="active-timer-block">
          <small>WORK</small>
          <span className="active-timer numeric" data-testid="active-work-timer">
            {fmt(activeWorkSeconds)}
          </span>
        </div>
        <div className={`active-timer-block ${active.isOnBreak ? 'break-running' : ''}`}>
          <small>BREAK</small>
          <span className="active-timer numeric" data-testid="active-break-timer">
            {fmt(activeBreakSeconds)}
          </span>
        </div>
      </div>
      <div className="active-actions">
        <button type="button" className="break-button" disabled={busy} onClick={onToggleBreak}>
          {icon(active.isOnBreak ? 'play_arrow' : 'coffee')} {active.isOnBreak ? 'Resume' : 'Take break'}
        </button>
        <button type="button" className="punch-out" disabled={busy} onClick={onPunchOutClick}>
          {icon('stop_circle')} Punch out
        </button>
      </div>
    </div>
  )
}

function HoursSummaryCard({
  active,
  serverNow,
  completedWorkedSeconds,
  completedBreakSeconds,
  todayCompleted,
}: {
  active: ActiveVisitInfo | null
  serverNow: string
  completedWorkedSeconds: number
  completedBreakSeconds: number
  todayCompleted: number
}) {
  const now = useLiveNow(Boolean(active), serverNow)
  const { activeWorkSeconds, activeBreakSeconds } = computeActiveTimers(active, now)
  const workedSeconds = completedWorkedSeconds + activeWorkSeconds
  const breakSeconds = completedBreakSeconds + activeBreakSeconds

  return (
    <article className="hours-card">
      <div className="hours-title">
        <span className="metric-icon amber">{icon('schedule')}</span>
        <div>
          <div className="eyebrow">LIVE TRACKER</div>
          <h2>Hours logged today</h2>
        </div>
      </div>
      <strong className="hours-display numeric" data-testid="hours-worked-today">
        {fmt(workedSeconds)}
      </strong>
      <span className="hours-helper">Net field working time</span>
      <div className="hours-stats">
        <span className="complete-pill">{todayCompleted} completed visits</span>
        <span className="break-stat" data-testid="hours-break-today">
          {icon('coffee')} Break {fmt(breakSeconds)}
        </span>
      </div>
      {active && (
        <span className="hours-live">
          <i /> {active.isOnBreak ? 'BREAK LIVE' : 'TIMER LIVE'}
        </span>
      )}
    </article>
  )
}

function TodayVisitLogs({
  visits,
  pageRows,
  active,
  serverNow,
  completedWorkedSeconds,
  todayCompleted,
  page,
  perPage,
  pageCount,
  setPage,
  setPerPage,
  onSelectVisit,
}: {
  visits: Visit[]
  pageRows: Visit[]
  active: ActiveVisitInfo | null
  serverNow: string
  completedWorkedSeconds: number
  todayCompleted: number
  page: number
  perPage: number
  pageCount: number
  setPage: React.Dispatch<React.SetStateAction<number>>
  setPerPage: React.Dispatch<React.SetStateAction<number>>
  onSelectVisit: (visit: VisitDetailsModalData) => void
}) {
  const now = useLiveNow(Boolean(active), serverNow)
  const { activeWorkSeconds, activeBreakSeconds } = computeActiveTimers(active, now)
  const workedSeconds = completedWorkedSeconds + activeWorkSeconds

  return (
    <section className="logs-card dashboard-logs">
      <div className="logs-header">
        <div className="logs-title">
          {icon('calendar_month')}
          <div>
            <h2>Today&apos;s visit log</h2>
            <span>
              {todayCompleted} completed{active ? ' · 1 in progress' : ''}
            </span>
          </div>
        </div>
        <div className="logs-total">
          <span>TOTAL WORK TIME</span>
          <strong className="numeric">{fmt(workedSeconds)}</strong>
        </div>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>COMPANY</th>
              <th>PUNCH IN (IST)</th>
              <th>PUNCH OUT (IST)</th>
              <th>WORK TIME</th>
              <th>BREAK TIME</th>
              <th>STATUS</th>
              <th>WORK NOTE</th>
              <th>DETAILS / PHOTO</th>
            </tr>
          </thead>
          <tbody>
            {pageRows.map((visit) => (
              <tr key={visit.id}>
                <td>
                  <strong>{visit.companyName}</strong>
                </td>
                <td className="numeric">{time(visit.punchIn)}</td>
                <td className="numeric">{time(visit.punchOut)}</td>
                <td className="numeric duration-cell">
                  {fmt(active?.id === visit.id ? activeWorkSeconds : visit.durationSeconds)}
                </td>
                <td className="numeric">{fmt(active?.id === visit.id ? activeBreakSeconds : visit.breakSeconds)}</td>
                <td>
                  <span className={`status-chip ${visit.status === 'COMPLETED' ? 'status-complete' : 'status-live'}`}>
                    {visit.status === 'COMPLETED' ? 'Completed' : 'In progress'}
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
                      onClick={() => onSelectVisit(visit)}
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
              </tr>
            ))}
            {visits.length === 0 && (
              <tr>
                <td colSpan={8} className="empty-row">
                  Your completed visits will appear here. To begin, choose a company in <a href="#quick-punch">Quick punch in</a> and punch in if available.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {visits.length > 0 && (
        <DataPagination
          totalItems={visits.length}
          page={page}
          pageSize={perPage}
          onPageChange={setPage}
          onPageSizeChange={setPerPage}
          label="visits"
        />
      )}
    </section>
  )
}
