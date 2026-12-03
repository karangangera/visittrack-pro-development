import AdminShell from '@/components/admin-shell'
import AdminUsersView from '@/components/admin-users-view'
import { getAdminUsersList } from '@/lib/admin-portal-queries'
import { hasPermission, requireAdminPage } from '@/lib/admin-rbac'

export const dynamic = 'force-dynamic'
export const revalidate = 0

export default async function AdminUsersPage() {
  const actor = await requireAdminPage('users.view')
  const data = await getAdminUsersList()

  return (
    <AdminShell
      actor={{
        id: actor.id,
        name: actor.name,
        email: actor.email,
        role: actor.role,
        permissions: Array.from(actor.permissions),
      }}
      title="Users & Deleted Accounts"
      subtitle="Search, filter by plan/status/deleted, inspect user companies & logins, manage trials and passwords."
    >
      <AdminUsersView
        users={data.users}
        plans={data.plans}
        canManageUsers={hasPermission(actor, 'users.manage')}
        canExtendSub={hasPermission(actor, 'subscriptions.extend')}
      />
    </AdminShell>
  )
}
