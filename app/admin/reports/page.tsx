import AdminShell from '@/components/admin-shell'
import AdminReportsView from '@/components/admin-reports-view'
import { getAdminReportsData } from '@/lib/admin-portal-queries'
import { requireAdminPage } from '@/lib/admin-rbac'
import { getIstDate } from '@/lib/queries'

export const dynamic = 'force-dynamic'

export default async function AdminReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string }>
}) {
  const actor = await requireAdminPage('reports.view')
  const sp = await searchParams
  const today = getIstDate()
  const monthStart = `${today.slice(0, 7)}-01`
  const from = sp.from && /^\d{4}-\d{2}-\d{2}$/.test(sp.from) ? sp.from : monthStart
  const to = sp.to && /^\d{4}-\d{2}-\d{2}$/.test(sp.to) ? sp.to : today

  const data = await getAdminReportsData(from <= to ? from : to, from <= to ? to : from)

  return (
    <AdminShell
      actor={{
        id: actor.id,
        name: actor.name,
        email: actor.email,
        role: actor.role,
        permissions: Array.from(actor.permissions),
      }}
      title="Platform Reports"
      subtitle="Signups, revenue, plan distribution, churn, trial-to-paid conversion, and Excel export."
    >
      <AdminReportsView data={data} />
    </AdminShell>
  )
}
