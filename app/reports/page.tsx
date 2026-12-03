import { redirect } from 'next/navigation'
import { auth } from '@/auth'
import AppShell from '@/components/app-shell'
import ReportsView from '@/components/reports-view'
import { getDashboardData, getIstDate } from '@/lib/queries'
import { queryUserReports } from '@/lib/reports-queries'

export const dynamic = 'force-dynamic'
export const revalidate = 0

export default async function ReportsPage() {
  const session = await auth()
  if (!session?.user?.id) redirect('/sign-in')

  const dashboard = await getDashboardData()
  if (!dashboard) redirect('/sign-in?error=inactive')

  const historyLimitDays = dashboard.subscription.features?.report_history_days?.limitValue ?? null
  const canExportExcel = Boolean(dashboard.subscription.canAddData && dashboard.subscription.features?.excel_export?.enabled)

  const today = getIstDate()
  const initialReport = await queryUserReports({
    userId: dashboard.user.id,
    from: today,
    to: today,
    sortBy: 'punchIn',
    sortDir: 'desc',
    page: 1,
    pageSize: 10,
    limitDays: historyLimitDays,
  })

  return (
    <AppShell
      user={{
        id: dashboard.user.id,
        name: dashboard.user.name,
        email: dashboard.user.email,
        role: dashboard.user.role,
        streakDays: dashboard.user.streakDays,
        subscriptionStatus: dashboard.subscription.status,
        daysRemaining: dashboard.subscription.daysRemaining,
        planCode: dashboard.subscription.planCode,
        planName: dashboard.subscription.planName,
        unreadNotifications: dashboard.unreadNotifications,
      }}
      title="Reports"
      subtitle="Filter field visits by preset or custom date range, sort, paginate, and export to Excel (.xlsx)."
    >
      <ReportsView
        initialReport={initialReport}
        canExportExcel={canExportExcel}
        historyLimitDays={historyLimitDays}
      />
    </AppShell>
  )
}
