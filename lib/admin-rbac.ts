import { createHmac, timingSafeEqual } from 'node:crypto'
import { cookies } from 'next/headers'
import { eq } from 'drizzle-orm'
import { redirect } from 'next/navigation'
import { auth } from '@/auth'
import { db } from '@/lib/db'
import { auditLogs, users } from '@/lib/db/schema'
import { ensurePlatformBootstrapped } from '@/lib/seed-platform'

import { ADMIN_PERMISSIONS, AdminPermission } from '@/lib/admin-permissions'

export { ADMIN_PERMISSIONS }
export type { AdminPermission }

export type AdminActor = {
  id: string
  email: string
  name: string
  role: 'SUPER_ADMIN' | 'SUB_ADMIN'
  mustChangePassword: boolean
  permissions: Set<string>
}

export function parsePermissions(raw: string | null | undefined): string[] {
  if (!raw) return []
  try {
    const arr = JSON.parse(raw)
    return Array.isArray(arr) ? arr.filter((x) => typeof x === 'string') : []
  } catch {
    return []
  }
}

export function hasPermission(actor: AdminActor, perm: AdminPermission): boolean {
  if (actor.role === 'SUPER_ADMIN') return true
  return actor.permissions.has(perm)
}

export async function requireAdminActor(requiredPerm?: AdminPermission): Promise<AdminActor> {
  await ensurePlatformBootstrapped()
  const session = await auth()
  if (!session?.user?.id) {
    throw new Error('UNAUTHENTICATED')
  }
  const [user] = await db.select().from(users).where(eq(users.id, session.user.id)).limit(1)
  if (!user || !user.isActive || user.deletedAt !== null) {
    throw new Error('UNAUTHENTICATED')
  }
  if (user.role !== 'SUPER_ADMIN' && user.role !== 'SUB_ADMIN') {
    throw new Error('FORBIDDEN')
  }
  const actor: AdminActor = {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    mustChangePassword: user.mustChangePassword,
    permissions: new Set(parsePermissions(user.permissionsJson)),
  }
  if (requiredPerm && !hasPermission(actor, requiredPerm)) {
    throw new Error(`FORBIDDEN:${requiredPerm}`)
  }
  return actor
}

export async function requireAdminPage(requiredPerm?: AdminPermission): Promise<AdminActor> {
  let actor: AdminActor
  try {
    actor = await requireAdminActor()
  } catch (err) {
    const msg = err instanceof Error ? err.message : ''
    if (msg === 'UNAUTHENTICATED') redirect('/sign-in')
    redirect('/')
  }
  if (actor.mustChangePassword) {
    redirect('/admin/profile?forcePasswordChange=1')
  }
  if (requiredPerm && !hasPermission(actor, requiredPerm)) {
    redirect('/admin/forbidden')
  }
  return actor
}

export async function logAdminAudit(params: {
  actor: AdminActor
  action: string
  targetType?: string
  targetId?: string
  details?: Record<string, unknown>
}) {
  await db.insert(auditLogs).values({
    actorId: params.actor.id,
    actorEmail: params.actor.email,
    actorRole: params.actor.role,
    action: params.action,
    targetType: params.targetType ?? null,
    targetId: params.targetId ?? null,
    detailsJson: params.details ? JSON.stringify(params.details) : null,
  })
}

const IMPERSONATE_COOKIE = 'vt_impersonate'

function signImpersonation(userId: string): string {
  const secret = process.env.AUTH_SECRET || 'fallback_dev_secret'
  const sig = createHmac('sha256', secret).update(userId).digest('hex')
  return `${userId}.${sig}`
}

export function verifyImpersonationToken(token: string | undefined): string | null {
  if (!token || !token.includes('.')) return null
  const [userId, sig] = token.split('.')
  if (!userId || !sig) return null
  const expected = signImpersonation(userId).split('.')[1]
  const a = Buffer.from(sig, 'utf8')
  const b = Buffer.from(expected, 'utf8')
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null
  return userId
}

export async function setImpersonationCookie(targetUserId: string) {
  const store = await cookies()
  store.set(IMPERSONATE_COOKIE, signImpersonation(targetUserId), {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 3600,
  })
}

export async function clearImpersonationCookie() {
  const store = await cookies()
  store.delete(IMPERSONATE_COOKIE)
}

export async function getImpersonatedUserId(): Promise<string | null> {
  const store = await cookies()
  const raw = store.get(IMPERSONATE_COOKIE)?.value
  return verifyImpersonationToken(raw)
}
