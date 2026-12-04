import AdminShell from '@/components/admin-shell'
import AdminInboxView from '@/components/admin-inbox-view'
import { requireAdminPage } from '@/lib/admin-rbac'
import { getRecentInbox } from '@/lib/inbox'

export const dynamic = 'force-dynamic'

export default async function AdminInboxPage() {
  const actor = await requireAdminPage('support.manage')
  const inbox = await getRecentInbox()

  return (
    <AdminShell
      actor={{
        id: actor.id,
        name: actor.name,
        email: actor.email,
        role: actor.role,
        permissions: Array.from(actor.permissions),
      }}
      title="Mail Inbox"
      subtitle="Recent messages received at the company mailbox."
    >
      <AdminInboxView inbox={inbox} />
    </AdminShell>
  )
}
