import { eq } from 'drizzle-orm'
import { redirect } from 'next/navigation'
import { auth } from '@/auth'
import { getImpersonatedUserId } from '@/lib/admin-rbac'
import { db } from '@/lib/db'
import { users, workspaceAuditLogs } from '@/lib/db/schema'
import {
  getAllActionKeys,
  getAllPageKeys,
  parseTeamPermissions,
  StoredTeamPermissions,
  TeamActionKey,
  TeamPageKey,
  TeamRoleKey,
} from '@/lib/team-permissions'

export type WorkspaceActor = {
  userId: string
  tenantId: string
  name: string
  email: string
  role: 'FIELD_REP' | 'SUB_ADMIN' | 'SUPER_ADMIN'
  isParent: boolean
  isTeamMember: boolean
  impersonating: boolean
  teamRole: TeamRoleKey | 'PARENT'
  pages: Set<TeamPageKey>
  actions: Set<TeamActionKey>
  permissions: StoredTeamPermissions
  dailyTarget: number
  streakDays: number
  companyName: string | null
  createdAt: Date
}

export async function getWorkspaceActor(): Promise<WorkspaceActor | null> {
  const session = await auth()
  if (!session?.user?.id) return null

  const isAdminActor = session.user.role === 'SUPER_ADMIN' || session.user.role === 'SUB_ADMIN'
  const impersonatedId = isAdminActor ? await getImpersonatedUserId() : null
  const targetUserId = impersonatedId ?? session.user.id

  const [user] = await db.select().from(users).where(eq(users.id, targetUserId)).limit(1)
  if (!user || !user.isActive || user.deletedAt !== null) return null

  // Resolve tenant boundary from authoritative DB record ONLY
  let tenantId = user.id
  let isTeamMember = false

  if (user.teamOwnerId) {
    const [parent] = await db
      .select({
        id: users.id,
        isActive: users.isActive,
        deletedAt: users.deletedAt,
        teamPermissionVersion: users.teamPermissionVersion,
      })
      .from(users)
      .where(eq(users.id, user.teamOwnerId))
      .limit(1)
    if (!parent || !parent.isActive || parent.deletedAt !== null) {
      return null
    }
    tenantId = parent.id
    isTeamMember = true
  }

  const isParent = !isTeamMember
  if (isParent) {
    const allPages = getAllPageKeys()
    const allActions = getAllActionKeys()
    return {
      userId: user.id,
      tenantId,
      name: user.name,
      email: user.email,
      role: user.role,
      isParent: true,
      isTeamMember: false,
      impersonating: Boolean(impersonatedId),
      teamRole: 'PARENT',
      pages: new Set(allPages),
      actions: new Set(allActions),
      permissions: { baseRole: 'SUPERVISOR', pages: allPages, actions: allActions },
      dailyTarget: user.dailyTarget,
      streakDays: user.streakDays,
      companyName: user.companyName,
      createdAt: user.createdAt,
    }
  }

  const parsed = parseTeamPermissions(user.teamPermissionsJson, user.teamRole)
  const resolvedRole: TeamRoleKey =
    user.teamRole === 'CUSTOM' || user.teamRole === 'SENIOR_REP' || user.teamRole === 'SUPERVISOR'
      ? user.teamRole
      : 'FIELD_REP'

  return {
    userId: user.id,
    tenantId,
    name: user.name,
    email: user.email,
    role: user.role,
    isParent: false,
    isTeamMember: true,
    impersonating: Boolean(impersonatedId),
    teamRole: resolvedRole,
    pages: new Set(parsed.pages),
    actions: new Set(parsed.actions),
    permissions: parsed,
    dailyTarget: user.dailyTarget,
    streakDays: user.streakDays,
    companyName: user.companyName,
    createdAt: user.createdAt,
  }
}

export async function requireWorkspaceActor(): Promise<WorkspaceActor> {
  const actor = await getWorkspaceActor()
  if (!actor) {
    throw new Error('Unauthorized: please sign in again.')
  }
  return actor
}

export async function requirePageAccess(pageKey: TeamPageKey): Promise<WorkspaceActor> {
  const actor = await getWorkspaceActor()
  if (!actor) redirect('/sign-in?reason=session_expired')
  if (actor.isParent || actor.pages.has(pageKey)) {
    return actor
  }
  // Redirect unauthorized team member cleanly to their first permitted page (or /upgrade)
  const fallbackOrder: TeamPageKey[] = ['upgrade', 'billing', 'usage', 'team', 'dashboard', 'companies', 'reports']
  const nextPage = fallbackOrder.find((k) => actor.pages.has(k))
  if (nextPage === 'dashboard') redirect('/?forbidden=1')
  if (nextPage) redirect(`/${nextPage === 'follow_ups' ? 'follow-ups' : nextPage}?forbidden=1`)
  redirect('/profile?forbidden=1')
}

export function canPerform(actor: Pick<WorkspaceActor, 'isParent' | 'actions'>, action: TeamActionKey): boolean {
  return actor.isParent || actor.actions.has(action)
}

export function assertCanPerform(actor: Pick<WorkspaceActor, 'isParent' | 'actions'>, action: TeamActionKey, customMsg?: string) {
  if (!canPerform(actor, action)) {
    throw new Error(customMsg || `Permission denied: your team role does not allow "${action}".`)
  }
}

export async function logWorkspaceAudit(input: {
  tenantId: string
  actorId: string
  actorName: string
  actorEmail: string
  action: string
  entityType: string
  entityId?: string | null
  details?: Record<string, unknown>
}) {
  try {
    await db.insert(workspaceAuditLogs).values({
      tenantId: input.tenantId,
      actorId: input.actorId,
      actorName: input.actorName,
      actorEmail: input.actorEmail,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId ?? null,
      detailsJson: input.details ? JSON.stringify(input.details) : null,
    })
  } catch {
    // non-fatal audit persistence guard
  }
}
