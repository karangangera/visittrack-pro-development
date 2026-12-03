import { NextRequest, NextResponse } from 'next/server'
import { clearImpersonationCookie, logAdminAudit, requireAdminActor } from '@/lib/admin-rbac'

export async function POST(request: NextRequest) {
  try {
    const actor = await requireAdminActor()
    await clearImpersonationCookie()
    await logAdminAudit({ actor, action: 'IMPERSONATE_STOP' })
  } catch {
    await clearImpersonationCookie()
  }
  const host = request.headers.get('x-forwarded-host') || request.headers.get('host')
  const proto = request.headers.get('x-forwarded-proto') || (request.url.startsWith('https') ? 'https' : 'http')
  const target = host ? `${proto}://${host}/admin/users` : '/admin/users'
  return NextResponse.redirect(target, { status: 303 })
}
