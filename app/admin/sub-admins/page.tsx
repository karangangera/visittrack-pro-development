import AdminShell from '@/components/admin-shell'
import AdminSubAdminsView from '@/components/admin-subadmins-view'
import { getAdminSubAdminsData } from '@/lib/admin-portal-queries'
import { requireAdminPage } from '@/lib/admin-rbac'

export const dynamic = 'force-dynamic'

export default async function AdminSubAdminsPage() {
  const actor = await requireAdminPage('subadmins.manage')
  const subAdmins = await getAdminSubAdminsData()

  return (
    <AdminShell
      actor={{
        id: actor.id,
        name: actor.name,
        email: actor.email,
        role: actor.role,
        permissions: Array.from(actor.permissions),
      }}
      title="Sub-Admins & Permissions"
      subtitle="Create Sub-Admin accounts and control per-area access enforced on the server."
    >
      <AdminSubAdminsView subAdmins={subAdmins} />
    </AdminShell>
  )
}
