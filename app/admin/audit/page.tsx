import AdminAuditView from '@/components/admin-audit-view'
import AdminShell from '@/components/admin-shell'
import { getAdminAuditAndHealthData } from '@/lib/admin-portal-queries'
import { requireAdminPage } from '@/lib/admin-rbac'

export const dynamic = 'force-dynamic'

export default async function AdminAuditPage() {
  const actor = await requireAdminPage('audit.view')
  const data = await getAdminAuditAndHealthData()

  return (
    <AdminShell
      actor={{
        id: actor.id,
        name: actor.name,
        email: actor.email,
        role: actor.role,
        permissions: Array.from(actor.permissions),
      }}
      title="Audit Log & System Health"
      subtitle="Complete Super Admin & Sub-Admin action trail plus error, email, and payment diagnostics."
    >
      <AdminAuditView
        audits={data.audits}
        errors={data.errors}
        failedEmails={data.failedEmails}
        failedPayments={data.failedPayments.map((p) => ({
          id: p.id,
          email: p.email,
          amountInr: p.finalAmountInr,
          reason: p.failureReason,
        }))}
      />
    </AdminShell>
  )
}
