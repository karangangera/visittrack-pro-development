import { NextRequest, NextResponse } from 'next/server'
import { eq } from 'drizzle-orm'
import { auth } from '@/auth'
import { db } from '@/lib/db'
import { users } from '@/lib/db/schema'
import { buildWorkbookBuffer } from '@/lib/excel'
import { getUserEntitlements } from '@/lib/plans'
import { getIstDate } from '@/lib/queries'
import { queryUserReports, ReportPreset, ReportSortField, resolvePresetRange } from '@/lib/reports-queries'

export const dynamic = 'force-dynamic'

const fmtTimeIst = (iso: string | null) =>
  iso
    ? new Intl.DateTimeFormat('en-IN', {
        timeZone: 'Asia/Kolkata',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
      }).format(new Date(iso))
    : '—'

const fmtDuration = (seconds: number) => {
  const s = Math.max(0, Math.floor(seconds))
  return `${String(Math.floor(s / 3600)).padStart(2, '0')}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}

export async function GET(request: NextRequest) {
  const session = await auth()
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const [user] = await db
    .select({ id: users.id, name: users.name, companyName: users.companyName, isActive: users.isActive })
    .from(users)
    .where(eq(users.id, session.user.id))
    .limit(1)
  if (!user?.isActive) {
    return NextResponse.json({ error: 'Account inactive' }, { status: 403 })
  }

  const entitlements = await getUserEntitlements(user.id)
  const excelPolicy = entitlements.features.excel_export
  if (entitlements.isExpired || !excelPolicy?.enabled) {
    return NextResponse.json({ error: 'Excel export requires an active plan. Please upgrade.' }, { status: 403 })
  }
  const historyLimitDays = entitlements.features.report_history_days?.limitValue ?? null
  const maxRows = excelPolicy.tierValue === 'LIMITED' ? 50 : 5000

  const sp = request.nextUrl.searchParams
  const today = getIstDate()
  const preset = (sp.get('preset') || 'today') as ReportPreset
  const { from, to } = resolvePresetRange(preset, today, sp.get('from') ?? undefined, sp.get('to') ?? undefined)
  const sortBy = (sp.get('sortBy') || 'punchIn') as ReportSortField
  const sortDir = sp.get('sortDir') === 'asc' ? 'asc' : 'desc'

  const report = await queryUserReports({
    userId: user.id,
    from,
    to,
    sortBy,
    sortDir,
    page: 1,
    pageSize: maxRows,
    limitDays: historyLimitDays,
  })

  const customBranding = entitlements.features.custom_branding_exports?.enabled
    ? { companyName: user.companyName || user.name, subtitle: 'Field Activity Report' }
    : undefined

  const buffer = await buildWorkbookBuffer([
    {
      name: 'Visits Report',
      columns: [
        { header: 'Date (IST)', key: 'dateIst', width: 14 },
        { header: 'Company', key: 'companyName', width: 28 },
        { header: 'Priority', key: 'companyPriority', width: 12 },
        { header: 'Punch In (IST)', key: 'punchIn', width: 16 },
        { header: 'Punch Out (IST)', key: 'punchOut', width: 16 },
        { header: 'Work Time (HH:MM:SS)', key: 'workTime', width: 20 },
        { header: 'Break Time (HH:MM:SS)', key: 'breakTime', width: 20 },
        { header: 'Status', key: 'status', width: 14 },
        { header: 'Work Note', key: 'workNote', width: 28 },
      ],
      rows: report.rows.map((row) => ({
        dateIst: row.dateIst,
        companyName: row.companyName,
        companyPriority: row.companyPriority,
        punchIn: fmtTimeIst(row.punchIn),
        punchOut: fmtTimeIst(row.punchOut),
        workTime: fmtDuration(row.durationSeconds),
        breakTime: fmtDuration(row.breakSeconds),
        status: row.status === 'COMPLETED' ? 'Completed' : 'In progress',
        workNote: row.workNote ?? '',
      })),
    },
    {
      name: 'Summary',
      columns: [
        { header: 'Metric', key: 'metric', width: 28 },
        { header: 'Value', key: 'value', width: 24 },
      ],
      rows: [
        { metric: 'Representative', value: user.name },
        { metric: 'Date Range', value: `${report.from} to ${report.to}` },
        { metric: 'Total Records', value: report.summary.totalCount },
        { metric: 'Completed Visits', value: report.summary.completedVisits },
        { metric: 'Total Work Time', value: fmtDuration(report.summary.totalWorkSeconds) },
        { metric: 'Total Break Time', value: fmtDuration(report.summary.totalBreakSeconds) },
        { metric: 'High Priority Visits', value: report.summary.highPriorityVisits },
        { metric: 'High Priority Ratio (%)', value: report.summary.highPriorityRatio },
      ],
    },
  ], customBranding)

  const filename = `trackzy-report-${report.from}-to-${report.to}.xlsx`
  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'no-store, no-cache, must-revalidate, private',
    },
  })
}
