import Link from 'next/link'
import AdminShell from '@/components/admin-shell'
import { requireAdminActor } from '@/lib/admin-rbac'
import { redirect } from 'next/navigation'

export const dynamic = 'force-dynamic'

export default async function AdminForbiddenPage() {
  let actor
  try {
    actor = await requireAdminActor()
  } catch (err) {
    const msg = err instanceof Error ? err.message : ''
    if (msg === 'UNAUTHENTICATED') redirect('/sign-in')
    redirect('/')
  }

  return (
    <AdminShell
      actor={{
        id: actor.id,
        name: actor.name,
        email: actor.email,
        role: actor.role,
        permissions: Array.from(actor.permissions),
      }}
      title="Access Restricted"
      subtitle="You do not have permission to view this admin area."
    >
      <section className="locked-feature-card">
        <span className="locked-icon">
          <span aria-hidden="true" className="material-symbols-outlined">lock</span>
        </span>
        <h2>403 — Permission Required</h2>
        <p>
          Your Sub-Admin role does not grant access to this section. Contact the Super Admin if you need additional permissions.
        </p>
        <Link href="/admin" className="primary-button">
          Go to Permitted Area
        </Link>
      </section>
    </AdminShell>
  )
}
