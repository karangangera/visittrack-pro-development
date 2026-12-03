'use server'

import { randomBytes } from 'node:crypto'
import { hash } from 'bcryptjs'
import { and, count, eq, isNull } from 'drizzle-orm'
import { revalidatePath } from 'next/cache'
import { auth } from '@/auth'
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

const clean = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')

async function requireFieldUser() {
  const session = await auth()
  if (!session?.user?.id) throw new Error('Please sign in to continue.')
  const [user] = await db.select().from(users).where(eq(users.id, session.user.id)).limit(1)
  if (!user || !user.isActive || user.deletedAt !== null) {
    throw new Error('This account is not active.')
  }
  return user
}

export async function createFollowUp(input: { companyId: string; title: string; dueAt: string; notes?: string }) {
  const user = await requireFieldUser()
  await assertFeatureAllowed(user.id, 'follow_up_reminders')

  const title = clean(input.title, 160)
  const notes = clean(input.notes, 500)
  if (title.length < 2) throw new Error('Follow-up title is required.')
  const due = new Date(input.dueAt)
  if (Number.isNaN(due.getTime())) throw new Error('Choose a valid due date & time.')

  const [company] = await db
    .select({ id: companies.id, name: companies.name })
    .from(companies)
    .where(and(eq(companies.id, input.companyId), eq(companies.userId, user.id)))
    .limit(1)
  if (!company) throw new Error('Company not found.')

  await db.transaction(async (tx) => {
    await tx.insert(followUps).values({
      userId: user.id,
      companyId: company.id,
      title,
      notes: notes || null,
      dueAt: due,
      status: 'PENDING',
    })
    await tx.insert(notifications).values({
      userId: user.id,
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
  const user = await requireFieldUser()
  await assertFeatureAllowed(user.id, 'follow_up_reminders')
  await db
    .update(followUps)
    .set({
      status: nextStatus,
      completedAt: nextStatus === 'COMPLETED' ? new Date() : null,
    })
    .where(and(eq(followUps.id, followUpId), eq(followUps.userId, user.id)))
  revalidatePath('/follow-ups')
  return { ok: true }
}

export async function deleteFollowUp(followUpId: string) {
  const user = await requireFieldUser()
  await assertFeatureAllowed(user.id, 'follow_up_reminders')
  await db.delete(followUps).where(and(eq(followUps.id, followUpId), eq(followUps.userId, user.id)))
  revalidatePath('/follow-ups')
  return { ok: true }
}

export async function markNotificationRead(notificationId: string) {
  const user = await requireFieldUser()
  await db
    .update(notifications)
    .set({ isRead: true })
    .where(and(eq(notifications.id, notificationId), eq(notifications.userId, user.id)))
  revalidatePath('/notifications')
  return { ok: true }
}

export async function markAllNotificationsRead() {
  const user = await requireFieldUser()
  await db.update(notifications).set({ isRead: true }).where(eq(notifications.userId, user.id))
  revalidatePath('/notifications')
  return { ok: true }
}

export async function inviteTeamMember(input: { name: string; email: string }) {
  const user = await requireFieldUser()
  const { policy } = await assertFeatureAllowed(user.id, 'team_members_limit')
  const usage = await getMonthlyUsage(user.id)

  const [pendingCount] = await db
    .select({ total: count() })
    .from(teamInvites)
    .where(and(eq(teamInvites.ownerId, user.id), eq(teamInvites.status, 'PENDING')))

  const totalSeatsUsed = usage.teamMembersUsed + (pendingCount?.total ?? 0)
  if (policy.limitValue !== null && totalSeatsUsed >= policy.limitValue) {
    throw new Error(`Team member limit reached (${totalSeatsUsed}/${policy.limitValue}). Upgrade to add more members.`)
  }

  const name = clean(input.name, 100)
  const email = clean(input.email, 254).toLowerCase()
  if (name.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Enter a valid member name and email.')
  }
  if (email === user.email) throw new Error('You cannot invite yourself.')

  const [existingUser] = await db.select().from(users).where(eq(users.email, email)).limit(1)
  if (existingUser && existingUser.deletedAt !== null) {
    throw new Error('This email cannot be invited.')
  }

  const tempPassword = `Tm#${randomBytes(6).toString('base64url')}9!`
  const passwordHash = await hash(tempPassword, 12)
  const [trialPlan] = await db.select().from(plans).where(eq(plans.code, 'TRIAL')).limit(1)

  if (!existingUser) {
    const [created] = await db
      .insert(users)
      .values({
        name,
        email,
        passwordHash,
        mustChangePassword: true,
        role: 'FIELD_REP',
        teamOwnerId: user.id,
      })
      .returning()
    await db.insert(subscriptions).values({
      userId: created.id,
      planId: trialPlan?.id ?? null,
      status: 'ACTIVE',
      billingCycle: 'TEAM_SEAT',
      expiryDate: new Date(Date.now() + 365 * 86_400_000),
    })
  } else {
    if (existingUser.teamOwnerId && existingUser.teamOwnerId !== user.id) {
      throw new Error('This user already belongs to another team.')
    }
    await db.update(users).set({ teamOwnerId: user.id }).where(eq(users.id, existingUser.id))
  }

  await db.insert(teamInvites).values({
    ownerId: user.id,
    email,
    name,
    tokenHash: randomBytes(16).toString('hex'),
    status: 'ACCEPTED',
    acceptedAt: new Date(),
  })

  await sendEmail({
    to: email,
    subject: `${user.name} added you to their Trackzy team`,
    templateKey: 'welcome',
    text: `Hi ${name},\n\n${user.name} added you to their Trackzy team.\nSign in at Trackzy with email: ${email}`,
  })

  revalidatePath('/team')
  return { ok: true, temporaryPassword: existingUser ? null : tempPassword }
}

export async function removeTeamMember(memberId: string) {
  const user = await requireFieldUser()
  await assertFeatureAllowed(user.id, 'team_members_limit')
  await db
    .update(users)
    .set({ teamOwnerId: null, updatedAt: new Date() })
    .where(and(eq(users.id, memberId), eq(users.teamOwnerId, user.id)))
  revalidatePath('/team')
  return { ok: true }
}

export async function createSupportTicket(input: { subject: string; category: string; priority: string; message: string }) {
  const user = await requireFieldUser()
  const subject = clean(input.subject, 160)
  const message = clean(input.message, 2000)
  if (subject.length < 3 || message.length < 10) {
    throw new Error('Please enter a subject and detailed description (10+ characters).')
  }
  const entitlements = await getUserEntitlements(user.id)
  const hasPriority = Boolean(entitlements.features.priority_support?.enabled)
  const priority = hasPriority && input.priority === 'HIGH' ? 'HIGH' : input.priority === 'LOW' ? 'LOW' : 'NORMAL'

  await db.insert(supportTickets).values({
    userId: user.id,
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
  const user = await requireFieldUser()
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
    .where(eq(users.id, user.id))

  revalidatePath('/settings')
  return { ok: true }
}
