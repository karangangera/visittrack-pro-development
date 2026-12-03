import { NextRequest, NextResponse } from 'next/server'
import { eq } from 'drizzle-orm'
import { auth } from '@/auth'
import { buildExcelFromExtractedSheets, ExtractedSheet } from '@/lib/convert-to-excel'
import { db } from '@/lib/db'
import { conversionLogs, users } from '@/lib/db/schema'
import { assertFeatureAllowed, getMonthlyUsage } from '@/lib/plans'

export const dynamic = 'force-dynamic'

export async function POST(request: NextRequest) {
  const startedAt = Date.now()
  const session = await auth()
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Please sign in to continue.' }, { status: 401 })
  }

  const [user] = await db
    .select({ id: users.id, name: users.name, companyName: users.companyName, isActive: users.isActive, deletedAt: users.deletedAt })
    .from(users)
    .where(eq(users.id, session.user.id))
    .limit(1)
  if (!user || !user.isActive || user.deletedAt !== null) {
    return NextResponse.json({ error: 'Account inactive.' }, { status: 403 })
  }

  let entitlements
  let policy
  try {
    const allowed = await assertFeatureAllowed(user.id, 'doc_to_excel_per_month')
    entitlements = allowed.entitlements
    policy = allowed.policy
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Upgrade required.', upgradeRequired: true },
      { status: 403 },
    )
  }

  const usage = await getMonthlyUsage(user.id)
  if (policy.limitValue !== null && usage.conversionsThisMonth >= policy.limitValue) {
    return NextResponse.json(
      { error: `Monthly conversion quota reached (${usage.conversionsThisMonth}/${policy.limitValue}).` },
      { status: 403 },
    )
  }

  let body: { fileType?: string; fileSizeBytes?: number; sheets?: ExtractedSheet[] }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON payload.' }, { status: 400 })
  }

  if (!Array.isArray(body.sheets) || body.sheets.length === 0) {
    return NextResponse.json({ error: 'No table sheets to export.' }, { status: 400 })
  }

  const branding = entitlements.features.custom_branding_exports?.enabled
    ? { companyName: user.companyName || user.name, subtitle: 'Converted Workbook' }
    : undefined

  const buffer = await buildExcelFromExtractedSheets(body.sheets, branding)

  await db.insert(conversionLogs).values({
    userId: user.id,
    fileType: String(body.fileType || 'PREVIEW').slice(0, 20),
    fileSizeBytes: Number(body.fileSizeBytes) || 0,
    status: 'SUCCESS',
    sheetCount: body.sheets.length,
    durationMs: Date.now() - startedAt,
  })

  return new NextResponse(new Uint8Array(buffer), {
    status: 200,
    headers: {
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': 'attachment; filename="converted-data.xlsx"',
      'Cache-Control': 'no-store, no-cache, must-revalidate, private',
    },
  })
}
