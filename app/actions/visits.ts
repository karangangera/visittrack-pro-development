'use server'

import { and, desc, eq, isNotNull } from 'drizzle-orm'
import { revalidatePath } from 'next/cache'
import { auth } from '@/auth'
import { db } from '@/lib/db'
import { companies, punchRecords, subscriptions, users } from '@/lib/db/schema'
import { getIstDate } from '@/lib/queries'

const noteChoices = new Set(['Follow-up Scheduled', 'Delivery & Verification', 'Product Demo', 'Payment Collection', 'Initial Inquiry', 'Contract Proposal Signed', 'Initial Client Meeting', 'Support & Maintenance'])
const cleanText = (value: unknown, maxLength: number) => typeof value === 'string' ? value.trim().slice(0, maxLength) : ''
const validId = (value: unknown) => typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)

async function getCurrentUser() {
  const session = await auth()
  if (!session?.user?.id) throw new Error('Please sign in to continue.')
  const [user] = await db.select({ id: users.id, role: users.role, isActive: users.isActive }).from(users).where(eq(users.id, session.user.id)).limit(1)
  if (!user?.isActive) throw new Error('This account is not active.')
  return user
}

async function ensureCanAddData(userId: string) {
  const [subscription] = await db.select().from(subscriptions).where(eq(subscriptions.userId, userId)).limit(1)
  if (!subscription || !['TRIAL', 'ACTIVE'].includes(subscription.status) || subscription.expiryDate <= new Date()) {
    throw new Error('Your plan is not active. Contact your administrator to continue.')
  }
}

async function refreshStreak(userId: string) {
  const rows = await db.selectDistinct({ dateIst: punchRecords.dateIst }).from(punchRecords)
    .where(and(eq(punchRecords.userId, userId), eq(punchRecords.status, 'COMPLETED'))).orderBy(desc(punchRecords.dateIst))
  const visitDays = new Set(rows.map((row) => String(row.dateIst)))
  const today = getIstDate()
  let cursor = visitDays.has(today) ? new Date(`${today}T12:00:00+05:30`) : new Date(Date.now() - 86_400_000)
  let streakDays = 0
  while (visitDays.has(getIstDate(cursor))) {
    streakDays += 1
    cursor = new Date(cursor.getTime() - 86_400_000)
  }
  await db.update(users).set({ streakDays, updatedAt: new Date() }).where(eq(users.id, userId))
}

export async function createCompany(input: { name: string; city: string; address?: string; contactPerson?: string; phone?: string; priority: 'HIGH' | 'MEDIUM' | 'LOW'; notes?: string }) {
  if (!input || typeof input !== 'object') throw new Error('Company details are required.')
  const user = await getCurrentUser()
  await ensureCanAddData(user.id)
  const name = cleanText(input.name, 160)
  if (name.length < 2) throw new Error('Company name must be between 2 and 160 characters.')
  if (!['HIGH', 'MEDIUM', 'LOW'].includes(input.priority)) throw new Error('Choose a valid company priority.')
  const [company] = await db.insert(companies).values({
    userId: user.id, name, city: cleanText(input.city, 120), address: cleanText(input.address, 250),
    contactPerson: cleanText(input.contactPerson, 120), phone: cleanText(input.phone, 32),
    priority: input.priority, notes: cleanText(input.notes, 1000),
  }).returning()
  revalidatePath('/')
  return { ...company, createdAt: company.createdAt.toISOString() }
}

export async function updateCompany(companyId: string, input: { name: string; city: string; address?: string; contactPerson?: string; phone?: string; priority: 'HIGH' | 'MEDIUM' | 'LOW'; notes?: string }) {
  if (!validId(companyId) || !input || typeof input !== 'object') throw new Error('Company details are invalid.')
  const user = await getCurrentUser()
  await ensureCanAddData(user.id)
  const name = cleanText(input.name, 160)
  if (name.length < 2) throw new Error('Company name must be between 2 and 160 characters.')
  if (!['HIGH', 'MEDIUM', 'LOW'].includes(input.priority)) throw new Error('Choose a valid company priority.')
  const [company] = await db.update(companies).set({
    name, city: cleanText(input.city, 120), address: cleanText(input.address, 250),
    contactPerson: cleanText(input.contactPerson, 120), phone: cleanText(input.phone, 32),
    priority: input.priority, notes: cleanText(input.notes, 1000),
  }).where(and(eq(companies.id, companyId), eq(companies.userId, user.id))).returning()
  if (!company) throw new Error('Company not found.')
  revalidatePath('/')
  return { ...company, createdAt: company.createdAt.toISOString() }
}

