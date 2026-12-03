import AdminShell from '@/components/admin-shell'
import AdminCommsView from '@/components/admin-comms-view'
import { getAdminCommunicationsData } from '@/lib/admin-portal-queries'
import { requireAdminPage } from '@/lib/admin-rbac'

export const dynamic = 'force-dynamic'

export default async function AdminCommsPage() {
  const actor = await requireAdminPage('announcements.manage')
  const data = await getAdminCommunicationsData()

  return (
    <AdminShell
      actor={{
        id: actor.id,
        name: actor.name,
        email: actor.email,
        role: actor.role,
        permissions: Array.from(actor.permissions),
      }}
      title="Announcements & Email Templates"
      subtitle="Broadcast notifications by plan and customize transactional email templates."
    >
      <AdminCommsView announcements={data.announcements} templates={data.templates} />
    </AdminShell>
  )
}
