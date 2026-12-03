import { NextResponse } from 'next/server'
import { eq } from 'drizzle-orm'
import { auth } from '@/auth'
import { db } from '@/lib/db'
import { subscriptionLogs, subscriptions, users } from '@/lib/db/schema'

export async function POST() {
  const session = await auth()
  if (!session?.user?.id) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const [sub] = await db.select().from(subscriptions).where(eq(subscriptions.userId, session.user.id)).limit(1)
  if (!sub) return NextResponse.json({ error: 'No subscription found.' }, { status: 404 })

  const [user] = await db.select({ email: users.email }).from(users).where(eq(users.id, session.user.id)).limit(1)

  const now = new Date()
  await db.transaction(async (tx) => {
    await tx
      .update(subscriptions)
      .set({ autoRenew: false, cancelledAt: now, updatedAt: now })
      .where(eq(subscriptions.id, sub.id))

    await tx.insert(subscriptionLogs).values({
      userId: session.user.id,
      action: 'AUTO_RENEW_CANCELLED',
      oldExpiry: sub.expiryDate,
      newExpiry: sub.expiryDate,
      adminEmail: user?.email ?? 'user',
      notes: 'User cancelled auto-renewal from Billing page',
    })
  })

  return NextResponse.json({ ok: true })
}
