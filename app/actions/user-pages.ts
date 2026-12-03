'use server'

import { randomBytes } from 'node:crypto'
import { hash } from 'bcryptjs'
import { and, count, eq, isNull, sql } from 'drizzle-orm'
import { revalidatePath } from 'next/cache'
import { db } from '@/lib/db'
import {
  companies,
  followUps,
  notifications,
  plans,
  subscriptions,
  supportTickets,
  teamInvites,
  users,
} from '@/lib/db/schema'
import { sendEmail } from '@/lib/email'
import { assertFeatureAllowed, getMonthlyUsage, getUserEntitlements } from '@/lib/plans'
import {
  buildInitialNewMemberPermissions,
  parseTeamPermissions,
  StoredTeamPermissions,
  TeamRoleKey,
} from '@/lib/team-permissions'
import { assertCanPerform, canPerform, logWorkspaceAudit, requireWorkspaceActor } from '@/lib/tenant-auth'

const clean = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
const validUuid = (v: unknown) =>
  typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v)

export async function createFollowUp(input: { companyId: string; title: string; dueAt: string; notes?: string }) {
  const actor = await requireWorkspaceActor()
  assertCanPerform(actor, 'followups.create', 'You do not have permission to schedule follow-ups.')
  await assertFeatureAllowed(actor.tenantId, 'follow_up_reminders')

  const title = clean(input.title, 160)
  const notes = clean(input.notes, 500)
  if (title.length < 2) throw new Error('Follow-up title is required.')
  const due = new Date(input.dueAt)
  if (Number.isNaN(due.getTime())) throw new Error('Choose a valid due date & time.')

  const [company] = await db
    .select({ id: companies.id, name: companies.name })
    .from(companies)
    .where(and(eq(companies.id, input.companyId), eq(companies.tenantId, actor.tenantId), isNull(companies.deletedAt)))
    .limit(1)
  if (!company) throw new Error('Company not found in your workspace.')

  await db.transaction(async (tx) => {
    await tx.insert(followUps).values({
      userId: actor.userId,
      tenantId: actor.tenantId,
      companyId: company.id,
      title,
      notes: notes || null,
      dueAt: due,
      status: 'PENDING',
    })
    await tx.insert(notifications).values({
      userId: actor.userId,
      title: `Follow-up scheduled: ${company.name}`,
      body: `${title} — due ${due.toISOString().slice(0, 10)}`,
      category: 'REMINDER',
      linkUrl: '/follow-ups',
    })
  })

  revalidatePath('/follow-ups')
  revalidatePath('/notifications')
  return { ok: true }
}

export async function toggleFollowUpStatus(followUpId: string, nextStatus: 'COMPLETED' | 'PENDING') {
  const actor = await requireWorkspaceActor()
  assertCanPerform(actor, 'followups.update', 'You do not have permission to update follow-ups.')
  await assertFeatureAllowed(actor.tenantId, 'follow_up_reminders')
  const canEditAny = actor.isParent || canPerform(actor, 'reports.view_team')

  await db
    .update(followUps)
    .set({
      status: nextStatus,
      completedAt: nextStatus === 'COMPLETED' ? new Date() : null,
    })
    .where(
      canEditAny
        ? and(eq(followUps.id, followUpId), eq(followUps.tenantId, actor.tenantId))
        : and(eq(followUps.id, followUpId), eq(followUps.tenantId, actor.tenantId), eq(followUps.userId, actor.userId)),
    )
  revalidatePath('/follow-ups')
  return { ok: true }
}

export async function deleteFollowUp(followUpId: string) {
  const actor = await requireWorkspaceActor()
  assertCanPerform(actor, 'followups.delete', 'You do not have permission to delete follow-ups.')
  await assertFeatureAllowed(actor.tenantId, 'follow_up_reminders')
  const canDeleteAny = actor.isParent || canPerform(actor, 'reports.view_team')

  await db
    .delete(followUps)
    .where(
      canDeleteAny
        ? and(eq(followUps.id, followUpId), eq(followUps.tenantId, actor.tenantId))
        : and(eq(followUps.id, followUpId), eq(followUps.tenantId, actor.tenantId), eq(followUps.userId, actor.userId)),
    )
  revalidatePath('/follow-ups')
  return { ok: true }
}

