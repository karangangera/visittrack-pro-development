import { redirect } from 'next/navigation'
import { auth } from '@/auth'
import AppShell from '@/components/app-shell'
import ConvertView from '@/components/convert-view'
import { getMonthlyUsage, getSettingNumber } from '@/lib/plans'
import { getDashboardData } from '@/lib/queries'

export const dynamic = 'force-dynamic'
export const revalidate = 0

export default async function ConvertPage() {
  const session = await auth()
  if (!session?.user?.id) redirect('/sign-in')

  const [dashboard, usage, maxUploadMb] = await Promise.all([
    getDashboardData(),
    getMonthlyUsage(session.user.id),
    getSettingNumber('max_upload_mb', 10),
  ])
  if (!dashboard) redirect('/sign-in?error=inactive')

  const policy = dashboard.subscription.features?.doc_to_excel_per_month
  const hasAccess = Boolean(policy?.enabled)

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
      title="Convert to Excel"
      subtitle="Upload images, PDFs, Word docs, CSV, or spreadsheets and download clean .xlsx files directly."
    >
      <ConvertView
        hasAccess={hasAccess}
        isExpired={Boolean(dashboard.subscription.isExpired)}
        initialUsed={usage.conversionsThisMonth}
        limit={policy?.limitValue ?? null}
        maxUploadMb={maxUploadMb}
      />
    </AppShell>
  )
}
