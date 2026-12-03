import { NextResponse } from 'next/server'
import { auth } from '@/auth'

export const dynamic = 'force-dynamic'

export async function GET() {
  const session = await auth()
  if (!session?.user?.id) {
    return NextResponse.json(
      { valid: false, reason: 'session_invalidated' },
      {
        status: 401,
        headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate, private' },
      },
    )
  }
  return NextResponse.json(
    { valid: true, userId: session.user.id, tenantOwnerId: session.user.tenantOwnerId ?? null },
    { headers: { 'Cache-Control': 'no-store, no-cache, must-revalidate, private' } },
  )
}
