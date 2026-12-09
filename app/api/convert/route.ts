import { NextRequest, NextResponse } from 'next/server'
import { buildExcelFromExtractedSheets, extractTablesFromBuffer, type ExtractedSheet } from '@/lib/convert-to-excel'
import { db } from '@/lib/db'
import { conversionLogs } from '@/lib/db/schema'
import { assertFeatureAllowed, getMonthlyUsage, getSettingNumber } from '@/lib/plans'
import { canPerform, getWorkspaceActor } from '@/lib/tenant-auth'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
export const maxDuration = 60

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
  const actor = await getWorkspaceActor()
  if (!actor) {
    return NextResponse.json({ error: 'Please sign in to continue.' }, { status: 401 })
  }
  if (!actor.isParent && (!actor.pages.has('convert') || !canPerform(actor, 'convert.use'))) {
    return NextResponse.json({ error: 'Permission denied: your team role does not allow Convert to Excel.' }, { status: 403 })
  }

  let entitlements
  let policy
  try {
    const allowed = await assertFeatureAllowed(actor.userId, 'doc_to_excel_per_month')
    entitlements = allowed.entitlements
    policy = allowed.policy
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Upgrade required for Convert to Excel.', upgradeRequired: true },
      { status: 403 },
    )
  }

  const usage = await getMonthlyUsage(actor.userId)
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

  const contentType = request.headers.get('content-type') || ''
  if (contentType.includes('application/json')) {
    let body: {
      preExtractedSheets?: ExtractedSheet[]
      fileType?: string
      fileSizeBytes?: number
      mode?: string
    }
    try {
      body = await request.json()
    } catch {
      return NextResponse.json({ error: 'Invalid pre-extracted conversion payload.' }, { status: 400 })
    }
    const mode = body.mode === 'preview' ? 'preview' : 'download'
    if (mode === 'download' && !actor.isParent && !canPerform(actor, 'convert.download')) {
      return NextResponse.json({ error: 'Permission denied: your team role allows preview only, not downloading .xlsx files.' }, { status: 403 })
    }
    const sheets = Array.isArray(body.preExtractedSheets) ? body.preExtractedSheets : []
    if (sheets.length === 0 || sheets.length > 50) {
      return NextResponse.json({ error: 'Expected between 1 and 50 extracted sheets.' }, { status: 400 })
    }
    const safeFileType = String(body.fileType || 'PDF').slice(0, 20)
    const safeFileSize = Math.max(0, Number(body.fileSizeBytes) || 0)

    if (mode === 'preview') {
      return NextResponse.json(
        {
          ok: true,
          fileType: safeFileType,
          sheets: sheets.map((s) => ({
            name: s.name,
            headers: s.headers,
            rows: s.rows.map((r) => r.map((c) => (c instanceof Date ? c.toISOString().slice(0, 10) : String(c ?? '')))),
          })),
        },
        { headers: { 'Cache-Control': 'no-store' } },
      )
    }

    const branding = entitlements.features.custom_branding_exports?.enabled
      ? { companyName: actor.companyName || actor.name, subtitle: 'Converted Workbook' }
      : undefined
    const xlsxBuffer = await buildExcelFromExtractedSheets(sheets, branding)

    await db.insert(conversionLogs).values({
      userId: actor.userId,
      fileType: safeFileType,
      fileSizeBytes: safeFileSize,
      status: 'SUCCESS',
      sheetCount: sheets.length,
      durationMs: Date.now() - startedAt,
    })

    return new NextResponse(new Uint8Array(xlsxBuffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': 'attachment; filename="converted-data.xlsx"',
        'Cache-Control': 'no-store, no-cache, must-revalidate, private',
        'X-Conversion-Sheets': String(sheets.length),
      },
    })
  }

  const maxMb = await getSettingNumber('max_upload_mb', 10)
  const maxBytes = maxMb * 1024 * 1024
  const contentLength = Number(request.headers.get('content-length') || 0)
  if (contentLength > maxBytes + 131_072) {
    await db.insert(conversionLogs).values({
      userId: actor.userId,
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
  if (mode === 'download' && !actor.isParent && !canPerform(actor, 'convert.download')) {
    return NextResponse.json({ error: 'Permission denied: your team role allows preview only, not downloading .xlsx files.' }, { status: 403 })
  }

  if (!(file instanceof File)) {
    return NextResponse.json({ error: 'Please select a file to convert.' }, { status: 400 })
  }

  if (file.size > maxBytes) {
    await db.insert(conversionLogs).values({
      userId: actor.userId,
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
      ? { companyName: actor.companyName || actor.name, subtitle: 'Converted Workbook' }
      : undefined
    const xlsxBuffer = await buildExcelFromExtractedSheets(extraction.sheets, branding)

    await db.insert(conversionLogs).values({
      userId: actor.userId,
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
      userId: actor.userId,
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
