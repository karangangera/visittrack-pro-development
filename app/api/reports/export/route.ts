import { NextRequest, NextResponse } from 'next/server'
import { buildWorkbookBuffer } from '@/lib/excel'
import { getUserEntitlements } from '@/lib/plans'
import { getIstDate } from '@/lib/queries'
import {
  LIMITED_EXCEL_EXPORT_ROWS,
  queryUserReports,
  ReportPreset,
  ReportSortField,
  resolvePresetRange,
} from '@/lib/reports-queries'
import { canPerform, getWorkspaceActor } from '@/lib/tenant-auth'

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
  const actor = await getWorkspaceActor()
  if (!actor) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  if (
    !actor.isParent &&
    (!actor.pages.has('reports') || !canPerform(actor, 'reports.export'))
  ) {
    return NextResponse.json({ error: 'Permission denied: Excel export disabled for your role.' }, { status: 403 })
  }

  const entitlements = await getUserEntitlements(actor.tenantId)
  const excelPolicy = entitlements.features.excel_export
  if (entitlements.isExpired || !excelPolicy?.enabled) {
    return NextResponse.json({ error: 'Excel export requires an active plan. Please upgrade.' }, { status: 403 })
  }
  const historyLimitDays = entitlements.features.report_history_days?.limitValue ?? null
  const maxRows = excelPolicy.tierValue === 'LIMITED' ? LIMITED_EXCEL_EXPORT_ROWS : 5000

  const sp = request.nextUrl.searchParams
  const today = getIstDate()
  const preset = (sp.get('preset') || 'today') as ReportPreset
  const { from, to } = resolvePresetRange(preset, today, sp.get('from') ?? undefined, sp.get('to') ?? undefined)
  const sortBy = (sp.get('sortBy') || 'punchIn') as ReportSortField
  const sortDir = sp.get('sortDir') === 'asc' ? 'asc' : 'desc'
  const canViewTeam = actor.isParent || canPerform(actor, 'reports.view_team')
  const memberFilter = canViewTeam ? (sp.get('memberId') || 'ALL') : 'SELF'

  const report = await queryUserReports({
    userId: actor.userId,
    tenantId: actor.tenantId,
    allowedTeamView: canViewTeam,
    memberFilter,
    from,
    to,
    sortBy,
    sortDir,
    page: 1,
    pageSize: maxRows,
    limitDays: historyLimitDays,
  })

  const customBranding = entitlements.features.custom_branding_exports?.enabled
    ? { companyName: actor.companyName || actor.name, subtitle: 'Field Activity Report' }
    : undefined

  const buffer = await buildWorkbookBuffer([
    {
      name: 'Visits Report',
      columns: [
        { header: 'Date (IST)', key: 'dateIst', width: 14 },
        { header: 'Representative', key: 'memberName', width: 22 },
        { header: 'Company', key: 'companyName', width: 28 },
        { header: 'Priority', key: 'companyPriority', width: 12 },
        { header: 'Punch In (IST)', key: 'punchIn', width: 16 },
        { header: 'Punch Out (IST)', key: 'punchOut', width: 16 },
        { header: 'Work Time (HH:MM:SS)', key: 'workTime', width: 20 },
        { header: 'Break Time (HH:MM:SS)', key: 'breakTime', width: 20 },
        { header: 'Status', key: 'status', width: 14 },
        { header: 'Approval', key: 'approvalStatus', width: 13 },
        { header: 'Work Note', key: 'workNote', width: 28 },
      ],
      rows: report.rows.map((row) => ({
        dateIst: row.dateIst,
        memberName: row.memberName,
        companyName: row.companyName,
        companyPriority: row.companyPriority,
        punchIn: fmtTimeIst(row.punchIn),
        punchOut: fmtTimeIst(row.punchOut),
        workTime: fmtDuration(row.durationSeconds),
        breakTime: fmtDuration(row.breakSeconds),
        status: row.status === 'COMPLETED' ? 'Completed' : 'In progress',
        approvalStatus: row.approvalStatus,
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
        { metric: 'Requested By', value: actor.name },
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

  const filename = `trackzysoft-report-${report.from}-to-${report.to}.xlsx`
  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'no-store, no-cache, must-revalidate, private',
    },
  })
}
