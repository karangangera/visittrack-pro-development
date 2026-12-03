'use server'

import { and, desc, eq, isNotNull, isNull } from 'drizzle-orm'
import { revalidatePath } from 'next/cache'
import { db } from '@/lib/db'
import { companies, punchRecords, users } from '@/lib/db/schema'
import { compressIncomingImageDataUrl } from '@/lib/image-compression'
import { assertFeatureAllowed, getMonthlyUsage, getUserEntitlements } from '@/lib/plans'
import { getIstDate } from '@/lib/queries'
import { calculateStreak } from '@/lib/streak'
import { assertCanPerform, canPerform, logWorkspaceAudit, requireWorkspaceActor } from '@/lib/tenant-auth'

const noteChoices = new Set([
  'Follow-up Scheduled',
  'Delivery & Verification',
  'Product Demo',
  'Payment Collection',
  'Initial Inquiry',
  'Contract Proposal Signed',
  'Initial Client Meeting',
  'Support & Maintenance',
])
const cleanText = (value: unknown, maxLength: number) => (typeof value === 'string' ? value.trim().slice(0, maxLength) : '')
const validId = (value: unknown) =>
  typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)

async function ensureCanAddData(tenantId: string) {
  const ent = await getUserEntitlements(tenantId)
  if (ent.isExpired) {
    throw new Error('Your workspace trial or subscription has expired. Upgrade your plan to continue.')
  }
  return ent
}

async function refreshStreak(userId: string) {
  const rows = await db
    .selectDistinct({ dateIst: punchRecords.dateIst })
    .from(punchRecords)
    .where(eq(punchRecords.userId, userId))
    .orderBy(desc(punchRecords.dateIst))
  const today = getIstDate()
  const streakDays = calculateStreak(
    rows.map((row) => String(row.dateIst)),
    today,
  )
  await db.update(users).set({ streakDays, updatedAt: new Date() }).where(eq(users.id, userId))
  return streakDays
}

export async function createCompany(input: {
  name: string
  city: string
  address?: string
  contactPerson?: string
  phone?: string
  priority: 'HIGH' | 'MEDIUM' | 'LOW'
  notes?: string
}) {
  if (!input || typeof input !== 'object') throw new Error('Company details are required.')
  const actor = await requireWorkspaceActor()
  assertCanPerform(actor, 'companies.create', 'You do not have permission to add companies.')
  const ent = await ensureCanAddData(actor.tenantId)
  const compPolicy = ent.features.companies_limit
  if (compPolicy) {
    if (!compPolicy.enabled) throw new Error('Company creation is not enabled on your current plan.')
    if (compPolicy.limitValue !== null) {
      const usage = await getMonthlyUsage(actor.tenantId)
      if (usage.companiesUsed >= compPolicy.limitValue) {
        throw new Error(`Company limit reached (${usage.companiesUsed}/${compPolicy.limitValue}). Upgrade your plan to add more companies.`)
      }
    }
  }
  const name = cleanText(input.name, 160)
  if (name.length < 2) throw new Error('Company name must be between 2 and 160 characters.')
  if (!['HIGH', 'MEDIUM', 'LOW'].includes(input.priority)) throw new Error('Choose a valid company priority.')

  const [company] = await db
    .insert(companies)
    .values({
      userId: actor.userId,
      tenantId: actor.tenantId,
      createdByUserId: actor.userId,
      updatedByUserId: actor.userId,
      name,
      city: cleanText(input.city, 120),
      address: cleanText(input.address, 250),
      contactPerson: cleanText(input.contactPerson, 120),
      phone: cleanText(input.phone, 32),
      priority: input.priority,
      notes: cleanText(input.notes, 1000),
    })
    .returning()

  await logWorkspaceAudit({
    tenantId: actor.tenantId,
    actorId: actor.userId,
    actorName: actor.name,
    actorEmail: actor.email,
    action: 'COMPANY_CREATED',
    entityType: 'COMPANY',
    entityId: company.id,
    details: { name: company.name, city: company.city, priority: company.priority },
  })

  revalidatePath('/')
  revalidatePath('/companies')
  revalidatePath('/follow-ups')
  return {
    ...company,
    createdAt: company.createdAt.toISOString(),
    updatedAt: company.updatedAt.toISOString(),
    deletedAt: company.deletedAt?.toISOString() ?? null,
  }
}

