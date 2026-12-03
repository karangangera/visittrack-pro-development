import { eq } from 'drizzle-orm'
import { db } from '@/lib/db'
import { rateLimits } from '@/lib/db/schema'

export async function consumeRateLimit(
  key: string,
  maxAttempts: number,
  windowMs: number,
): Promise<{ allowed: boolean; remaining: number; retryAfterSeconds: number }> {
  const now = new Date()
  const [existing] = await db.select().from(rateLimits).where(eq(rateLimits.key, key)).limit(1)

  if (!existing || existing.resetAt <= now) {
    const resetAt = new Date(now.getTime() + windowMs)
    await db
      .insert(rateLimits)
      .values({ key, count: 1, resetAt })
      .onConflictDoUpdate({
        target: rateLimits.key,
        set: { count: 1, resetAt },
      })
    return { allowed: true, remaining: Math.max(0, maxAttempts - 1), retryAfterSeconds: 0 }
  }

  if (existing.count >= maxAttempts) {
    const retryAfterSeconds = Math.max(1, Math.ceil((existing.resetAt.getTime() - now.getTime()) / 1000))
    return { allowed: false, remaining: 0, retryAfterSeconds }
  }

  const nextCount = existing.count + 1
  await db.update(rateLimits).set({ count: nextCount }).where(eq(rateLimits.key, key))
  return {
    allowed: true,
    remaining: Math.max(0, maxAttempts - nextCount),
    retryAfterSeconds: 0,
  }
}
