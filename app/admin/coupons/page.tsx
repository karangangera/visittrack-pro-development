import AdminShell from '@/components/admin-shell'
import AdminCouponsView from '@/components/admin-coupons-view'
import { getAdminCouponsData } from '@/lib/admin-portal-queries'
import { requireAdminPage } from '@/lib/admin-rbac'

export const dynamic = 'force-dynamic'

export default async function AdminCouponsPage() {
  const actor = await requireAdminPage('coupons.manage')
  const coupons = await getAdminCouponsData()

  return (
    <AdminShell
      actor={{
        id: actor.id,
        name: actor.name,
        email: actor.email,
        role: actor.role,
        permissions: Array.from(actor.permissions),
      }}
      title="Coupons & Discounts"
      subtitle="Create and manage percent or flat discount codes with validity dates and usage limits."
    >
      <AdminCouponsView coupons={coupons} />
    </AdminShell>
  )
}