export async function updateCompany(
  companyId: string,
  input: {
    name: string
    city: string
    address?: string
    contactPerson?: string
    phone?: string
    priority: 'HIGH' | 'MEDIUM' | 'LOW'
    notes?: string
  },
) {
  if (!validId(companyId) || !input || typeof input !== 'object') throw new Error('Company details are invalid.')
  const actor = await requireWorkspaceActor()
  assertCanPerform(actor, 'companies.update', 'You do not have permission to update companies.')
  await ensureCanAddData(actor.tenantId)
  const name = cleanText(input.name, 160)
  if (name.length < 2) throw new Error('Company name must be between 2 and 160 characters.')
  if (!['HIGH', 'MEDIUM', 'LOW'].includes(input.priority)) throw new Error('Choose a valid company priority.')

  const [company] = await db
    .update(companies)
    .set({
      name,
      city: cleanText(input.city, 120),
      address: cleanText(input.address, 250),
      contactPerson: cleanText(input.contactPerson, 120),
      phone: cleanText(input.phone, 32),
      priority: input.priority,
      notes: cleanText(input.notes, 1000),
      updatedByUserId: actor.userId,
      updatedAt: new Date(),
    })
    .where(and(eq(companies.id, companyId), eq(companies.tenantId, actor.tenantId), isNull(companies.deletedAt)))
    .returning()

  if (!company) throw new Error('Company not found.')

  await logWorkspaceAudit({
    tenantId: actor.tenantId,
    actorId: actor.userId,
    actorName: actor.name,
    actorEmail: actor.email,
    action: 'COMPANY_UPDATED',
    entityType: 'COMPANY',
    entityId: company.id,
    details: { name: company.name, priority: company.priority },
  })

  revalidatePath('/')
  revalidatePath('/companies')
  revalidatePath('/reports')
  return {
    ...company,
    createdAt: company.createdAt.toISOString(),
    updatedAt: company.updatedAt.toISOString(),
    deletedAt: company.deletedAt?.toISOString() ?? null,
  }
}

