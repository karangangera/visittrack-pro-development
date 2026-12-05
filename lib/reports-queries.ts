import { and, asc, desc, eq, gte, isNull, lte, or, sql } from 'drizzle-orm'
import { db } from '@/lib/db'
import { companies, punchRecords, users } from '@/lib/db/schema'
import { getIstDate } from '@/lib/queries'

export const LIMITED_EXCEL_EXPORT_ROWS = 50

export type ReportPreset = 'today' | 'yesterday' | 'last7' | 'thisMonth' | 'lastMonth' | 'custom'
export type ReportSortField =
  | 'dateIst'
  | 'companyName'
  | 'memberName'
  | 'punchIn'
  | 'punchOut'
  | 'durationSeconds'
  | 'breakSeconds'
  | 'status'
  | 'workNote'

export function resolvePresetRange(preset: ReportPreset, todayIst: string, customFrom?: string, customTo?: string) {
  const base = new Date(`${todayIst}T12:00:00+05:30`)
  const fmtDate = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(d)

  if (preset === 'today') return { from: todayIst, to: todayIst }
  if (preset === 'yesterday') {
    const y = new Date(base)
    y.setDate(y.getDate() - 1)
    const d = fmtDate(y)
    return { from: d, to: d }
  }
  if (preset === 'last7') {
    const s = new Date(base)
    s.setDate(s.getDate() - 6)
    return { from: fmtDate(s), to: todayIst }
  }
  if (preset === 'thisMonth') {
    return { from: `${todayIst.slice(0, 7)}-01`, to: todayIst }
  }
  if (preset === 'lastMonth') {
    const [yearStr, monthStr] = todayIst.slice(0, 7).split('-')
    const year = Number(yearStr)
    const month = Number(monthStr)
    const prevMonthEnd = new Date(Date.UTC(year, month - 1, 0, 12, 0, 0))
    const prevMonthStart = new Date(Date.UTC(prevMonthEnd.getUTCFullYear(), prevMonthEnd.getUTCMonth(), 1, 12, 0, 0))
    return {
      from: prevMonthStart.toISOString().slice(0, 10),
      to: prevMonthEnd.toISOString().slice(0, 10),
    }
  }

  const validFrom = customFrom && /^\d{4}-\d{2}-\d{2}$/.test(customFrom) ? customFrom : todayIst
  const validTo = customTo && /^\d{4}-\d{2}-\d{2}$/.test(customTo) ? customTo : validFrom
  return validFrom <= validTo ? { from: validFrom, to: validTo } : { from: validTo, to: validFrom }
}

export async function getTeamReportMembers(tenantId: string) {
  const rows = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      teamOwnerId: users.teamOwnerId,
    })
    .from(users)
    .where(and(or(eq(users.id, tenantId), eq(users.teamOwnerId, tenantId)), isNull(users.deletedAt)))
    .orderBy(asc(users.name))

  return rows.map((r) => ({
    id: r.id,
    name: r.name,
    email: r.email,
    isOwner: r.teamOwnerId === null,
  }))
}

