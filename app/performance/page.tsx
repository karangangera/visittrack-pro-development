import Link from 'next/link'
import { and, desc, eq, gte } from 'drizzle-orm'
import { redirect } from 'next/navigation'
import AppShell from '@/components/app-shell'
import { db } from '@/lib/db'
import { punchRecords } from '@/lib/db/schema'
import { getDashboardData, getIstDate } from '@/lib/queries'
import { requirePageAccess } from '@/lib/tenant-auth'

export const dynamic = 'force-dynamic'

const fmt = (seconds: number) =>
  `${String(Math.floor(Math.max(0, seconds) / 3600)).padStart(2, '0')}:${String(Math.floor((Math.max(0, seconds) % 3600) / 60)).padStart(2, '0')}:${String(Math.max(0, seconds) % 60).padStart(2, '0')}`

export default async function PerformancePage() {
  await requirePageAccess('performance')

  const dashboard = await getDashboardData()
  if (!dashboard) redirect('/sign-in?error=inactive')

  const advPolicy = dashboard.subscription.features?.advanced_reports
  const hasAccess = Boolean(dashboard.subscription.canAddData && advPolicy?.enabled)
  const isFull = advPolicy?.tierValue === 'FULL'

  const today = getIstDate()
  const monthStart = `${today.slice(0, 7)}-01`
  const monthRows = hasAccess
    ? await db
        .select()
        .from(punchRecords)
        .where(and(eq(punchRecords.userId, dashboard.user.id), gte(punchRecords.dateIst, monthStart)))
        .orderBy(desc(punchRecords.punchIn))
    : []

  const completed = monthRows.filter((r) => r.status === 'COMPLETED')
  const avgWork = completed.length ? Math.round(completed.reduce((s, r) => s + r.durationSeconds, 0) / completed.length) : 0
  const avgBreak = completed.length ? Math.round(completed.reduce((s, r) => s + r.breakSeconds, 0) / completed.length) : 0
  const activeDays = new Set(monthRows.map((r) => String(r.dateIst))).size

  // Group last 10 days visits for simple bar chart
  const byDay = new Map<string, { visits: number; workMin: number; breakMin: number }>()
  for (const r of monthRows) {
    const key = String(r.dateIst)
    const cur = byDay.get(key) ?? { visits: 0, workMin: 0, breakMin: 0 }
    cur.visits += 1
    cur.workMin += Math.round(r.durationSeconds / 60)
    cur.breakMin += Math.round(r.breakSeconds / 60)
    byDay.set(key, cur)
  }
  const chartDays = Array.from(byDay.entries()).sort((a, b) => a[0].localeCompare(b[0])).slice(-10)
  const maxVisits = Math.max(1, ...chartDays.map((d) => d[1].visits))

  return (
    <AppShell
      user={{
        id: dashboard.user.id,
        name: dashboard.user.name,
        email: dashboard.user.email,
        role: dashboard.user.role,
        isParent: dashboard.user.isParent,
        isTeamMember: dashboard.user.isTeamMember,
        allowedPages: dashboard.user.allowedPages,
        streakDays: dashboard.user.streakDays,
        subscriptionStatus: dashboard.subscription.status,
        daysRemaining: dashboard.subscription.daysRemaining,
        planCode: dashboard.subscription.planCode,
        planName: dashboard.subscription.planName,
        unreadNotifications: dashboard.unreadNotifications,
      }}
      title="My Performance"
      subtitle="Personal streak, monthly punches, average working & break times, and trends."
      impersonating={dashboard.impersonating}
    >
      {!hasAccess ? (
        <section className="locked-feature-card">
          <span className="locked-icon">
            <span aria-hidden="true" className="material-symbols-outlined">lock</span>
          </span>
          <h2>Performance Analytics is a Plus &amp; Pro Feature</h2>
          <p>Unlock personal punch trends, average work &amp; break times, and attendance insights.</p>
          <Link href="/upgrade" className="primary-button">Upgrade Plan</Link>
        </section>
      ) : (
        <div className="convert-stack">
          <div className="admin-kpi-grid">
            <article className="admin-kpi-card"><span className="metric-label">DAY STREAK</span><strong className="numeric">{dashboard.user.streakDays} days</strong><small>Breaks at 4 missed days</small></article>
            <article className="admin-kpi-card"><span className="metric-label">PUNCHES THIS MONTH</span><strong className="numeric">{monthRows.length}</strong><small>{activeDays} active day(s)</small></article>
            <article className="admin-kpi-card"><span className="metric-label">AVG WORK TIME / VISIT</span><strong className="numeric">{fmt(avgWork)}</strong><small>Completed visits</small></article>
            <article className="admin-kpi-card"><span className="metric-label">AVG BREAK / VISIT</span><strong className="numeric">{isFull ? fmt(avgBreak) : 'Pro Only'}</strong><small>{isFull ? 'Full break analysis' : 'Upgrade to Pro'}</small></article>
          </div>

          <section className="section-card">
            <div className="section-card-head">
              <div>
                <h2>Daily Visits Chart (This Month)</h2>
                <p>Visual breakdown across your recent active days</p>
              </div>
              {!isFull && <Link href="/upgrade" className="map-button" style={{ flex: 'none' }}>Unlock Full Break Analysis (Pro)</Link>}
            </div>
            {chartDays.length === 0 ? (
              <p className="empty-row">Punch in to see your monthly performance chart.</p>
            ) : (
              <div className="perf-chart">
                {chartDays.map(([day, stats]) => (
                  <div key={day} className="perf-bar-col">
                    <span className="perf-bar-val numeric">{stats.visits}</span>
                    <div className="perf-bar-track">
                      <div className="perf-bar-fill" style={{ height: `${Math.round((stats.visits / maxVisits) * 100)}%` }} />
                    </div>
                    <small className="numeric">{day.slice(5)}</small>
                    {isFull && <small style={{ fontSize: '9px', color: '#7E8B86' }}>{stats.workMin}m / {stats.breakMin}m brk</small>}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </AppShell>
  )
}
