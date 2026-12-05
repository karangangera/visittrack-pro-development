import { redirect } from 'next/navigation'
import AppShell from '@/components/app-shell'
import ConvertView from '@/components/convert-view'
import { getMonthlyUsage, getSettingNumber } from '@/lib/plans'
import { getDashboardData } from '@/lib/queries'
import { canPerform, requirePageAccess } from '@/lib/tenant-auth'

export const dynamic = 'force-dynamic'
export const revalidate = 0

export default async function ConvertPage() {
  const actor = await requirePageAccess('convert')

  const [dashboard, usage, maxUploadMb] = await Promise.all([
    getDashboardData(),
    getMonthlyUsage(actor.userId),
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
      title="Convert to Excel & TallyPrime"
      subtitle="AI accounting document understanding, validation & official TallyPrime Excel generation, plus raw table extraction."
    >
      <ConvertView
        hasAccess={hasAccess}
        isExpired={Boolean(dashboard.subscription.isExpired)}
        initialUsed={usage.conversionsThisMonth}
        limit={policy?.limitValue ?? null}
        maxUploadMb={maxUploadMb}
        companyName={actor.companyName || dashboard.user.name || ''}
        canUse={canPerform(actor, 'convert.use')}
        canDownload={canPerform(actor, 'convert.download')}
      />
    </AppShell>
  )
}