export async function markNotificationRead(notificationId: string) {
  const actor = await requireWorkspaceActor()
  await db
    .update(notifications)
    .set({ isRead: true })
    .where(and(eq(notifications.id, notificationId), eq(notifications.userId, actor.userId)))
  revalidatePath('/notifications')
  return { ok: true }
}

export async function markAllNotificationsRead() {
  const actor = await requireWorkspaceActor()
  await db.update(notifications).set({ isRead: true }).where(eq(notifications.userId, actor.userId))
  revalidatePath('/notifications')
  return { ok: true }
}

export async function inviteTeamMember(input: {
  name: string
  email: string
  rolePreset?: TeamRoleKey
  permissions?: StoredTeamPermissions
  copyFromMemberId?: string
}) {
  const actor = await requireWorkspaceActor()
  assertCanPerform(actor, 'team.invite', 'You do not have permission to invite team members.')
  const { policy } = await assertFeatureAllowed(actor.tenantId, 'team_members_limit')
  const usage = await getMonthlyUsage(actor.tenantId)

  const [pendingCount] = await db
    .select({ total: count() })
    .from(teamInvites)
    .where(and(eq(teamInvites.ownerId, actor.tenantId), eq(teamInvites.status, 'PENDING')))

  const totalSeatsUsed = usage.teamMembersUsed + (pendingCount?.total ?? 0)
  if (policy.limitValue !== null && totalSeatsUsed >= policy.limitValue) {
    throw new Error(`Team member limit reached (${totalSeatsUsed}/${policy.limitValue}). Upgrade to add more members.`)
  }

  const name = clean(input.name, 100)
  const email = clean(input.email, 254).toLowerCase()
  if (name.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Enter a valid member name and email.')
  }
  if (email === actor.email) throw new Error('You cannot invite yourself.')

  const [existingUser] = await db.select().from(users).where(eq(users.email, email)).limit(1)
  if (existingUser && existingUser.deletedAt !== null) {
    throw new Error('This email cannot be invited.')
  }

  let resolvedRole: TeamRoleKey =
    input.rolePreset === 'SENIOR_REP' || input.rolePreset === 'SUPERVISOR' || input.rolePreset === 'FIELD_REP'
      ? input.rolePreset
      : 'CUSTOM'
  let resolvedPerms: StoredTeamPermissions = buildInitialNewMemberPermissions(
    resolvedRole === 'CUSTOM' ? 'DEFAULT_ONLY' : resolvedRole,
  )

  if (input.copyFromMemberId && validUuid(input.copyFromMemberId)) {
    const [source] = await db
      .select({ teamRole: users.teamRole, teamPermissionsJson: users.teamPermissionsJson })
      .from(users)
      .where(and(eq(users.id, input.copyFromMemberId), eq(users.teamOwnerId, actor.tenantId), isNull(users.deletedAt)))
      .limit(1)
    if (source) {
      resolvedPerms = parseTeamPermissions(source.teamPermissionsJson, source.teamRole)
      resolvedRole =
        source.teamRole === 'SENIOR_REP' || source.teamRole === 'SUPERVISOR' || source.teamRole === 'CUSTOM'
          ? source.teamRole
          : 'FIELD_REP'
    }
  } else if (input.permissions) {
    resolvedPerms = parseTeamPermissions(JSON.stringify(input.permissions), resolvedRole)
  }

  const tempPassword = `Tm#${randomBytes(6).toString('base64url')}9!`
  const passwordHash = await hash(tempPassword, 12)
  const [trialPlan] = await db.select().from(plans).where(eq(plans.code, 'TRIAL')).limit(1)
  let memberId = existingUser?.id

  if (!existingUser) {
    const [created] = await db
      .insert(users)
      .values({
        name,
        email,
        passwordHash,
        mustChangePassword: true,
        role: 'FIELD_REP',
        teamOwnerId: actor.tenantId,
        teamRole: resolvedRole,
        teamPermissionsJson: JSON.stringify(resolvedPerms),
      })
      .returning()
    memberId = created.id
    await db.insert(subscriptions).values({
      userId: created.id,
      planId: trialPlan?.id ?? null,
      status: 'ACTIVE',
      billingCycle: 'TEAM_SEAT',
      expiryDate: new Date(Date.now() + 365 * 86_400_000),
    })
  } else {
    if (existingUser.teamOwnerId && existingUser.teamOwnerId !== actor.tenantId) {
      throw new Error('This user already belongs to another team.')
    }
    await db
      .update(users)
      .set({
        teamOwnerId: actor.tenantId,
        teamRole: resolvedRole,
        teamPermissionsJson: JSON.stringify(resolvedPerms),
        updatedAt: new Date(),
      })
      .where(eq(users.id, existingUser.id))
  }

  await db.insert(teamInvites).values({
    ownerId: actor.tenantId,
    email,
    name,
    tokenHash: randomBytes(16).toString('hex'),
    status: 'ACCEPTED',
    acceptedAt: new Date(),
  })

  await logWorkspaceAudit({
    tenantId: actor.tenantId,
    actorId: actor.userId,
    actorName: actor.name,
    actorEmail: actor.email,
    action: 'TEAM_MEMBER_INVITED',
    entityType: 'TEAM_MEMBER',
    entityId: memberId ?? null,
    details: { memberEmail: email, role: resolvedRole },
  })

  await sendEmail({
    to: email,
    subject: `${actor.name} added you to their Trackzy team`,
    templateKey: 'welcome',
    text: `Hi ${name},\n\n${actor.name} added you to their Trackzy team as ${resolvedRole}.\nSign in at Trackzy with email: ${email}`,
  })

  revalidatePath('/team')
  return { ok: true, memberId, temporaryPassword: existingUser ? null : tempPassword }
}

