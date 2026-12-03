import AdminShell from '@/components/admin-shell'
import AdminPaymentsView from '@/components/admin-payments-view'
import { getAdminPaymentsData } from '@/lib/admin-portal-queries'
import { requireAdminPage } from '@/lib/admin-rbac'

export const dynamic = 'force-dynamic'

export default async function AdminPaymentsPage() {
  const actor = await requireAdminPage('payments.view')
  const payments = await getAdminPaymentsData()

  return (
    <AdminShell
      actor={{
        id: actor.id,
        name: actor.name,
        email: actor.email,
        role: actor.role,
        permissions: Array.from(actor.permissions),
      }}
      title="Payments & Invoices"
      subtitle="Review all transactions, download PDF invoices, refund paid orders, or remind failed payments."
    >
      <AdminPaymentsView payments={payments} />
    </AdminShell>
  )
}
