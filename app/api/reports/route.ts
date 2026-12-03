import { NextRequest, NextResponse } from 'next/server'
import { getUserEntitlements } from '@/lib/plans'
import { getIstDate } from '@/lib/queries'
import { queryUserReports, ReportPreset, ReportSortField, resolvePresetRange } from '@/lib/reports-queries'
import { canPerform, getWorkspaceActor } from '@/lib/tenant-auth'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const actor = await getWorkspaceActor()
  if (!actor) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  if (!actor.isParent && (!actor.pages.has('reports') || (!canPerform(actor, 'reports.view_own') && !canPerform(actor, 'reports.view_team')))) {
    return NextResponse.json({ error: 'Permission denied: reports access disabled.' }, { status: 403 })
  }

  const sp = request.nextUrl.searchParams
  const today = getIstDate()
  const preset = (sp.get('preset') || 'today') as ReportPreset
  const { from, to } = resolvePresetRange(preset, today, sp.get('from') ?? undefined, sp.get('to') ?? undefined)
  const sortBy = (sp.get('sortBy') || 'punchIn') as ReportSortField
  const sortDir = sp.get('sortDir') === 'asc' ? 'asc' : 'desc'
  const page = Number(sp.get('page') || 1)
  const pageSize = Number(sp.get('pageSize') || 10)
  const canViewTeam = actor.isParent || canPerform(actor, 'reports.view_team')
  const memberFilter = canViewTeam ? (sp.get('memberId') || 'ALL') : 'SELF'

  const entitlements = await getUserEntitlements(actor.tenantId)
  const historyLimitDays = entitlements.features.report_history_days?.limitValue ?? null

  const data = await queryUserReports({
    userId: actor.userId,
    tenantId: actor.tenantId,
    allowedTeamView: canViewTeam,
    memberFilter,
    from,
    to,
    sortBy,
    sortDir,
    page: Number.isFinite(page) ? page : 1,
    pageSize: Number.isFinite(pageSize) ? pageSize : 10,
    limitDays: historyLimitDays,
  })

  return NextResponse.json(data, {
    headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate, private' },
  })
}
