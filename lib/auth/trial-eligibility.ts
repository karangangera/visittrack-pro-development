import { createHmac } from 'node:crypto'
import { eq, or, sql } from 'drizzle-orm'
import { trialEligibility } from '@/lib/db/schema'
import type { DbExecutor } from '@/lib/auth/accounts'

function hmacSecret(): string {
  return process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET || 'trackzy-trial-eligibility-fallback-key'
}

export function hashTrialIdentity(kind: 'email' | 'google', rawValue: string): string {
  const normalized = kind === 'email' ? rawValue.trim().toLowerCase() : rawValue.trim()
  return createHmac('sha256', hmacSecret()).update(`${kind}:${normalized}`).digest('hex')
}

export function buildDeletedAccountRef(userId: string): string {
  return `del_${createHmac('sha256', hmacSecret()).update(`account:${userId}`).digest('hex').slice(0, 20)}`
}

export async function hasConsumedTrial(
  executor: DbExecutor,
  input: { email: string; googleSub?: string | null },
): Promise<boolean> {
  const emailHash = hashTrialIdentity('email', input.email)
  const googleSubHash = input.googleSub ? hashTrialIdentity('google', input.googleSub) : null

  const condition = googleSubHash
    ? or(eq(trialEligibility.emailHash, emailHash), eq(trialEligibility.googleSubHash, googleSubHash))
    : eq(trialEligibility.emailHash, emailHash)

  const rows = await executor
    .select({
      id: trialEligibility.id,
      trialConsumedAt: trialEligibility.trialConsumedAt,
    })
    .from(trialEligibility)
    .where(condition)
    .limit(2)

  return rows.some((row) => row.trialConsumedAt !== null)
}

export async function recordTrialGranted(
  executor: DbExecutor,
  input: { email: string; googleSub?: string | null; now?: Date },
): Promise<void> {
  const now = input.now ?? new Date()
  const emailHash = hashTrialIdentity('email', input.email)
  const googleSubHash = input.googleSub ? hashTrialIdentity('google', input.googleSub) : null

  const [existing] = await executor
    .select()
    .from(trialEligibility)
    .where(eq(trialEligibility.emailHash, emailHash))
    .limit(1)

  if (existing) {
    await executor
      .update(trialEligibility)
      .set({
        googleSubHash: existing.googleSubHash ?? googleSubHash,
        trialConsumedAt: existing.trialConsumedAt ?? now,
        updatedAt: now,
      })
      .where(eq(trialEligibility.id, existing.id))
    return
  }

  await executor
    .insert(trialEligibility)
    .values({
      emailHash,
      googleSubHash,
      trialConsumedAt: now,
      deletionCount: 0,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing()
}

export async function recordAccountDeletionEligibility(
  executor: DbExecutor,
  input: {
    email: string
    googleSub?: string | null
    hadPersonalTrial: boolean
    scope: 'PARENT' | 'TEAM_MEMBER'
    now?: Date
  },
): Promise<void> {
  const now = input.now ?? new Date()
  const emailHash = hashTrialIdentity('email', input.email)
  const googleSubHash = input.googleSub ? hashTrialIdentity('google', input.googleSub) : null

  const [existing] = await executor
    .select()
    .from(trialEligibility)
    .where(eq(trialEligibility.emailHash, emailHash))
    .limit(1)

  if (existing) {
    await executor
      .update(trialEligibility)
      .set({
        googleSubHash: existing.googleSubHash ?? googleSubHash,
        trialConsumedAt: existing.trialConsumedAt ?? (input.hadPersonalTrial ? now : null),
        deletionCount: sql`${trialEligibility.deletionCount} + 1`,
        lastDeletedAt: now,
        lastDeletedScope: input.scope,
        updatedAt: now,
      })
      .where(eq(trialEligibility.id, existing.id))
    return
  }

  await executor
    .insert(trialEligibility)
    .values({
      emailHash,
      googleSubHash,
      trialConsumedAt: input.hadPersonalTrial ? now : null,
      deletionCount: 1,
      lastDeletedAt: now,
      lastDeletedScope: input.scope,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: trialEligibility.emailHash,
      set: {
        googleSubHash: googleSubHash ?? undefined,
        trialConsumedAt: input.hadPersonalTrial ? sql`coalesce(${trialEligibility.trialConsumedAt}, ${now})` : undefined,
        deletionCount: sql`${trialEligibility.deletionCount} + 1`,
        lastDeletedAt: now,
        lastDeletedScope: input.scope,
        updatedAt: now,
      },
    })
}
