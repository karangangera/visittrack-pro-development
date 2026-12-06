import { randomBytes } from 'node:crypto'
import { cookies } from 'next/headers'
import { hash } from 'bcryptjs'
import { eq } from 'drizzle-orm'
import { db } from '@/lib/db'
import { pendingRegistrations, users } from '@/lib/db/schema'
import { normalizeEmail } from '@/lib/auth/email-address'
import { insertTrialAccount, isUniqueViolation, loadTrialSettings } from '@/lib/auth/accounts'
import { purgeLegacySoftDeletedUserIfPresent } from '@/lib/account-deletion'
import { sendWelcomeEmail } from '@/lib/auth/verification'

export const GOOGLE_INTENT_COOKIE = 'trackzy_google_intent'

type GoogleProfile = {
  sub?: unknown
  email?: unknown
  email_verified?: unknown
  name?: unknown
}

// Google is the only trusted source of email ownership here. Accounts are never linked automatically to an existing password account.
export async function resolveGoogleSignIn(profile: GoogleProfile | undefined): Promise<true | string> {
  const subject = typeof profile?.sub === 'string' ? profile.sub : ''
  const email = normalizeEmail(profile?.email)
  const intent = (await cookies()).get(GOOGLE_INTENT_COOKIE)?.value === 'signup' ? 'signup' : 'signin'
  const errorBase = intent === 'signup' ? '/sign-up' : '/sign-in'
  const fail = (code: string) => `${errorBase}?error=${code}`

  if (!subject || !email) return fail('google_failed')
  if (profile?.email_verified !== true) return fail('google_unverified')

  await purgeLegacySoftDeletedUserIfPresent({ email, googleSub: subject })

  const [linked] = await db.select().from(users).where(eq(users.googleSub, subject)).limit(1)
  if (linked) {
    if (!linked.isActive || linked.deletedAt !== null) return fail('account_inactive')
    return true
  }

  const [sameEmail] = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1)
  if (sameEmail) return fail('google_account_exists')
  if (intent === 'signin') return fail('google_no_account')

  const name = typeof profile?.name === 'string' && profile.name.trim() ? profile.name.trim().slice(0, 100) : email.split('@')[0]
  const unusablePasswordHash = await hash(randomBytes(48).toString('base64'), 12)
  const trial = await loadTrialSettings()
  let trialGranted = false
  try {
    await db.transaction(async (tx) => {
      const created = await insertTrialAccount(
        tx,
        { name, email, passwordHash: unusablePasswordHash, googleSub: subject, emailVerifiedAt: new Date() },
        trial,
      )
      trialGranted = created.trialGranted
      await tx.delete(pendingRegistrations).where(eq(pendingRegistrations.email, email))
    })
  } catch (error) {
    if (isUniqueViolation(error)) return fail('google_account_exists')
    throw error
  }
  await sendWelcomeEmail(email, name, trialGranted ? trial.trialDays : 0)
  return true
}
