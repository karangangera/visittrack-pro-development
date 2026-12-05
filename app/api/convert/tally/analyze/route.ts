import { NextRequest, NextResponse } from 'next/server'
import { analyzeDocumentsForTally, UploadedDocInput } from '@/lib/tally/pipeline'
import { TallyTemplateFormatMode } from '@/lib/tally/types'
import { assertFeatureAllowed, getMonthlyUsage, getSettingNumber } from '@/lib/plans'
import { canPerform, getWorkspaceActor } from '@/lib/tenant-auth'

export const dynamic = 'force-dynamic'
export const maxDuration = 120

export async function POST(request: NextRequest) {
  const actor = await getWorkspaceActor()
  if (!actor) {
    return NextResponse.json({ error: 'Please sign in to continue.' }, { status: 401 })
  }
  if (!actor.isParent && (!actor.pages.has('convert') || !canPerform(actor, 'convert.use'))) {
    return NextResponse.json({ error: 'Permission denied: your team role does not allow Convert to Excel.' }, { status: 403 })
  }

  let policy
  try {
    const allowed = await assertFeatureAllowed(actor.userId, 'doc_to_excel_per_month')
    policy = allowed.policy
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Upgrade required for Tally Excel Conversion.', upgradeRequired: true },
      { status: 403 },
    )
  }

  const usage = await getMonthlyUsage(actor.userId)
  if (policy.limitValue !== null && usage.conversionsThisMonth >= policy.limitValue) {
    return NextResponse.json(
      {
        error: `Monthly conversion quota reached (${usage.conversionsThisMonth} of ${policy.limitValue} used this month).`,
        quotaExceeded: true,
        used: usage.conversionsThisMonth,
        limit: policy.limitValue,
      },
      { status: 403 },
    )
  }

  let formData: FormData
  try {
    formData = await request.formData()
  } catch {
    return NextResponse.json({ error: 'Invalid upload request.' }, { status: 400 })
  }

  const maxMb = await getSettingNumber('max_upload_mb', 10)
  const maxBytes = maxMb * 1024 * 1024
  const uploaded = [...formData.getAll('files'), formData.get('file')].filter(
    (entry): entry is File => entry instanceof File,
  )

  if (uploaded.length === 0) {
    return NextResponse.json({ error: 'Please upload at least one accounting document.' }, { status: 400 })
  }
  if (uploaded.length > 60) {
    return NextResponse.json({ error: 'Batch size limit is 60 files per analysis.' }, { status: 400 })
  }

  for (const f of uploaded) {
    if (f.size > maxBytes) {
      return NextResponse.json(
        { error: `File "${f.name}" exceeds the ${maxMb} MB per-file maximum limit.` },
        { status: 413 },
      )
    }
  }

  const workspaceCompanyName = String(formData.get('companyName') || actor.companyName || '').trim()
  const templateFormatMode: TallyTemplateFormatMode =
    String(formData.get('templateFormatMode') || '') === 'MULTI_COLUMN_SALES'
      ? 'MULTI_COLUMN_SALES'
      : 'DEFAULT_TEMPLATE'

  let inputs: UploadedDocInput[] = []
  try {
    inputs = await Promise.all(
      uploaded.map(async (f) => ({
        name: f.name,
        size: f.size,
        buffer: Buffer.from(await f.arrayBuffer()),
      })),
    )

    const result = await Promise.race([
      analyzeDocumentsForTally({
        files: inputs,
        tenantId: actor.tenantId,
        workspaceCompanyName,
        templateFormatMode,
      }),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Document analysis timed out. Please upload a smaller batch.')), 90_000),
      ),
    ])

    return NextResponse.json(result, {
      headers: { 'Cache-Control': 'no-store' },
    })
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : 'Failed to analyze uploaded documents.' },
      { status: 422 },
    )
  } finally {
    // Discard in-memory file buffers immediately (strict privacy)
    inputs.forEach((i) => {
      i.buffer = Buffer.alloc(0)
    })
    inputs = []
  }
}