export async function startVisit(companyId: string) {
  if (!validId(companyId)) throw new Error('Company not found.')
  const actor = await requireWorkspaceActor()
  assertCanPerform(actor, 'visits.create', 'You do not have permission to start visits.')
  const ent = await ensureCanAddData(actor.tenantId)
  const visitPolicy = ent.features.visits_per_month
  if (visitPolicy) {
    if (!visitPolicy.enabled) throw new Error('Visits are locked on your workspace plan.')
    if (visitPolicy.limitValue !== null) {
      const usage = await getMonthlyUsage(actor.tenantId)
      if (usage.visitsThisMonth >= visitPolicy.limitValue) {
        throw new Error(`Monthly visit limit reached (${usage.visitsThisMonth}/${visitPolicy.limitValue}). Upgrade your plan to continue.`)
      }
    }
  }
  const [company] = await db
    .select({ id: companies.id })
    .from(companies)
    .where(and(eq(companies.id, companyId), eq(companies.tenantId, actor.tenantId), eq(companies.isArchived, false), isNull(companies.deletedAt)))
    .limit(1)
  if (!company) throw new Error('Company not found.')
  const punchIn = new Date()
  const dateIst = getIstDate(punchIn)
  try {
    const record = await db.transaction(async (tx) => {
      const [active] = await tx
        .select({ id: punchRecords.id })
        .from(punchRecords)
        .where(and(eq(punchRecords.userId, actor.userId), eq(punchRecords.status, 'IN_PROGRESS')))
        .limit(1)
      if (active) throw new Error('Punch out of your active visit first.')
      const [previous] = await tx
        .select({ id: punchRecords.id, punchOut: punchRecords.punchOut, breakSeconds: punchRecords.breakSeconds })
        .from(punchRecords)
        .where(and(eq(punchRecords.userId, actor.userId), eq(punchRecords.dateIst, dateIst), eq(punchRecords.status, 'COMPLETED'), isNotNull(punchRecords.punchOut)))
        .orderBy(desc(punchRecords.punchOut))
        .limit(1)
        .for('update')
      if (previous?.punchOut) {
        const idleSeconds = Math.max(0, Math.floor((punchIn.getTime() - previous.punchOut.getTime()) / 1000))
        await tx
          .update(punchRecords)
          .set({ breakSeconds: previous.breakSeconds + idleSeconds })
          .where(and(eq(punchRecords.id, previous.id), eq(punchRecords.userId, actor.userId)))
      }
      const [created] = await tx
        .insert(punchRecords)
        .values({ userId: actor.userId, tenantId: actor.tenantId, companyId: company.id, dateIst, punchIn })
        .returning({
          id: punchRecords.id,
          punchIn: punchRecords.punchIn,
          dateIst: punchRecords.dateIst,
        })
      return created
    })
    const streakDays = await refreshStreak(actor.userId)
    revalidatePath('/')
    revalidatePath('/reports')
    return {
      id: record.id,
      punchIn: record.punchIn.toISOString(),
      dateIst: String(record.dateIst),
      streakDays,
    }
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'code' in error && (error as { code: unknown }).code === '23505') {
      throw new Error('You already have an active visit. Refresh and try again.')
    }
    throw error
  }
}

export async function toggleBreak() {
  const actor = await requireWorkspaceActor()
  assertCanPerform(actor, 'visits.create', 'You do not have permission to track breaks.')
  const [active] = await db
    .select()
    .from(punchRecords)
    .where(and(eq(punchRecords.userId, actor.userId), eq(punchRecords.status, 'IN_PROGRESS')))
    .limit(1)
  if (!active) throw new Error('There is no active visit.')
  const now = new Date()
  if (active.isOnBreak && active.breakStart) {
    const seconds = Math.max(0, Math.floor((now.getTime() - active.breakStart.getTime()) / 1000))
    await db
      .update(punchRecords)
      .set({ isOnBreak: false, breakStart: null, breakSeconds: active.breakSeconds + seconds })
      .where(and(eq(punchRecords.id, active.id), eq(punchRecords.userId, actor.userId)))
  } else {
    await db
      .update(punchRecords)
      .set({ isOnBreak: true, breakStart: now })
      .where(and(eq(punchRecords.id, active.id), eq(punchRecords.userId, actor.userId)))
  }
  revalidatePath('/')
  return { ok: true }
}

