import { and, count, eq, isNull } from 'drizzle-orm'
import { redirect } from 'next/navigation'
import { auth, googleSignInEnabled } from '@/auth'
import AppShell from '@/components/app-shell'
import ProfileView from '@/components/profile-view'
import { RECENT_AUTH_WINDOW_MS } from '@/lib/account-deletion'
import { db } from '@/lib/db'
import { companies, punchRecords, users } from '@/lib/db/schema'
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

  const isParent = dashboard.user.isParent
  const [teamCountRow, companyCountRow, visitCountRow] = isParent
    ? await Promise.all([
        db
          .select({ total: count() })
          .from(users)
          .where(and(eq(users.teamOwnerId, fullUser.id), isNull(users.deletedAt))),
        db
          .select({ total: count() })
          .from(companies)
          .where(and(eq(companies.tenantId, fullUser.id), isNull(companies.deletedAt))),
        db
          .select({ total: count() })
          .from(punchRecords)
          .where(eq(punchRecords.tenantId, fullUser.id)),
      ])
    : [[{ total: 0 }], [{ total: 0 }], [{ total: 0 }]]

  const recentAuthValid =
    typeof session.authTime === 'number' && Date.now() - session.authTime <= RECENT_AUTH_WINDOW_MS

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
          isParent,
          isGoogleAccount: Boolean(fullUser.googleSub),
          googleEnabled: googleSignInEnabled(),
          recentAuthValid,
          workspaceStats: {
            teamMembers: teamCountRow[0]?.total ?? 0,
            companies: companyCountRow[0]?.total ?? 0,
            visits: visitCountRow[0]?.total ?? 0,
          },
        }}
        initialTab={sp.tab === 'password' ? 'password' : 'profile'}
      />
    </AppShell>
  )
}