export async function updateTeamMemberPermissions(input: {
  memberId: string
  teamRole: TeamRoleKey
  permissions?: StoredTeamPermissions
  copyFromMemberId?: string
}) {
  if (!validUuid(input.memberId)) throw new Error('Invalid team member.')
  const actor = await requireWorkspaceActor()
  assertCanPerform(actor, 'team.manage_permissions', 'Only workspace admins with permission can update member access.')
  if (!actor.isParent && input.memberId === actor.userId) {
    throw new Error('You cannot escalate or modify your own permissions.')
  }

  const [member] = await db
    .select({ id: users.id, name: users.name, email: users.email, teamOwnerId: users.teamOwnerId })
    .from(users)
    .where(and(eq(users.id, input.memberId), eq(users.teamOwnerId, actor.tenantId), isNull(users.deletedAt)))
    .limit(1)
  if (!member) throw new Error('Team member not found in your workspace.')

  let nextRole: TeamRoleKey =
    input.teamRole === 'SENIOR_REP' || input.teamRole === 'SUPERVISOR' || input.teamRole === 'CUSTOM'
      ? input.teamRole
      : 'FIELD_REP'
  let nextPerms: StoredTeamPermissions

  if (input.copyFromMemberId && validUuid(input.copyFromMemberId)) {
    const [source] = await db
      .select({ teamRole: users.teamRole, teamPermissionsJson: users.teamPermissionsJson })
      .from(users)
      .where(and(eq(users.id, input.copyFromMemberId), eq(users.teamOwnerId, actor.tenantId), isNull(users.deletedAt)))
      .limit(1)
    if (!source) throw new Error('Source member not found in your workspace.')
    nextPerms = parseTeamPermissions(source.teamPermissionsJson, source.teamRole)
    nextRole =
      source.teamRole === 'SENIOR_REP' || source.teamRole === 'SUPERVISOR' || source.teamRole === 'CUSTOM'
        ? source.teamRole
        : 'FIELD_REP'
  } else if (input.permissions) {
    nextPerms = parseTeamPermissions(JSON.stringify(input.permissions), nextRole)
  } else {
    nextPerms = buildInitialNewMemberPermissions(nextRole === 'CUSTOM' ? 'FIELD_REP' : nextRole)
  }

  const nextVersion = await db.transaction(async (tx) => {
    await tx
      .update(users)
      .set({
        teamRole: nextRole,
        teamPermissionsJson: JSON.stringify(nextPerms),
        updatedAt: new Date(),
      })
      .where(and(eq(users.id, member.id), eq(users.teamOwnerId, actor.tenantId)))

    // Increment Parent's teamPermissionVersion so ONLY this Parent's Team Members are forced to re-login;
    // Parent's own session & all other Parents' teams remain uninterrupted.
    const [bumped] = await tx
      .update(users)
      .set({
        teamPermissionVersion: sql`${users.teamPermissionVersion} + 1`,
        updatedAt: new Date(),
      })
      .where(eq(users.id, actor.tenantId))
      .returning({ teamPermissionVersion: users.teamPermissionVersion })

    return bumped?.teamPermissionVersion ?? 1
  })

  await logWorkspaceAudit({
    tenantId: actor.tenantId,
    actorId: actor.userId,
    actorName: actor.name,
    actorEmail: actor.email,
    action: 'TEAM_PERMISSIONS_UPDATED',
    entityType: 'TEAM_MEMBER',
    entityId: member.id,
    details: {
      memberEmail: member.email,
      teamRole: nextRole,
      pagesCount: nextPerms.pages.length,
      actionsCount: nextPerms.actions.length,
      newTeamPermissionVersion: nextVersion,
    },
  })

  revalidatePath('/team')
  return { ok: true, teamPermissionVersion: nextVersion }
}

