import AdminShell from '@/components/admin-shell'
import AdminUsageView from '@/components/admin-usage-view'
import { getAdminUsageAndMonitor } from '@/lib/admin-portal-queries'
import { requireAdminPage } from '@/lib/admin-rbac'

export const dynamic = 'force-dynamic'

export default async function AdminUsagePage() {
  const actor = await requireAdminPage('usage.view')
  const data = await getAdminUsageAndMonitor()

  return (
    <AdminShell
      actor={{
        id: actor.id,
        name: actor.name,
        email: actor.email,
        role: actor.role,
        permissions: Array.from(actor.permissions),
      }}
      title="Usage, Limits & Convert-to-Excel Monitor"
      subtitle="Platform quota usage, near-limit upsell opportunities, and document conversion telemetry (zero file content stored)."
    >
      <AdminUsageView
        conversionByType={data.conversionByType.map((r) => ({
          fileType: r.fileType,
          total: Number(r.total),
          success: Number(r.success),
          failed: Number(r.failed),
          avgMs: Number(r.avgMs),
        }))}
        perUser={data.perUser}
      />
    </AdminShell>
  )
}
