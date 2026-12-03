import { NextRequest, NextResponse } from 'next/server'
import { eq } from 'drizzle-orm'
import { auth } from '@/auth'
import { db } from '@/lib/db'
import { users } from '@/lib/db/schema'
import { getIstDate } from '@/lib/queries'
import { getUserEntitlements } from '@/lib/plans'
import { queryUserReports, ReportPreset, ReportSortField, resolvePresetRange } from '@/lib/reports-queries'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const session = await auth()
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }
  const [user] = await db
    .select({ id: users.id, isActive: users.isActive })
    .from(users)
    .where(eq(users.id, session.user.id))
    .limit(1)
  if (!user?.isActive) {
    return NextResponse.json({ error: 'Account inactive' }, { status: 403 })
  }

  const sp = request.nextUrl.searchParams
  const today = getIstDate()
  const preset = (sp.get('preset') || 'today') as ReportPreset
  const { from, to } = resolvePresetRange(preset, today, sp.get('from') ?? undefined, sp.get('to') ?? undefined)
  const sortBy = (sp.get('sortBy') || 'punchIn') as ReportSortField
  const sortDir = sp.get('sortDir') === 'asc' ? 'asc' : 'desc'
  const page = Number(sp.get('page') || 1)
  const pageSize = Number(sp.get('pageSize') || 10)

  const entitlements = await getUserEntitlements(user.id)
  const historyLimitDays = entitlements.features.report_history_days?.limitValue ?? null

  const data = await queryUserReports({
    userId: user.id,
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
