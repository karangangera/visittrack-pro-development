import { eq } from 'drizzle-orm'
import { db } from '@/lib/db'
import { plans, subscriptions, users } from '@/lib/db/schema'
import { hasConsumedTrial, recordTrialGranted } from '@/lib/auth/trial-eligibility'
import { getSettingNumber } from '@/lib/plans'

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0]
export type DbExecutor = typeof db | Transaction

export type TrialSettings = { trialDays: number; trialPlanId: string | null }

export type NewAccount = {
  name: string
  email: string
  passwordHash: string
  phone?: string
  googleSub?: string
  emailVerifiedAt: Date
}

export async function loadTrialSettings(): Promise<TrialSettings> {
  const trialDays = await getSettingNumber('default_trial_days', 60)
  const [trialPlan] = await db.select({ id: plans.id }).from(plans).where(eq(plans.code, 'TRIAL')).limit(1)
  return { trialDays, trialPlanId: trialPlan?.id ?? null }
}

export async function insertTrialAccount(executor: DbExecutor, account: NewAccount, trial: TrialSettings) {
  const now = new Date()
  const trialPreviouslyUsed = await hasConsumedTrial(executor, {
    email: account.email,
    googleSub: account.googleSub,
  })
  const grantTrial = !trialPreviouslyUsed

  const [user] = await executor
    .insert(users)
    .values({
      name: account.name,
      email: account.email,
      phone: account.phone ?? '',
      passwordHash: account.passwordHash,
      googleSub: account.googleSub ?? null,
      emailVerifiedAt: account.emailVerifiedAt,
      trialDaysLeft: grantTrial ? trial.trialDays : 0,
    })
    .returning({ id: users.id, name: users.name, email: users.email })

  await executor.insert(subscriptions).values({
    userId: user.id,
    planId: grantTrial ? trial.trialPlanId : null,
    status: grantTrial ? 'TRIAL' : 'EXPIRED',
    billingCycle: grantTrial ? 'TRIAL' : 'NONE',
    autoRenew: false,
    trialStart: now,
    expiryDate: grantTrial ? new Date(now.getTime() + trial.trialDays * 86_400_000) : new Date(0),
  })

  if (grantTrial) {
    await recordTrialGranted(executor, {
      email: account.email,
      googleSub: account.googleSub,
      now,
    })
  }

  return { ...user, trialGranted: grantTrial }
}

export function isUniqueViolation(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && (error as { code: unknown }).code === '23505'
}
