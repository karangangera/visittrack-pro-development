import { and, desc, eq, isNull } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { companies, followUps, punchRecords } from '@/lib/db/schema'
import { buildWorkbookBuffer } from '@/lib/excel'
import { assertFeatureAllowed } from '@/lib/plans'
import { canPerform, getWorkspaceActor } from '@/lib/tenant-auth'

export const dynamic = 'force-dynamic'

const fmtDuration = (seconds: number) => {
  const s = Math.max(0, Math.floor(seconds))
  return `${String(Math.floor(s / 3600)).padStart(2, '0')}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}

export async function GET() {
  const actor = await getWorkspaceActor()
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  if (!actor.isParent && !canPerform(actor, 'companies.export') && !canPerform(actor, 'reports.export')) {
    return NextResponse.json({ error: 'Permission denied: backup export disabled.' }, { status: 403 })
  }

  try {
    await assertFeatureAllowed(actor.tenantId, 'data_backup_export')
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Pro plan required' }, { status: 403 })
  }

  const canViewTeam = actor.isParent || canPerform(actor, 'reports.view_team')
  const [companyRows, visitRows, followUpRows] = await Promise.all([
    db.select().from(companies).where(and(eq(companies.tenantId, actor.tenantId), isNull(companies.deletedAt))).orderBy(desc(companies.createdAt)),
    db
      .select({
        dateIst: punchRecords.dateIst,
        companyName: companies.name,
        punchIn: punchRecords.punchIn,
        punchOut: punchRecords.punchOut,
        durationSeconds: punchRecords.durationSeconds,
        breakSeconds: punchRecords.breakSeconds,
        status: punchRecords.status,
        workNote: punchRecords.workNote,
        detailedNotes: punchRecords.detailedNotes,
      })
      .from(punchRecords)
      .innerJoin(companies, eq(companies.id, punchRecords.companyId))
      .where(canViewTeam ? eq(punchRecords.tenantId, actor.tenantId) : eq(punchRecords.userId, actor.userId))
      .orderBy(desc(punchRecords.punchIn)),
    db
      .select({
        title: followUps.title,
        companyName: companies.name,
        dueAt: followUps.dueAt,
        status: followUps.status,
        notes: followUps.notes,
      })
      .from(followUps)
      .innerJoin(companies, eq(companies.id, followUps.companyId))
      .where(canViewTeam ? eq(followUps.tenantId, actor.tenantId) : eq(followUps.userId, actor.userId))
      .orderBy(desc(followUps.dueAt)),
  ])

  const buffer = await buildWorkbookBuffer([
    {
      name: 'Companies',
      columns: [
        { header: 'Name', key: 'name', width: 26 },
        { header: 'City', key: 'city', width: 18 },
        { header: 'Priority', key: 'priority', width: 12 },
        { header: 'Contact', key: 'contact', width: 20 },
        { header: 'Phone', key: 'phone', width: 16 },
        { header: 'Archived', key: 'archived', width: 10 },
      ],
      rows: companyRows.map((c) => ({
        name: c.name,
        city: c.city,
        priority: c.priority,
        contact: c.contactPerson ?? '',
        phone: c.phone ?? '',
        archived: c.isArchived ? 'Yes' : 'No',
      })),
    },
    {
      name: 'All Visits',
      columns: [
        { header: 'Date (IST)', key: 'dateIst', width: 14 },
        { header: 'Company', key: 'companyName', width: 26 },
        { header: 'Punch In', key: 'punchIn', width: 22 },
        { header: 'Punch Out', key: 'punchOut', width: 22 },
        { header: 'Work Time (HH:MM:SS)', key: 'workTime', width: 20 },
        { header: 'Break Time (HH:MM:SS)', key: 'breakTime', width: 20 },
        { header: 'Status', key: 'status', width: 14 },
        { header: 'Work Note', key: 'workNote', width: 24 },
        { header: 'Detailed Notes', key: 'detailedNotes', width: 32 },
      ],
      rows: visitRows.map((v) => ({
        dateIst: String(v.dateIst),
        companyName: v.companyName,
        punchIn: v.punchIn.toISOString(),
        punchOut: v.punchOut?.toISOString() ?? '',
        workTime: fmtDuration(v.durationSeconds),
        breakTime: fmtDuration(v.breakSeconds),
        status: v.status,
        workNote: v.workNote ?? '',
        detailedNotes: v.detailedNotes ?? '',
      })),
    },
    {
      name: 'Follow-ups',
      columns: [
        { header: 'Title', key: 'title', width: 26 },
        { header: 'Company', key: 'companyName', width: 24 },
        { header: 'Due At', key: 'dueAt', width: 22 },
        { header: 'Status', key: 'status', width: 14 },
        { header: 'Notes', key: 'notes', width: 30 },
      ],
      rows: followUpRows.map((f) => ({
        title: f.title,
        companyName: f.companyName,
        dueAt: f.dueAt.toISOString(),
        status: f.status,
        notes: f.notes ?? '',
      })),
    },
  ])

  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': 'attachment; filename="trackzysoft-full-backup.xlsx"',
      'Cache-Control': 'no-store',
    },
  })
}