export async function startVisit(companyId: string) {
  if (!validId(companyId)) throw new Error('Company not found.')
  const user = await getCurrentUser()
  await ensureCanAddData(user.id)
  const [company] = await db.select({ id: companies.id }).from(companies)
    .where(and(eq(companies.id, companyId), eq(companies.userId, user.id), eq(companies.isArchived, false))).limit(1)
  if (!company) throw new Error('Company not found.')
  const punchIn = new Date()
  const dateIst = getIstDate(punchIn)
  try {
    const record = await db.transaction(async (tx) => {
      const [active] = await tx.select({ id: punchRecords.id }).from(punchRecords)
        .where(and(eq(punchRecords.userId, user.id), eq(punchRecords.status, 'IN_PROGRESS'))).limit(1)
      if (active) throw new Error('Punch out of your active visit first.')
      const [previous] = await tx.select({ id: punchRecords.id, punchOut: punchRecords.punchOut, breakSeconds: punchRecords.breakSeconds }).from(punchRecords)
        .where(and(eq(punchRecords.userId, user.id), eq(punchRecords.dateIst, dateIst), eq(punchRecords.status, 'COMPLETED'), isNotNull(punchRecords.punchOut)))
        .orderBy(desc(punchRecords.punchOut)).limit(1).for('update')
      if (previous?.punchOut) {
        const idleSeconds = Math.max(0, Math.floor((punchIn.getTime() - previous.punchOut.getTime()) / 1000))
        await tx.update(punchRecords).set({ breakSeconds: previous.breakSeconds + idleSeconds })
          .where(and(eq(punchRecords.id, previous.id), eq(punchRecords.userId, user.id)))
      }
      const [created] = await tx.insert(punchRecords).values({ userId: user.id, companyId: company.id, dateIst, punchIn }).returning({ id: punchRecords.id })
      return created
    })
    revalidatePath('/')
    return record
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'code' in error && (error as { code: unknown }).code === '23505') throw new Error('You already have an active visit. Refresh and try again.')
    throw error
  }
}

export async function toggleBreak() {
  const user = await getCurrentUser()
  const [active] = await db.select().from(punchRecords).where(and(eq(punchRecords.userId, user.id), eq(punchRecords.status, 'IN_PROGRESS'))).limit(1)
  if (!active) throw new Error('There is no active visit.')
  const now = new Date()
  if (active.isOnBreak && active.breakStart) {
    const seconds = Math.max(0, Math.floor((now.getTime() - active.breakStart.getTime()) / 1000))
    await db.update(punchRecords).set({ isOnBreak: false, breakStart: null, breakSeconds: active.breakSeconds + seconds }).where(and(eq(punchRecords.id, active.id), eq(punchRecords.userId, user.id)))
  } else {
    await db.update(punchRecords).set({ isOnBreak: true, breakStart: now }).where(and(eq(punchRecords.id, active.id), eq(punchRecords.userId, user.id)))
  }
  revalidatePath('/')
  return { ok: true }
}

export async function finishVisit(workNote: string) {
  const user = await getCurrentUser()
  if (!noteChoices.has(workNote)) throw new Error('Choose a valid work note.')
  const [active] = await db.select().from(punchRecords).where(and(eq(punchRecords.userId, user.id), eq(punchRecords.status, 'IN_PROGRESS'))).limit(1)
  if (!active) throw new Error('There is no active visit.')
  const punchOut = new Date()
  const extraBreak = active.isOnBreak && active.breakStart ? Math.max(0, Math.floor((punchOut.getTime() - active.breakStart.getTime()) / 1000)) : 0
  const breakSeconds = active.breakSeconds + extraBreak
  const durationSeconds = Math.max(0, Math.floor((punchOut.getTime() - active.punchIn.getTime()) / 1000) - breakSeconds)
  await db.update(punchRecords).set({ punchOut, isOnBreak: false, breakStart: null, breakSeconds, durationSeconds, durationMinutes: Math.round(durationSeconds / 60), status: 'COMPLETED', workNote })
    .where(and(eq(punchRecords.id, active.id), eq(punchRecords.userId, user.id), eq(punchRecords.status, 'IN_PROGRESS')))
  await refreshStreak(user.id)
  revalidatePath('/')
  return { ok: true, durationSeconds }
}

export async function updateDailyTarget(target: number) {
  const user = await getCurrentUser()
  await ensureCanAddData(user.id)
  if (!Number.isInteger(target) || target < 1 || target > 10) throw new Error('Target must be between 1 and 10 visits.')
  await db.update(users).set({ dailyTarget: target, updatedAt: new Date() }).where(eq(users.id, user.id))
  revalidatePath('/')
  return { ok: true }
}

export async function archiveCompany(companyId: string, archived: boolean) {
  if (!validId(companyId)) throw new Error('Company not found.')
  if (typeof archived !== 'boolean') throw new Error('Choose a valid archive state.')
  const user = await getCurrentUser()
  await ensureCanAddData(user.id)
  await db.update(companies).set({ isArchived: archived }).where(and(eq(companies.id, companyId), eq(companies.userId, user.id)))
  revalidatePath('/')
  return { ok: true }
}
