'use server'

import { randomBytes } from 'node:crypto'
import { hash } from 'bcryptjs'
import { and, eq } from 'drizzle-orm'
import { revalidatePath } from 'next/cache'
import { auth } from '@/auth'
import { db } from '@/lib/db'
import { companies, punchRecords, subscriptionLogs, subscriptions, users } from '@/lib/db/schema'

async function requireAdmin() {
  const session = await auth()
  if (!session?.user?.id) throw new Error('Sign in to continue.')
  const [admin] = await db.select({ id: users.id, email: users.email, role: users.role, isActive: users.isActive }).from(users).where(eq(users.id, session.user.id)).limit(1)
  if (!admin?.isActive || admin.role !== 'SUPER_ADMIN') throw new Error('Administrator access is required.')
  return admin
}

export async function updateFieldRepStatus(userId: string, isActive: boolean) {
  await requireAdmin()
  const [rep] = await db.select({ id: users.id }).from(users).where(and(eq(users.id, userId), eq(users.role, 'FIELD_REP'))).limit(1)
  if (!rep) throw new Error('Field representative not found.')
  await db.update(users).set({ isActive, updatedAt: new Date() }).where(and(eq(users.id, userId), eq(users.role, 'FIELD_REP')))
  revalidatePath('/admin')
  return { ok: true }
}

export async function resetFieldRepPassword(userId: string) {
  await requireAdmin()
  const [rep] = await db.select({ id: users.id }).from(users).where(and(eq(users.id, userId), eq(users.role, 'FIELD_REP'))).limit(1)
  if (!rep) throw new Error('Field representative not found.')
  const temporaryPassword = randomBytes(15).toString('base64url')
  const passwordHash = await hash(temporaryPassword, 12)
  await db.update(users).set({ passwordHash, updatedAt: new Date() }).where(and(eq(users.id, userId), eq(users.role, 'FIELD_REP')))
  revalidatePath('/admin')
  return { temporaryPassword }
}

export async function setFieldRepExpiry(userId: string, expiryDay: string) {
  const admin = await requireAdmin()
  if (!/^\\d{4}-\\d{2}-\\d{2}$/.test(expiryDay)) throw new Error('Choose a valid expiry date.')
  const parsedDay = new Date(`${expiryDay}T12:00:00.000Z`)
  if (Number.isNaN(parsedDay.getTime()) || parsedDay.toISOString().slice(0, 10) !== expiryDay) throw new Error('Choose a valid expiry date.')
  const newExpiry = new Date(`${expiryDay}T23:59:59.999+05:30`)
  const [rep] = await db.select({ id: users.id }).from(users).where(and(eq(users.id, userId), eq(users.role, 'FIELD_REP'))).limit(1)
  if (!rep) throw new Error('Field representative not found.')
  const [current] = await db.select().from(subscriptions).where(eq(subscriptions.userId, userId)).limit(1)
  const oldExpiry = current?.expiryDate ?? null
  const status = newExpiry <= new Date() ? 'EXPIRED' : current?.status === 'ACTIVE' ? 'ACTIVE' : current?.status === 'SUSPENDED' ? 'SUSPENDED' : 'TRIAL'
  await db.transaction(async (tx) => {
    if (current) await tx.update(subscriptions).set({ status, expiryDate: newExpiry, updatedAt: new Date() }).where(eq(subscriptions.userId, userId))
    else await tx.insert(subscriptions).values({ userId, status, expiryDate: newExpiry })
    await tx.update(users).set({ trialDaysLeft: Math.max(0, Math.ceil((newExpiry.getTime() - Date.now()) / 86_400_000)), updatedAt: new Date() }).where(eq(users.id, userId))
    await tx.insert(subscriptionLogs).values({ userId, action: 'EXPIRY_ADJUSTED', oldExpiry, newExpiry, adminEmail: admin.email, notes: `Expiry set to ${expiryDay}` })
  })
  revalidatePath('/admin')
  return { ok: true, expiryDate: newExpiry.toISOString() }
}

export async function extendFieldRepTrial(userId: string, days = 30) {
  const admin = await requireAdmin()
  if (!Number.isInteger(days) || days < 1 || days > 365) throw new Error('Trial extension must be between 1 and 365 days.')
  const [rep] = await db.select({ id: users.id }).from(users).where(and(eq(users.id, userId), eq(users.role, 'FIELD_REP'))).limit(1)
  if (!rep) throw new Error('Field representative not found.')
  const [current] = await db.select().from(subscriptions).where(eq(subscriptions.userId, userId)).limit(1)
  const oldExpiry = current?.expiryDate ?? null
  const newExpiry = new Date(Math.max(Date.now(), oldExpiry?.getTime() ?? 0) + days * 86_400_000)
  await db.transaction(async (tx) => {
    if (current) await tx.update(subscriptions).set({ status: 'TRIAL', expiryDate: newExpiry, updatedAt: new Date() }).where(eq(subscriptions.userId, userId))
    else await tx.insert(subscriptions).values({ userId, status: 'TRIAL', expiryDate: newExpiry })
    await tx.update(users).set({ trialDaysLeft: days, updatedAt: new Date() }).where(eq(users.id, userId))
    await tx.insert(subscriptionLogs).values({ userId, action: 'TRIAL_EXTENDED', oldExpiry, newExpiry, adminEmail: admin.email, notes: `Extended by ${days} days` })
  })
  revalidatePath('/admin')
  return { ok: true, expiryDate: newExpiry.toISOString() }
}

export async function inspectFieldRep(userId: string) {
  await requireAdmin()
  const [rep] = await db.select({ id: users.id, name: users.name, email: users.email, isActive: users.isActive }).from(users).where(and(eq(users.id, userId), eq(users.role, 'FIELD_REP'))).limit(1)
  if (!rep) throw new Error('Field representative not found.')
  const clientRows = await db.select({ id: companies.id, name: companies.name, city: companies.city, priority: companies.priority, isArchived: companies.isArchived }).from(companies).where(eq(companies.userId, userId)).orderBy(companies.name)
  const visits = await db.select({ companyName: companies.name, punchIn: punchRecords.punchIn, punchOut: punchRecords.punchOut, durationSeconds: punchRecords.durationSeconds, workNote: punchRecords.workNote, status: punchRecords.status }).from(punchRecords).innerJoin(companies, eq(companies.id, punchRecords.companyId)).where(eq(punchRecords.userId, userId)).orderBy(punchRecords.punchIn).limit(100)
  return { rep, companies: clientRows, visits: visits.map((visit) => ({ ...visit, punchIn: visit.punchIn.toISOString(), punchOut: visit.punchOut?.toISOString() ?? null })) }
}
