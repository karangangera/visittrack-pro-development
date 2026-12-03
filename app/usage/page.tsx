import Link from 'next/link'
import { redirect } from 'next/navigation'
import AppShell from '@/components/app-shell'
import { getMonthlyUsage } from '@/lib/plans'
import { getDashboardData } from '@/lib/queries'
import { canPerform, requirePageAccess } from '@/lib/tenant-auth'

export const dynamic = 'force-dynamic'
export const revalidate = 0

export default async function UsagePage() {
  const actor = await requirePageAccess('usage')

  const [dashboard, usage] = await Promise.all([
    getDashboardData(),
    getMonthlyUsage(actor.userId),
  ])
  if (!dashboard) redirect('/sign-in?error=inactive')

  const feats = dashboard.subscription.features || {}
  const canBackup = Boolean(
    dashboard.subscription.canAddData && feats.data_backup_export?.enabled && canPerform(actor, 'companies.export'),
  )

  const meters = [
    { label: 'Companies', used: usage.companiesUsed, limit: feats.companies_limit?.limitValue ?? null, enabled: feats.companies_limit?.enabled ?? true },
    { label: 'Visits this month', used: usage.visitsThisMonth, limit: feats.visits_per_month?.limitValue ?? null, enabled: feats.visits_per_month?.enabled ?? true },
    { label: 'Convert to Excel (this month)', used: usage.conversionsThisMonth, limit: feats.doc_to_excel_per_month?.limitValue ?? 0, enabled: feats.doc_to_excel_per_month?.enabled ?? false },
    { label: 'Team members', used: usage.teamMembersUsed, limit: feats.team_members_limit?.limitValue ?? 0, enabled: feats.team_members_limit?.enabled ?? false },
  ]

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
      title="Usage & Quotas"
      subtitle="Track your live resource usage against your active plan limits."
      impersonating={dashboard.impersonating}
    >
      <div className="convert-stack">
        <section className="section-card">
          <div className="section-card-head">
            <div>
              <h2>Current Plan: {dashboard.subscription.planName || dashboard.subscription.planCode}</h2>
              <p>{dashboard.subscription.daysRemaining} days remaining · {dashboard.subscription.status}</p>
            </div>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <Link href="/upgrade" className="primary-button">Upgrade Plan</Link>
              {canBackup ? (
                <a download href="/api/backup/export" className="map-button">Full Backup (.xlsx)</a>
              ) : (
                <Link href="/upgrade" className="map-button">Full Backup (Pro)</Link>
              )}
            </div>
          </div>
          <div className="usage-meters-grid">
            {meters.map((m) => {
              const pct = !m.enabled ? 100 : m.limit ? Math.min(100, Math.round((m.used / m.limit) * 100)) : 20
              return (
                <div key={m.label} className="usage-meter-card">
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '12px', fontWeight: 700 }}>
                    <span>{m.label}</span>
                    <span className="numeric">
                      {!m.enabled ? 'Locked' : m.limit === null ? `${m.used} / Unlimited` : `${m.used} / ${m.limit}`}
                    </span>
                  </div>
                  <div className="quota-track" style={{ width: '100%', marginTop: '8px' }}>
                    <span style={{ width: `${pct}%`, background: !m.enabled || (m.limit !== null && m.used >= m.limit) ? '#DC2626' : '#0B4F4A' }} />
                  </div>
                </div>
              )
            })}
          </div>
        </section>
      </div>
    </AppShell>
  )
}
