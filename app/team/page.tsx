import { and, desc, eq, gte, isNull } from 'drizzle-orm'
import { redirect } from 'next/navigation'
import AppShell from '@/components/app-shell'
import TeamView from '@/components/team-view'
import { db } from '@/lib/db'
import { companies, punchRecords, users, workspaceAuditLogs } from '@/lib/db/schema'
import { getDashboardData, getIstDate } from '@/lib/queries'
import { parseTeamPermissions, TeamRoleKey } from '@/lib/team-permissions'
import { canPerform, requirePageAccess } from '@/lib/tenant-auth'

export const dynamic = 'force-dynamic'

export default async function TeamPage() {
  const actor = await requirePageAccess('team')
  if (!actor.isParent && !canPerform(actor, 'team.view')) {
    redirect('/upgrade?forbidden=1')
  }

  const dashboard = await getDashboardData()
  if (!dashboard) redirect('/sign-in?error=inactive')

  const teamPolicy = dashboard.subscription.features?.team_members_limit
  const planHasTeam = Boolean(dashboard.subscription.canAddData && teamPolicy?.enabled)
  const canInvite = actor.isParent || canPerform(actor, 'team.invite')
  const canManagePermissions = actor.isParent || canPerform(actor, 'team.manage_permissions')
  const canRemove = actor.isParent || canPerform(actor, 'team.remove')

  const today = getIstDate()
  const monthStart = `${today.slice(0, 7)}-01`

  const [[ownerInfo], memberUsers, auditRows] = await Promise.all([
    db
      .select({ teamPermissionVersion: users.teamPermissionVersion, name: users.name, email: users.email })
      .from(users)
      .where(eq(users.id, actor.tenantId))
      .limit(1),
    db
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        teamRole: users.teamRole,
        teamPermissionsJson: users.teamPermissionsJson,
        lastLoginAt: users.lastLoginAt,
      })
      .from(users)
      .where(and(eq(users.teamOwnerId, actor.tenantId), isNull(users.deletedAt))),
    canManagePermissions
      ? db
          .select()
          .from(workspaceAuditLogs)
          .where(eq(workspaceAuditLogs.tenantId, actor.tenantId))
          .orderBy(desc(workspaceAuditLogs.createdAt))
          .limit(50)
      : Promise.resolve([]),
  ])

  const memberStats = await Promise.all(
    memberUsers.map(async (m) => {
      const rows = await db
        .select({
          dateIst: punchRecords.dateIst,
          status: punchRecords.status,
          durationSeconds: punchRecords.durationSeconds,
          companyName: companies.name,
        })
        .from(punchRecords)
        .innerJoin(companies, eq(companies.id, punchRecords.companyId))
        .where(and(eq(punchRecords.userId, m.id), gte(punchRecords.dateIst, monthStart)))
        .orderBy(desc(punchRecords.punchIn))

      const active = rows.find((r) => r.status === 'IN_PROGRESS')
      const resolvedRole: TeamRoleKey =
        m.teamRole === 'SENIOR_REP' || m.teamRole === 'SUPERVISOR' || m.teamRole === 'CUSTOM'
          ? m.teamRole
          : 'FIELD_REP'
      return {
        id: m.id,
        name: m.name,
        email: m.email,
        teamRole: resolvedRole,
        permissions: parseTeamPermissions(m.teamPermissionsJson, resolvedRole),
        lastLoginAt: m.lastLoginAt?.toISOString() ?? null,
        activeCompany: active?.companyName ?? null,
        todayVisits: rows.filter((r) => String(r.dateIst) === today).length,
        monthVisits: rows.length,
        monthWorkSeconds: rows.reduce((s, r) => s + r.durationSeconds, 0),
      }
    }),
  )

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
      title="Team & Permission Studio"
      subtitle="Invite representatives, configure role presets & granular page/action access, and monitor shared workspace activity."
      impersonating={dashboard.impersonating}
    >
      <TeamView
        hasAccess={planHasTeam || actor.isTeamMember}
        isParent={actor.isParent}
        canInvite={planHasTeam && canInvite}
        canManagePermissions={canManagePermissions}
        canRemove={canRemove}
        limit={teamPolicy?.limitValue ?? 0}
        teamPermissionVersion={ownerInfo?.teamPermissionVersion ?? 1}
        ownerName={ownerInfo?.name ?? dashboard.user.name}
        members={memberStats}
        audits={auditRows.map((a) => ({
          id: a.id,
          actorName: a.actorName,
          actorEmail: a.actorEmail,
          action: a.action,
          entityType: a.entityType,
          detailsJson: a.detailsJson,
          createdAt: a.createdAt.toISOString(),
        }))}
      />
    </AppShell>
  )
}
