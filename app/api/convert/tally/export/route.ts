import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { conversionLogs } from '@/lib/db/schema'
import { assertFeatureAllowed, getMonthlyUsage } from '@/lib/plans'
import { buildOfficialTallyWorkbook } from '@/lib/tally/excel-generator'
import { persistConfirmedTallyLearnings } from '@/lib/tally/ledger-mapper'
import { revalidateEditedDocuments } from '@/lib/tally/pipeline'
import { AnalyzedDocument, TallyTemplateFormatMode } from '@/lib/tally/types'
import { canPerform, getWorkspaceActor } from '@/lib/tenant-auth'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'
export const maxDuration = 60

export async function POST(request: NextRequest) {
  const startedAt = Date.now()
  const actor = await getWorkspaceActor()
  if (!actor) {
    return NextResponse.json({ error: 'Please sign in to continue.' }, { status: 401 })
  }
  if (!actor.isParent && (!actor.pages.has('convert') || !canPerform(actor, 'convert.download'))) {
    return NextResponse.json(
      { error: 'Permission denied: your team role cannot download converted Tally Excel workbooks.' },
      { status: 403 },
    )
  }

  let policy
  try {
    const allowed = await assertFeatureAllowed(actor.userId, 'doc_to_excel_per_month')
    policy = allowed.policy
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Upgrade required.', upgradeRequired: true },
      { status: 403 },
    )
  }

  const usage = await getMonthlyUsage(actor.userId)
  if (policy.limitValue !== null && usage.conversionsThisMonth >= policy.limitValue) {
    return NextResponse.json(
      { error: `Monthly conversion quota reached (${usage.conversionsThisMonth}/${policy.limitValue}).` },
      { status: 403 },
    )
  }

  let body: {
    documents?: AnalyzedDocument[]
    templateFormatMode?: TallyTemplateFormatMode
    includeCompanionMasters?: boolean
    saveLearnedMappings?: boolean
  }
  try {
    body = await request.json()
  } catch {
    return NextResponse.json({ error: 'Invalid JSON export payload.' }, { status: 400 })
  }

  if (!Array.isArray(body.documents) || body.documents.length === 0) {
    return NextResponse.json({ error: 'No analyzed documents provided for export.' }, { status: 400 })
  }

  const validated = await revalidateEditedDocuments({
    documents: body.documents,
    tenantId: actor.tenantId,
    templateFormatMode: body.templateFormatMode,
  })

  const blockingIssues = validated.flatMap((d) =>
    d.canExportToTally ? d.issues.filter((i) => i.blocking) : [],
  )
  if (blockingIssues.length > 0) {
    return NextResponse.json(
      {
        error: blockingIssues[0].message,
        blockingIssues,
      },
      { status: 422 },
    )
  }

  const exportable = validated.filter((d) => d.canExportToTally)
  if (exportable.length === 0) {
    return NextResponse.json(
      { error: 'None of the selected documents can be mapped cleanly to a TallyPrime template.' },
      { status: 422 },
    )
  }

  try {
    const { buffer, summary } = await buildOfficialTallyWorkbook(exportable, {
      templateFormatMode: body.templateFormatMode,
      includeCompanionMasters: Boolean(body.includeCompanionMasters),
    })

    await persistConfirmedTallyLearnings(
      actor.tenantId,
      actor.userId,
      exportable,
      body.saveLearnedMappings !== false,
    )

    const totalBytes = exportable.reduce((s, d) => s + (d.sourceFileSizeBytes || 0), 0)
    await db.insert(conversionLogs).values({
      userId: actor.userId,
      fileType: exportable.length > 1 ? 'TALLY_BATCH' : exportable[0].sourceFileType || 'TALLY',
      fileSizeBytes: totalBytes,
      status: 'SUCCESS',
      sheetCount: summary.sheetNames.length,
      durationMs: Date.now() - startedAt,
    })

    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': 'attachment; filename="tallyprime-import.xlsx"',
        'Cache-Control': 'no-store, no-cache, must-revalidate, private',
        'X-Tally-Summary': encodeURIComponent(JSON.stringify(summary)),
      },
    })
  } catch (err) {
    const reason = err instanceof Error ? err.message : 'Tally workbook generation failed.'
    await db.insert(conversionLogs).values({
      userId: actor.userId,
      fileType: 'TALLY',
      fileSizeBytes: 0,
      status: 'FAILED',
      sheetCount: 0,
      errorReason: reason.slice(0, 200),
      durationMs: Date.now() - startedAt,
    })
    return NextResponse.json({ error: reason }, { status: 422 })
  }
}