export async function finishVisit(
  workNote: string,
  extra?: { detailedNotes?: string; attachmentDataUrl?: string; attachmentName?: string },
) {
  const actor = await requireWorkspaceActor()
  assertCanPerform(actor, 'visits.create', 'You do not have permission to complete visits.')
  if (!noteChoices.has(workNote)) throw new Error('Choose a valid work note.')
  let detailedNotes: string | null = null
  let attachmentDataUrl: string | null = null
  let attachmentName: string | null = null
  if (extra?.detailedNotes || extra?.attachmentDataUrl) {
    assertCanPerform(actor, 'visits.update', 'You do not have permission to add visit notes or photo attachments.')
    await assertFeatureAllowed(actor.tenantId, 'visit_attachments')
    detailedNotes = cleanText(extra.detailedNotes, 1000) || null
    if (extra.attachmentDataUrl) {
      const compressed = await compressIncomingImageDataUrl(extra.attachmentDataUrl, {
        maxDimension: 960,
        targetMaxBytes: 78_000,
      })
      attachmentDataUrl = compressed.dataUrl
      const baseName = cleanText(extra.attachmentName, 110).replace(/\.[a-z0-9]+$/i, '') || 'visit-photo'
      attachmentName = `${baseName}.${compressed.format}`
    }
  }
  const [active] = await db
    .select()
    .from(punchRecords)
    .where(and(eq(punchRecords.userId, actor.userId), eq(punchRecords.status, 'IN_PROGRESS')))
    .limit(1)
  if (!active) throw new Error('There is no active visit.')
  const punchOut = new Date()
  const extraBreak =
    active.isOnBreak && active.breakStart ? Math.max(0, Math.floor((punchOut.getTime() - active.breakStart.getTime()) / 1000)) : 0
  const breakSeconds = active.breakSeconds + extraBreak
  const durationSeconds = Math.max(0, Math.floor((punchOut.getTime() - active.punchIn.getTime()) / 1000) - breakSeconds)
  await db
    .update(punchRecords)
    .set({
      punchOut,
      isOnBreak: false,
      breakStart: null,
      breakSeconds,
      durationSeconds,
      durationMinutes: Math.round(durationSeconds / 60),
      status: 'COMPLETED',
      workNote,
      detailedNotes,
      attachmentDataUrl,
      attachmentName,
    })
    .where(and(eq(punchRecords.id, active.id), eq(punchRecords.userId, actor.userId), eq(punchRecords.status, 'IN_PROGRESS')))
  const streakDays = await refreshStreak(actor.userId)
  revalidatePath('/')
  revalidatePath('/reports')
  return {
    ok: true,
    id: active.id,
    punchOut: punchOut.toISOString(),
    breakSeconds,
    durationSeconds,
    workNote,
    detailedNotes,
    attachmentDataUrl,
    attachmentName,
    streakDays,
  }
}

export async function updateDailyTarget(target: number) {
  const actor = await requireWorkspaceActor()
  await ensureCanAddData(actor.tenantId)
  if (!Number.isInteger(target) || target < 1 || target > 10) throw new Error('Target must be between 1 and 10 visits.')
  await db.update(users).set({ dailyTarget: target, updatedAt: new Date() }).where(eq(users.id, actor.userId))
  revalidatePath('/')
  return { ok: true }
}

export async function archiveCompany(companyId: string, archived: boolean) {
  if (!validId(companyId)) throw new Error('Company not found.')
  if (typeof archived !== 'boolean') throw new Error('Choose a valid archive state.')
  const actor = await requireWorkspaceActor()
  assertCanPerform(actor, 'companies.update', 'You do not have permission to archive or restore companies.')
  await ensureCanAddData(actor.tenantId)
  const [updated] = await db
    .update(companies)
    .set({ isArchived: archived, updatedByUserId: actor.userId, updatedAt: new Date() })
    .where(and(eq(companies.id, companyId), eq(companies.tenantId, actor.tenantId), isNull(companies.deletedAt)))
    .returning({ id: companies.id, name: companies.name })
  if (!updated) throw new Error('Company not found.')
  await logWorkspaceAudit({
    tenantId: actor.tenantId,
    actorId: actor.userId,
    actorName: actor.name,
    actorEmail: actor.email,
    action: archived ? 'COMPANY_ARCHIVED' : 'COMPANY_RESTORED',
    entityType: 'COMPANY',
    entityId: updated.id,
    details: { name: updated.name },
  })
  revalidatePath('/')
  revalidatePath('/companies')
  return { ok: true }
}

