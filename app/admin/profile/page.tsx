import { eq } from 'drizzle-orm'
import { redirect } from 'next/navigation'
import AdminShell from '@/components/admin-shell'
import ProfileView from '@/components/profile-view'
import { requireAdminActor } from '@/lib/admin-rbac'
import { db } from '@/lib/db'
import { users } from '@/lib/db/schema'

export const dynamic = 'force-dynamic'

export default async function AdminProfilePage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; forcePasswordChange?: string }>
}) {
  let actor
  try {
    actor = await requireAdminActor()
  } catch (err) {
    const msg = err instanceof Error ? err.message : ''
    if (msg === 'UNAUTHENTICATED') redirect('/sign-in')
    redirect('/')
  }

  const [[fullUser], sp] = await Promise.all([
    db.select().from(users).where(eq(users.id, actor.id)).limit(1),
    searchParams,
  ])
  if (!fullUser) redirect('/sign-in')

  const forceChange = fullUser.mustChangePassword || sp.forcePasswordChange === '1'

  return (
    <AdminShell
      actor={{
        id: actor.id,
        name: actor.name,
        email: actor.email,
        role: actor.role,
        permissions: Array.from(actor.permissions),
      }}
      title="Admin Profile & Security"
      subtitle="Update your admin profile details or change your password."
    >
      {forceChange && (
        <div className="subscription-notice" role="alert">
          <span aria-hidden="true" className="material-symbols-outlined">key</span>
          <span>
            <strong>Action required on first login:</strong> Please change your initial password below before accessing other admin areas.
          </span>
        </div>
      )}
      <ProfileView
        initialUser={{
          id: fullUser.id,
          email: fullUser.email,
          name: fullUser.name,
          phone: fullUser.phone,
          alternatePhone: fullUser.alternatePhone,
          avatarDataUrl: fullUser.avatarDataUrl,
          dateOfBirth: fullUser.dateOfBirth ? String(fullUser.dateOfBirth) : null,
          gender: fullUser.gender,
          addressLine1: fullUser.addressLine1,
          addressLine2: fullUser.addressLine2,
          country: fullUser.country,
          state: fullUser.state,
          city: fullUser.city,
          pincode: fullUser.pincode,
          companyName: fullUser.companyName,
          designation: fullUser.designation,
          bio: fullUser.bio,
          role: fullUser.role,
          createdAt: fullUser.createdAt.toISOString(),
        }}
        initialTab={forceChange || sp.tab === 'password' ? 'password' : 'profile'}
      />
    </AdminShell>
  )
}
