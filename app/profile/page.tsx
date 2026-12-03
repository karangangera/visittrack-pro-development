import { eq } from 'drizzle-orm'
import { redirect } from 'next/navigation'
import { auth } from '@/auth'
import AppShell from '@/components/app-shell'
import ProfileView from '@/components/profile-view'
import { db } from '@/lib/db'
import { users } from '@/lib/db/schema'
import { getDashboardData } from '@/lib/queries'

export const dynamic = 'force-dynamic'
export const revalidate = 0

export default async function ProfilePage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>
}) {
  const session = await auth()
  if (!session?.user?.id) redirect('/sign-in')

  const [dashboard, [fullUser], sp] = await Promise.all([
    getDashboardData(),
    db.select().from(users).where(eq(users.id, session.user.id)).limit(1),
    searchParams,
  ])

  if (!dashboard || !fullUser || !fullUser.isActive || fullUser.deletedAt !== null) {
    redirect('/sign-in?error=inactive')
  }

  return (
    <AppShell
      user={{
        id: dashboard.user.id,
        name: dashboard.user.name,
        email: dashboard.user.email,
        role: dashboard.user.role,
        isParent: dashboard.user.isParent,
        isTeamMember: dashboard.user.isTeamMember,
        allowedPages: dashboard.user.allowedPages,
        streakDays: dashboard.user.streakDays,
        subscriptionStatus: dashboard.subscription.status,
        daysRemaining: dashboard.subscription.daysRemaining,
        planCode: dashboard.subscription.planCode,
        planName: dashboard.subscription.planName,
        unreadNotifications: dashboard.unreadNotifications,
      }}
      title="Profile & Account"
      subtitle="Manage your personal information, password, and account status."
    >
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
        initialTab={sp.tab === 'password' ? 'password' : 'profile'}
      />
    </AppShell>
  )
}