export async function queryUserReports(params: {
  userId: string
  tenantId?: string
  allowedTeamView?: boolean
  memberFilter?: string
  from: string
  to: string
  sortBy?: ReportSortField
  sortDir?: 'asc' | 'desc'
  page?: number
  pageSize?: number
  limitDays?: number | null
}) {
  const today = getIstDate()
  let effectiveFrom = params.from
  if (params.limitDays && params.limitDays > 0) {
    const minDate = new Date(`${today}T12:00:00+05:30`)
    minDate.setDate(minDate.getDate() - (params.limitDays - 1))
    const minIst = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(minDate)
    if (effectiveFrom < minIst) effectiveFrom = minIst
  }

  const tenantId = params.tenantId || params.userId
  const filterVal = params.memberFilter?.trim() || 'ALL'
  const validUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(filterVal)

  let scopeClause = and(eq(punchRecords.tenantId, tenantId), eq(punchRecords.userId, params.userId))
  if (params.allowedTeamView) {
    if (filterVal === 'SELF') {
      scopeClause = and(eq(punchRecords.tenantId, tenantId), eq(punchRecords.userId, params.userId))
    } else if (validUuid) {
      scopeClause = and(eq(punchRecords.tenantId, tenantId), eq(punchRecords.userId, filterVal))
    } else {
      scopeClause = eq(punchRecords.tenantId, tenantId)
    }
  }

  const whereClause = and(
    scopeClause,
    gte(punchRecords.dateIst, effectiveFrom),
    lte(punchRecords.dateIst, params.to),
  )

  const dir = params.sortDir === 'asc' ? asc : desc
  const sortExpr = (() => {
    switch (params.sortBy) {
      case 'companyName':
        return dir(companies.name)
      case 'memberName':
        return dir(users.name)
      case 'dateIst':
        return dir(punchRecords.dateIst)
      case 'punchOut':
        return dir(punchRecords.punchOut)
      case 'durationSeconds':
        return dir(punchRecords.durationSeconds)
      case 'breakSeconds':
        return dir(punchRecords.breakSeconds)
      case 'status':
        return dir(punchRecords.status)
      case 'workNote':
        return dir(punchRecords.workNote)
      case 'punchIn':
      default:
        return dir(punchRecords.punchIn)
    }
  })()

  const page = Math.max(1, params.page ?? 1)
  const pageSize = Math.min(200, Math.max(1, params.pageSize ?? 5))
  const offset = (page - 1) * pageSize

  const [rows, [agg]] = await Promise.all([
    db
      .select({
        id: punchRecords.id,
        userId: punchRecords.userId,
        memberName: users.name,
        memberEmail: users.email,
        companyId: punchRecords.companyId,
        companyName: companies.name,
        companyPriority: companies.priority,
        dateIst: punchRecords.dateIst,
        punchIn: punchRecords.punchIn,
        punchOut: punchRecords.punchOut,
        isOnBreak: punchRecords.isOnBreak,
        breakStart: punchRecords.breakStart,
        breakSeconds: punchRecords.breakSeconds,
        durationSeconds: punchRecords.durationSeconds,
        status: punchRecords.status,
        approvalStatus: punchRecords.approvalStatus,
        workNote: punchRecords.workNote,
        detailedNotes: punchRecords.detailedNotes,
        attachmentDataUrl: punchRecords.attachmentDataUrl,
        attachmentName: punchRecords.attachmentName,
      })
      .from(punchRecords)
      .innerJoin(companies, eq(punchRecords.companyId, companies.id))
      .innerJoin(users, eq(punchRecords.userId, users.id))
      .where(whereClause)
      .orderBy(sortExpr, desc(punchRecords.punchIn))
      .limit(pageSize)
      .offset(offset),
    db
      .select({
        totalCount: sql<number>`count(*)::int`,
        completedVisits: sql<number>`count(*) filter (where ${punchRecords.status} = 'COMPLETED')::int`,
        totalWorkSeconds: sql<number>`coalesce(sum(${punchRecords.durationSeconds}), 0)::int`,
        totalBreakSeconds: sql<number>`coalesce(sum(${punchRecords.breakSeconds}), 0)::int`,
        highPriorityVisits: sql<number>`count(*) filter (where ${companies.priority} = 'HIGH')::int`,
      })
      .from(punchRecords)
      .innerJoin(companies, eq(punchRecords.companyId, companies.id))
      .where(whereClause),
  ])

  const now = new Date()
  const serialized = rows.map((row) => {
    let liveDuration = row.durationSeconds
    let liveBreak = row.breakSeconds
    if (row.status === 'IN_PROGRESS') {
      const currentBreak =
        row.isOnBreak && row.breakStart
          ? Math.max(0, Math.floor((now.getTime() - row.breakStart.getTime()) / 1000))
          : 0
      liveBreak = row.breakSeconds + currentBreak
      liveDuration = Math.max(0, Math.floor((now.getTime() - row.punchIn.getTime()) / 1000) - liveBreak)
    }
    return {
      id: row.id,
      userId: row.userId,
      memberName: row.memberName,
      memberEmail: row.memberEmail,
      companyId: row.companyId,
      companyName: row.companyName,
      companyPriority: row.companyPriority,
      dateIst: String(row.dateIst),
      punchIn: row.punchIn.toISOString(),
      punchOut: row.punchOut?.toISOString() ?? null,
      breakSeconds: liveBreak,
      durationSeconds: liveDuration,
      status: row.status,
      approvalStatus: row.approvalStatus,
      workNote: row.workNote,
      detailedNotes: row.detailedNotes,
      attachmentDataUrl: row.attachmentDataUrl,
      attachmentName: row.attachmentName,
    }
  })

  const totalCount = agg?.totalCount ?? 0
  const highPriorityVisits = agg?.highPriorityVisits ?? 0
  const highPriorityRatio = totalCount ? Math.round((highPriorityVisits / totalCount) * 100) : 0

  return {
    from: effectiveFrom,
    to: params.to,
    rows: serialized,
    totalCount,
    page,
    pageSize,
    pageCount: Math.max(1, Math.ceil(totalCount / pageSize)),
    summary: {
      totalCount,
      completedVisits: agg?.completedVisits ?? 0,
      totalWorkSeconds: agg?.totalWorkSeconds ?? 0,
      totalBreakSeconds: agg?.totalBreakSeconds ?? 0,
      highPriorityVisits,
      highPriorityRatio,
    },
  }
}
