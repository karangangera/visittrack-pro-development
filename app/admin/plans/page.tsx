import AdminShell from '@/components/admin-shell'
import AdminPlansView from '@/components/admin-plans-view'
import { getAdminPlansAndFeatures } from '@/lib/admin-portal-queries'
import { requireAdminPage } from '@/lib/admin-rbac'

export const dynamic = 'force-dynamic'
export const revalidate = 0

export default async function AdminPlansPage() {
  const actor = await requireAdminPage('plans.manage')
  const data = await getAdminPlansAndFeatures()

  return (
    <AdminShell
      actor={{
        id: actor.id,
        name: actor.name,
        email: actor.email,
        role: actor.role,
        permissions: Array.from(actor.permissions),
      }}
      title="Plans, Features & Trial Settings"
      subtitle="Configure Trial, Plus, Pro, custom plans, feature limits, and global trial length with zero code changes."
    >
      <AdminPlansView
        plans={data.plans}
        features={data.features}
        cells={data.cells}
        defaultTrialDays={data.defaultTrialDays}
      />
    </AdminShell>
  )
}
