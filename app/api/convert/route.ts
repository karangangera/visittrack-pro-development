import { NextRequest, NextResponse } from 'next/server'
import { eq } from 'drizzle-orm'
import { auth } from '@/auth'
import { buildExcelFromExtractedSheets, extractTablesFromBuffer } from '@/lib/convert-to-excel'
import { db } from '@/lib/db'
import { conversionLogs, users } from '@/lib/db/schema'
import { assertFeatureAllowed, getMonthlyUsage, getSettingNumber } from '@/lib/plans'

export const dynamic = 'force-dynamic'

function inferSafeTypeLabel(filename: string): string {
  const lower = (filename || '').toLowerCase()
  if (lower.endsWith('.pdf')) return 'PDF'
  if (lower.endsWith('.csv') || lower.endsWith('.tsv')) return 'CSV'
  if (lower.endsWith('.docx')) return 'DOCX'
  if (lower.endsWith('.doc')) return 'DOC'
  if (lower.endsWith('.xlsx')) return 'XLSX'
  if (lower.endsWith('.xls')) return 'XLS'
  if (lower.endsWith('.txt')) return 'TXT'
  if (
    lower.endsWith('.jpg') ||
    lower.endsWith('.jpeg') ||
    lower.endsWith('.png') ||
    lower.endsWith('.webp') ||
    lower.endsWith('.bmp') ||
    lower.endsWith('.tif') ||
    lower.endsWith('.tiff') ||
    lower.endsWith('.avif')
  ) {
    return 'IMAGE'
  }
  return 'UNKNOWN'
}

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
      { error: err instanceof Error ? err.message : 'Upgrade required for Convert to Excel.', upgradeRequired: true },
      { status: 403 },
    )
  }

  const usage = await getMonthlyUsage(user.id)
  if (policy.limitValue !== null && usage.conversionsThisMonth >= policy.limitValue) {
    return NextResponse.json(
      {
        error: `Monthly conversion quota reached (${usage.conversionsThisMonth} of ${policy.limitValue} used this month). Upgrade your plan for more conversions.`,
        quotaExceeded: true,
        used: usage.conversionsThisMonth,
        limit: policy.limitValue,
      },
      { status: 403 },
    )
  }

  const maxMb = await getSettingNumber('max_upload_mb', 10)
  const maxBytes = maxMb * 1024 * 1024
  const contentLength = Number(request.headers.get('content-length') || 0)
  if (contentLength > maxBytes + 131_072) {
    await db.insert(conversionLogs).values({
      userId: user.id,
      fileType: 'UNKNOWN',
      fileSizeBytes: contentLength,
      status: 'FAILED',
      sheetCount: 0,
      errorReason: `File exceeds ${maxMb} MB limit`,
      durationMs: Date.now() - startedAt,
    })
    return NextResponse.json({ error: `File size exceeds the ${maxMb} MB maximum limit.` }, { status: 413 })
  }

  let formData: FormData
  try {
    formData = await request.formData()
  } catch {
    return NextResponse.json({ error: 'Invalid upload request.' }, { status: 400 })
  }

  const file = formData.get('file')
  const mode = String(formData.get('mode') || 'download') === 'preview' ? 'preview' : 'download'

  if (!(file instanceof File)) {
    return NextResponse.json({ error: 'Please select a file to convert.' }, { status: 400 })
  }

  if (file.size > maxBytes) {
    await db.insert(conversionLogs).values({
      userId: user.id,
      fileType: inferSafeTypeLabel(file.name),
      fileSizeBytes: file.size,
      status: 'FAILED',
      sheetCount: 0,
      errorReason: `File exceeds ${maxMb} MB limit`,
      durationMs: Date.now() - startedAt,
    })
    return NextResponse.json({ error: `File size exceeds the ${maxMb} MB maximum limit.` }, { status: 413 })
  }

  let buffer: Buffer | null = Buffer.from(await file.arrayBuffer())
  let detectedType = inferSafeTypeLabel(file.name)

  try {
    const extraction = await Promise.race([
      extractTablesFromBuffer(buffer, file.name),
      new Promise<never>((_, reject) => setTimeout(() => reject(new Error('Conversion timed out. Please try a smaller file.')), 45_000)),
    ])
    detectedType = extraction.fileType

    if (mode === 'preview') {
      // Do not consume quota until downloaded; zero file contents saved on server
      return NextResponse.json(
        {
          ok: true,
          fileType: extraction.fileType,
          sheets: extraction.sheets.map((s) => ({
            name: s.name,
            headers: s.headers,
            rows: s.rows.map((r) => r.map((c) => (c instanceof Date ? c.toISOString().slice(0, 10) : String(c ?? '')))),
          })),
        },
        { headers: { 'Cache-Control': 'no-store' } },
      )
    }

    const branding = entitlements.features.custom_branding_exports?.enabled
      ? { companyName: user.companyName || user.name, subtitle: 'Converted Workbook' }
      : undefined
    const xlsxBuffer = await buildExcelFromExtractedSheets(extraction.sheets, branding)

    await db.insert(conversionLogs).values({
      userId: user.id,
      fileType: extraction.fileType,
      fileSizeBytes: file.size,
      status: 'SUCCESS',
      sheetCount: extraction.sheets.length,
      durationMs: Date.now() - startedAt,
    })

    return new NextResponse(new Uint8Array(xlsxBuffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': 'attachment; filename="converted-data.xlsx"',
        'Cache-Control': 'no-store, no-cache, must-revalidate, private',
        'X-Conversion-Sheets': String(extraction.sheets.length),
      },
    })
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'Conversion failed.'
    await db.insert(conversionLogs).values({
      userId: user.id,
      fileType: detectedType,
      fileSizeBytes: file.size,
      status: 'FAILED',
      sheetCount: 0,
      errorReason: reason.slice(0, 200),
      durationMs: Date.now() - startedAt,
    })
    return NextResponse.json({ error: reason }, { status: 422 })
  } finally {
    // Release buffer reference immediately
    buffer = null
  }
}
