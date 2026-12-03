import { redirect } from 'next/navigation'
import AppShell from '@/components/app-shell'
import CompaniesView from '@/components/companies-view'
import { getDashboardData } from '@/lib/queries'
import { canPerform, requirePageAccess } from '@/lib/tenant-auth'

export const dynamic = 'force-dynamic'
export const revalidate = 0

export default async function CompaniesPage() {
  const actor = await requirePageAccess('companies')
  const dashboard = await getDashboardData()
  if (!dashboard) redirect('/sign-in?error=inactive')

  const companyStats: Record<string, { count: number; lastVisit: string | null }> = {}
  for (const visit of dashboard.history) {
    const existing = companyStats[visit.companyId]
    if (!existing) {
      companyStats[visit.companyId] = { count: 1, lastVisit: visit.punchIn }
    } else {
      existing.count += 1
      if (!existing.lastVisit || visit.punchIn > existing.lastVisit) {
        existing.lastVisit = visit.punchIn
      }
    }
  }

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
      title="Companies"
      subtitle="Manage your active and archived client directory."
    >
      <CompaniesView
        initialCompanies={dashboard.companies}
        initialActive={dashboard.active}
        canAddData={dashboard.subscription.canAddData}
        companyStats={companyStats}
        canCreate={canPerform(actor, 'companies.create')}
        canUpdate={canPerform(actor, 'companies.update')}
        canDelete={canPerform(actor, 'companies.delete')}
        canPunch={canPerform(actor, 'visits.create')}
      />
    </AppShell>
  )
}
