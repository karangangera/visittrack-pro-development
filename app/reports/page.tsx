import { redirect } from 'next/navigation'
import AppShell from '@/components/app-shell'
import ReportsView from '@/components/reports-view'
import { getDashboardData, getIstDate } from '@/lib/queries'
import { getTeamReportMembers, LIMITED_EXCEL_EXPORT_ROWS, queryUserReports } from '@/lib/reports-queries'
import { canPerform, requirePageAccess } from '@/lib/tenant-auth'

export const dynamic = 'force-dynamic'
export const revalidate = 0

export default async function ReportsPage() {
  const actor = await requirePageAccess('reports')
  if (!actor.isParent && !canPerform(actor, 'reports.view_own') && !canPerform(actor, 'reports.view_team')) {
    redirect('/upgrade?forbidden=1')
  }

  const dashboard = await getDashboardData()
  if (!dashboard) redirect('/sign-in?error=inactive')

  const historyLimitDays = dashboard.subscription.features?.report_history_days?.limitValue ?? null
  const canExportExcel = Boolean(
    dashboard.subscription.canAddData &&
      dashboard.subscription.features?.excel_export?.enabled &&
      canPerform(actor, 'reports.export'),
  )
  const excelRowLimit =
    dashboard.subscription.features?.excel_export?.tierValue === 'LIMITED' ? LIMITED_EXCEL_EXPORT_ROWS : null
  const canViewTeam = actor.isParent || canPerform(actor, 'reports.view_team')
  const canApproveVisits = canPerform(actor, 'visits.approve')
  const canDeleteVisits = canPerform(actor, 'visits.delete')

  const today = getIstDate()
  const [initialReport, teamMembers] = await Promise.all([
    queryUserReports({
      userId: actor.userId,
      tenantId: actor.tenantId,
      allowedTeamView: canViewTeam,
      memberFilter: canViewTeam ? 'ALL' : 'SELF',
      from: today,
      to: today,
      sortBy: 'punchIn',
      sortDir: 'desc',
      page: 1,
      pageSize: 5,
      limitDays: historyLimitDays,
    }),
    canViewTeam ? getTeamReportMembers(actor.tenantId) : Promise.resolve([]),
  ])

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
      title="Reports"
      subtitle={
        canViewTeam
          ? 'Filter visits across your team or by representative, sort, approve, and export to Excel (.xlsx).'
          : 'Filter field visits by preset or custom date range, sort, paginate, and export to Excel (.xlsx).'
      }
      impersonating={dashboard.impersonating}
    >
      <ReportsView
        initialReport={initialReport}
        canExportExcel={canExportExcel}
        excelRowLimit={excelRowLimit}
        historyLimitDays={historyLimitDays}
        canViewTeam={canViewTeam}
        canApproveVisits={canApproveVisits}
        canDeleteVisits={canDeleteVisits}
        teamMembers={teamMembers}
      />
    </AppShell>
  )
}
