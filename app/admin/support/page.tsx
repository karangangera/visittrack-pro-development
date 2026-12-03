import AdminShell from '@/components/admin-shell'
import AdminSupportView from '@/components/admin-support-view'
import { getAdminSupportData } from '@/lib/admin-portal-queries'
import { requireAdminPage } from '@/lib/admin-rbac'

export const dynamic = 'force-dynamic'

export default async function AdminSupportPage() {
  const actor = await requireAdminPage('support.manage')
  const tickets = await getAdminSupportData()

  return (
    <AdminShell
      actor={{
        id: actor.id,
        name: actor.name,
        email: actor.email,
        role: actor.role,
        permissions: Array.from(actor.permissions),
      }}
      title="Support Inbox"
      subtitle="Respond to user tickets and feedback and manage ticket status."
    >
      <AdminSupportView tickets={tickets} />
    </AdminShell>
  )
}
