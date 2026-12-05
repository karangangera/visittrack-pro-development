import { and, eq } from 'drizzle-orm'
import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { tallyLedgerMappings } from '@/lib/db/schema'
import { loadTenantTallyMemory } from '@/lib/tally/ledger-mapper'
import { getWorkspaceActor } from '@/lib/tenant-auth'

export const dynamic = 'force-dynamic'

export async function GET() {
  const actor = await getWorkspaceActor()
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const memory = await loadTenantTallyMemory(actor.tenantId)
  return NextResponse.json({ ok: true, mappings: memory.mappings })
}

export async function DELETE(request: NextRequest) {
  const actor = await getWorkspaceActor()
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const id = request.nextUrl.searchParams.get('id') || ''
  if (!id) return NextResponse.json({ error: 'Mapping ID required.' }, { status: 400 })

  await db
    .delete(tallyLedgerMappings)
    .where(and(eq(tallyLedgerMappings.id, id), eq(tallyLedgerMappings.tenantId, actor.tenantId)))

  return NextResponse.json({ ok: true })
}