export async function removeTeamMember(memberId: string) {
  if (!validUuid(memberId)) throw new Error('Invalid member.')
  const actor = await requireWorkspaceActor()
  assertCanPerform(actor, 'team.remove', 'You do not have permission to remove team members.')
  await assertFeatureAllowed(actor.tenantId, 'team_members_limit')

  const [removed] = await db.transaction(async (tx) => {
    const res = await tx
      .update(users)
      .set({ teamOwnerId: null, updatedAt: new Date() })
      .where(and(eq(users.id, memberId), eq(users.teamOwnerId, actor.tenantId)))
      .returning({ id: users.id, email: users.email })
    if (res.length) {
      await tx
        .update(users)
        .set({ teamPermissionVersion: sql`${users.teamPermissionVersion} + 1`, updatedAt: new Date() })
        .where(eq(users.id, actor.tenantId))
    }
    return res
  })

  if (removed) {
    await logWorkspaceAudit({
      tenantId: actor.tenantId,
      actorId: actor.userId,
      actorName: actor.name,
      actorEmail: actor.email,
      action: 'TEAM_MEMBER_REMOVED',
      entityType: 'TEAM_MEMBER',
      entityId: removed.id,
      details: { email: removed.email },
    })
  }
  revalidatePath('/team')
  return { ok: true }
}

export async function createSupportTicket(input: { subject: string; category: string; priority: string; message: string }) {
  const actor = await requireWorkspaceActor()
  assertCanPerform(actor, 'support.use', 'You do not have permission to submit support tickets.')
  const subject = clean(input.subject, 160)
  const message = clean(input.message, 2000)
  if (subject.length < 3 || message.length < 10) {
    throw new Error('Please enter a subject and detailed description (10+ characters).')
  }
  const entitlements = await getUserEntitlements(actor.tenantId)
  const hasPriority = Boolean(entitlements.features.priority_support?.enabled)
  const priority = hasPriority && input.priority === 'HIGH' ? 'HIGH' : input.priority === 'LOW' ? 'LOW' : 'NORMAL'

  await db.insert(supportTickets).values({
    userId: actor.userId,
    subject,
    category: clean(input.category, 40) || 'GENERAL',
    priority,
    status: 'OPEN',
    message,
  })
  revalidatePath('/support')
  revalidatePath('/admin/support')
  return { ok: true }
}

export async function updateUserSettings(input: {
  preferredTheme: string
  notifyEmailReminders: boolean
  notifyInApp: boolean
  notifyBillingAlerts: boolean
}) {
  const actor = await requireWorkspaceActor()
  assertCanPerform(actor, 'settings.manage', 'You do not have permission to update settings.')
  const theme = ['light', 'dark'].includes(input.preferredTheme) ? input.preferredTheme : 'light'

  await db
    .update(users)
    .set({
      preferredTheme: theme,
      notifyEmailReminders: Boolean(input.notifyEmailReminders),
      notifyInApp: Boolean(input.notifyInApp),
      notifyBillingAlerts: Boolean(input.notifyBillingAlerts),
      updatedAt: new Date(),
    })
    .where(eq(users.id, actor.userId))

  revalidatePath('/settings')
  return { ok: true }
}
