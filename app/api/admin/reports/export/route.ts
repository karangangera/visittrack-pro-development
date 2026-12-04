import { NextRequest, NextResponse } from 'next/server'
import { getAdminReportsData } from '@/lib/admin-portal-queries'
import { requireAdminActor } from '@/lib/admin-rbac'
import { buildWorkbookBuffer } from '@/lib/excel'
import { getIstDate } from '@/lib/queries'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  try {
    await requireAdminActor('reports.view')
  } catch (err) {
    const msg = err instanceof Error ? err.message : ''
    return NextResponse.json({ error: msg }, { status: msg === 'UNAUTHENTICATED' ? 401 : 403 })
  }

  const sp = request.nextUrl.searchParams
  const today = getIstDate()
  const monthStart = `${today.slice(0, 7)}-01`
  const from = sp.get('from') && /^\d{4}-\d{2}-\d{2}$/.test(sp.get('from')!) ? sp.get('from')! : monthStart
  const to = sp.get('to') && /^\d{4}-\d{2}-\d{2}$/.test(sp.get('to')!) ? sp.get('to')! : today

  const report = await getAdminReportsData(from <= to ? from : to, from <= to ? to : from)

  const buffer = await buildWorkbookBuffer([
    {
      name: 'Platform Summary',
      columns: [
        { header: 'Metric', key: 'metric', width: 32 },
        { header: 'Value', key: 'value', width: 24 },
      ],
      rows: [
        { metric: 'Report From (IST)', value: report.from },
        { metric: 'Report To (IST)', value: report.to },
        { metric: 'New Signups', value: report.signups },
        { metric: 'Paid Transactions', value: report.paymentsCount },
        { metric: 'Revenue (INR)', value: report.revenueInr },
        { metric: 'Trial-to-Paid Conversion (%)', value: report.trialToPaidPct },
        { metric: 'Churn / Auto-Renew Off (%)', value: report.churnRatePct },
        { metric: 'Total Doc-to-Excel Conversions', value: report.conversionsTotal },
        { metric: 'Successful Conversions', value: report.conversionsSuccess },
      ],
    },
    {
      name: 'Plan Distribution',
      columns: [
        { header: 'Plan Code', key: 'planCode', width: 16 },
        { header: 'Plan Name', key: 'planName', width: 22 },
        { header: 'Subscribers', key: 'total', width: 16, numFmt: '#,##0' },
      ],
      rows: report.planDistribution,
    },
  ])

  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="trackzysoft-admin-report-${report.from}-to-${report.to}.xlsx"`,
      'Cache-Control': 'no-store',
    },
  })
}