export async function softDeleteCompany(companyId: string) {
  if (!validId(companyId)) throw new Error('Company not found.')
  const actor = await requireWorkspaceActor()
  assertCanPerform(actor, 'companies.delete', 'You do not have permission to delete companies.')
  await ensureCanAddData(actor.tenantId)
  const [activeVisit] = await db
    .select({ id: punchRecords.id })
    .from(punchRecords)
    .where(and(eq(punchRecords.tenantId, actor.tenantId), eq(punchRecords.companyId, companyId), eq(punchRecords.status, 'IN_PROGRESS')))
    .limit(1)
  if (activeVisit) {
    throw new Error('A team member currently has an active visit on this company. Punch out first.')
  }
  const [deleted] = await db
    .update(companies)
    .set({
      deletedAt: new Date(),
      deletedByUserId: actor.userId,
      isArchived: true,
      updatedByUserId: actor.userId,
      updatedAt: new Date(),
    })
    .where(and(eq(companies.id, companyId), eq(companies.tenantId, actor.tenantId), isNull(companies.deletedAt)))
    .returning({ id: companies.id, name: companies.name })
  if (!deleted) throw new Error('Company not found.')

  await logWorkspaceAudit({
    tenantId: actor.tenantId,
    actorId: actor.userId,
    actorName: actor.name,
    actorEmail: actor.email,
    action: 'COMPANY_DELETED',
    entityType: 'COMPANY',
    entityId: deleted.id,
    details: { name: deleted.name },
  })
  revalidatePath('/')
  revalidatePath('/companies')
  revalidatePath('/follow-ups')
  revalidatePath('/admin/users')
  return { ok: true, id: deleted.id, name: deleted.name }
}

export async function approveOrRejectVisit(visitId: string, decision: 'APPROVED' | 'REJECTED') {
  if (!validId(visitId)) throw new Error('Visit not found.')
  if (decision !== 'APPROVED' && decision !== 'REJECTED') throw new Error('Invalid decision.')
  const actor = await requireWorkspaceActor()
  assertCanPerform(actor, 'visits.approve', 'You do not have permission to approve or reject visits.')

  const [updated] = await db
    .update(punchRecords)
    .set({
      approvalStatus: decision,
      approvedByUserId: actor.userId,
      approvedAt: new Date(),
    })
    .where(and(eq(punchRecords.id, visitId), eq(punchRecords.tenantId, actor.tenantId)))
    .returning({ id: punchRecords.id, userId: punchRecords.userId })

  if (!updated) throw new Error('Visit not found in your workspace.')

  await logWorkspaceAudit({
    tenantId: actor.tenantId,
    actorId: actor.userId,
    actorName: actor.name,
    actorEmail: actor.email,
    action: decision === 'APPROVED' ? 'VISIT_APPROVED' : 'VISIT_REJECTED',
    entityType: 'VISIT',
    entityId: updated.id,
    details: { targetUserId: updated.userId, decision },
  })
  revalidatePath('/reports')
  revalidatePath('/team')
  return { ok: true, approvalStatus: decision }
}

export async function deleteVisitRecord(visitId: string) {
  if (!validId(visitId)) throw new Error('Visit not found.')
  const actor = await requireWorkspaceActor()
  assertCanPerform(actor, 'visits.delete', 'You do not have permission to delete visits.')
  const canDeleteAny = actor.isParent || canPerform(actor, 'reports.view_team')

  const [deleted] = await db
    .delete(punchRecords)
    .where(
      canDeleteAny
        ? and(eq(punchRecords.id, visitId), eq(punchRecords.tenantId, actor.tenantId))
        : and(eq(punchRecords.id, visitId), eq(punchRecords.tenantId, actor.tenantId), eq(punchRecords.userId, actor.userId)),
    )
    .returning({ id: punchRecords.id })
  if (!deleted) throw new Error('Visit not found or not permitted.')

  await logWorkspaceAudit({
    tenantId: actor.tenantId,
    actorId: actor.userId,
    actorName: actor.name,
    actorEmail: actor.email,
    action: 'VISIT_DELETED',
    entityType: 'VISIT',
    entityId: deleted.id,
  })
  revalidatePath('/')
  revalidatePath('/reports')
  return { ok: true }
}
