import { NextResponse } from 'next/server'
import { and, count, desc, eq } from 'drizzle-orm'
import { auth } from '@/auth'
import { db } from '@/lib/db'
import { notifications } from '@/lib/db/schema'

export const dynamic = 'force-dynamic'

export async function GET() {
  const session = await auth()
  if (!session?.user?.id) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  }

  const [unreadRows, [totalRow]] = await Promise.all([
    db
      .select({
        id: notifications.id,
        title: notifications.title,
        body: notifications.body,
        category: notifications.category,
        linkUrl: notifications.linkUrl,
        createdAt: notifications.createdAt,
      })
      .from(notifications)
      .where(and(eq(notifications.userId, session.user.id), eq(notifications.isRead, false)))
      .orderBy(desc(notifications.createdAt))
      .limit(20),
    db
      .select({ total: count() })
      .from(notifications)
      .where(and(eq(notifications.userId, session.user.id), eq(notifications.isRead, false))),
  ])

  return NextResponse.json(
    {
      unreadCount: totalRow?.total ?? 0,
      items: unreadRows.map((n) => ({
        ...n,
        createdAt: n.createdAt.toISOString(),
      })),
    },
    { headers: { 'Cache-Control': 'no-store' } },
  )
}
