'use server'

import { compare, hash } from 'bcryptjs'
import { desc, eq, sql } from 'drizzle-orm'
import { headers } from 'next/headers'
import { db } from '@/lib/db'
import { emailVerificationCodes, pendingRegistrations, users } from '@/lib/db/schema'
import { getEmailDomain, isValidEmailFormat, maskEmail, normalizeEmail } from '@/lib/auth/email-address'
import { checkEmailDomain } from '@/lib/auth/email-domain'
import { AUTH_MESSAGES } from '@/lib/auth/messages'
import {
  OTP_MAX_ATTEMPTS,
  OTP_RESEND_COOLDOWN_MS,
  PENDING_REGISTRATION_TTL_MS,
  createFlowToken,
  hashFlowToken,
  isOtpMatch,
} from '@/lib/auth/otp'
import { insertTrialAccount, isUniqueViolation, loadTrialSettings } from '@/lib/auth/accounts'
import { purgeLegacySoftDeletedUserIfPresent } from '@/lib/account-deletion'
import {
  clearFlowCookie,
  deliverVerificationCode,
  insertVerificationCode,
  readFlowToken,
  secondsUntilResend,
  sendAlreadyRegisteredNotice,
  sendWelcomeEmail,
  setFlowCookie,
} from '@/lib/auth/verification'
import { validateStrongPassword } from '@/lib/password'
import { consumeRateLimit } from '@/lib/rate-limit'

const WINDOW_MS = 15 * 60_000
const RESEND_SECONDS = OTP_RESEND_COOLDOWN_MS / 1000

type RegistrationInput = { name: string; email: string; password: string; phone?: string }
type SendCodeResult = { ok: true; maskedEmail: string; retryAfterSeconds: number } | { ok: false; error: string }
type SignInPrecheckResult =
  | { status: 'CONTINUE' }
  | { status: 'VERIFICATION_REQUIRED'; maskedEmail: string; retryAfterSeconds: number }
  | { status: 'ERROR'; error: string }

async function clientIp(): Promise<string> {
  return (await headers()).get('x-forwarded-for')?.split(',')[0]?.trim() || 'local'
}

export async function startRegistration(input: RegistrationInput): Promise<SendCodeResult> {
  const name = typeof input?.name === 'string' ? input.name.trim() : ''
  const email = normalizeEmail(input?.email)
  const password = typeof input?.password === 'string' ? input.password : ''
  const phone = typeof input?.phone === 'string' ? input.phone.trim().slice(0, 32) : ''

  if (name.length < 2 || name.length > 100) return { ok: false, error: AUTH_MESSAGES.invalidName }
  if (!isValidEmailFormat(email)) return { ok: false, error: AUTH_MESSAGES.invalidEmailFormat }
  const passwordError = validateStrongPassword(password, 8)
  if (passwordError) return { ok: false, error: passwordError }

  const ip = await clientIp()
  const ipLimit = await consumeRateLimit(`signup:ip:${ip}`, 10, WINDOW_MS)
  const emailLimit = await consumeRateLimit(`signup:email:${email}`, 5, WINDOW_MS)
  if (!ipLimit.allowed || !emailLimit.allowed) return { ok: false, error: AUTH_MESSAGES.tooManyAttempts }

  const domainCheck = await checkEmailDomain(getEmailDomain(email))
  if (domainCheck === 'NOT_DELIVERABLE') return { ok: false, error: AUTH_MESSAGES.invalidEmailDomain }
  if (domainCheck === 'LOOKUP_FAILED') return { ok: false, error: AUTH_MESSAGES.deliveryFailed }

  await purgeLegacySoftDeletedUserIfPresent({ email })

  // The response is identical whether or not the email already has an account, so registration cannot be used to probe for accounts.
  const [existingUser] = await db.select({ name: users.name }).from(users).where(eq(users.email, email)).limit(1)
  if (existingUser) {
    await sendAlreadyRegisteredNotice(email, existingUser.name)
    return { ok: true, maskedEmail: maskEmail(email), retryAfterSeconds: RESEND_SECONDS }
  }

  const passwordHash = await hash(password, 12)
  const flowToken = createFlowToken()
  const now = new Date()
  const issued = await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${email}))`)
    const [existing] = await tx
      .select({ lastCodeSentAt: pendingRegistrations.lastCodeSentAt })
      .from(pendingRegistrations)
      .where(eq(pendingRegistrations.email, email))
      .limit(1)
      .for('update')
    if (existing && now.getTime() - existing.lastCodeSentAt.getTime() < OTP_RESEND_COOLDOWN_MS) {
      return { status: 'COOLDOWN' as const, retryAfterSeconds: secondsUntilResend(existing.lastCodeSentAt, now) }
    }

    const pendingValues = {
      email,
      name,
      phone,
      passwordHash,
      flowTokenHash: hashFlowToken(flowToken),
      expiresAt: new Date(now.getTime() + PENDING_REGISTRATION_TTL_MS),
    }
    const [pending] = await tx
      .insert(pendingRegistrations)
      .values(pendingValues)
      .onConflictDoUpdate({ target: pendingRegistrations.email, set: pendingValues })
      .returning({ id: pendingRegistrations.id })
    const { code, codeId } = await insertVerificationCode(tx, pending.id, now)
    return { status: 'ISSUED' as const, code, codeId }
  })

  if (issued.status === 'COOLDOWN') {
    return { ok: false, error: AUTH_MESSAGES.resendCooldown(issued.retryAfterSeconds) }
  }
  const delivered = await deliverVerificationCode(email, name, issued.code, issued.codeId)
  if (!delivered) return { ok: false, error: AUTH_MESSAGES.deliveryFailed }

  await setFlowCookie(flowToken)
  return { ok: true, maskedEmail: maskEmail(email), retryAfterSeconds: RESEND_SECONDS }
}

export async function resendRegistrationCode(): Promise<SendCodeResult> {
  const flowToken = await readFlowToken()
  if (!flowToken) return { ok: false, error: AUTH_MESSAGES.sessionExpired }
  const flowTokenHash = hashFlowToken(flowToken)

  const limit = await consumeRateLimit(`resend:flow:${flowTokenHash}`, 10, WINDOW_MS)
  if (!limit.allowed) return { ok: false, error: AUTH_MESSAGES.tooManyAttempts }

  const now = new Date()
  const outcome = await db.transaction(async (tx) => {
    const [pending] = await tx
      .select()
      .from(pendingRegistrations)
      .where(eq(pendingRegistrations.flowTokenHash, flowTokenHash))
      .limit(1)
      .for('update')
    if (!pending || pending.expiresAt <= now) return { status: 'EXPIRED' as const }
    if (now.getTime() - pending.lastCodeSentAt.getTime() < OTP_RESEND_COOLDOWN_MS) {
      return { status: 'COOLDOWN' as const, retryAfterSeconds: secondsUntilResend(pending.lastCodeSentAt, now) }
    }
    const { code, codeId } = await insertVerificationCode(tx, pending.id, now)
    return { status: 'ISSUED' as const, email: pending.email, name: pending.name, code, codeId }
  })

  if (outcome.status === 'EXPIRED') return { ok: false, error: AUTH_MESSAGES.sessionExpired }
  if (outcome.status === 'COOLDOWN') {
    return { ok: false, error: AUTH_MESSAGES.resendCooldown(outcome.retryAfterSeconds) }
  }
  const delivered = await deliverVerificationCode(outcome.email, outcome.name, outcome.code, outcome.codeId)
  if (!delivered) return { ok: false, error: AUTH_MESSAGES.deliveryFailed }
  return { ok: true, maskedEmail: maskEmail(outcome.email), retryAfterSeconds: RESEND_SECONDS }
}

export async function verifyRegistrationCode(input: { code: string }): Promise<{ ok: true } | { ok: false; error: string }> {
  const submitted = typeof input?.code === 'string' ? input.code.replace(/\s+/g, '') : ''
  if (!/^\d{6}$/.test(submitted)) return { ok: false, error: AUTH_MESSAGES.invalidCode }

  const flowToken = await readFlowToken()
  if (!flowToken) return { ok: false, error: AUTH_MESSAGES.invalidCode }
  const flowTokenHash = hashFlowToken(flowToken)

  const ip = await clientIp()
  const ipLimit = await consumeRateLimit(`verify:ip:${ip}`, 30, WINDOW_MS)
  const flowLimit = await consumeRateLimit(`verify:flow:${flowTokenHash}`, 15, WINDOW_MS)
  if (!ipLimit.allowed || !flowLimit.allowed) return { ok: false, error: AUTH_MESSAGES.tooManyAttempts }

  const trial = await loadTrialSettings()
  const now = new Date()
  let outcome: { error: string } | { verified: true; name: string; email: string; trialGranted: boolean }
  try {
    outcome = await db.transaction(async (tx) => {
      const [pending] = await tx
        .select()
        .from(pendingRegistrations)
        .where(eq(pendingRegistrations.flowTokenHash, flowTokenHash))
        .limit(1)
        .for('update')
      if (!pending) return { error: AUTH_MESSAGES.invalidCode }
      if (pending.expiresAt <= now) return { error: AUTH_MESSAGES.sessionExpired }

      const [latest] = await tx
        .select()
        .from(emailVerificationCodes)
        .where(eq(emailVerificationCodes.pendingRegistrationId, pending.id))
        .orderBy(desc(emailVerificationCodes.createdAt))
        .limit(1)
        .for('update')
      if (!latest) return { error: AUTH_MESSAGES.invalidCode }
      if (latest.status === 'LOCKED') return { error: AUTH_MESSAGES.tooManyAttempts }
      if (latest.status !== 'ACTIVE') return { error: AUTH_MESSAGES.invalidCode }
      if (latest.expiresAt <= now) {
        await tx.update(emailVerificationCodes).set({ status: 'EXPIRED' }).where(eq(emailVerificationCodes.id, latest.id))
        return { error: AUTH_MESSAGES.expiredCode }
      }

      // Attempts are recorded before the comparison, so concurrent guesses cannot bypass the limit.
      const attempts = latest.attempts + 1
      if (!isOtpMatch(pending.id, submitted, latest.codeHash)) {
        const locked = attempts >= OTP_MAX_ATTEMPTS
        await tx
          .update(emailVerificationCodes)
          .set({ attempts, status: locked ? 'LOCKED' : 'ACTIVE' })
          .where(eq(emailVerificationCodes.id, latest.id))
        return { error: locked ? AUTH_MESSAGES.tooManyAttempts : AUTH_MESSAGES.invalidCode }
      }

      await tx
        .update(emailVerificationCodes)
        .set({ attempts, status: 'CONSUMED' })
        .where(eq(emailVerificationCodes.id, latest.id))

      const [existing] = await tx.select({ id: users.id }).from(users).where(eq(users.email, pending.email)).limit(1)
      if (existing) {
        await tx.delete(pendingRegistrations).where(eq(pendingRegistrations.id, pending.id))
        return { error: AUTH_MESSAGES.emailAlreadyRegistered }
      }

      const created = await insertTrialAccount(
        tx,
        {
          name: pending.name,
          email: pending.email,
          passwordHash: pending.passwordHash,
          phone: pending.phone,
          emailVerifiedAt: now,
        },
        trial,
      )
      await tx.delete(pendingRegistrations).where(eq(pendingRegistrations.id, pending.id))
      return { verified: true as const, name: pending.name, email: pending.email, trialGranted: created.trialGranted }
    })
  } catch (error) {
    if (isUniqueViolation(error)) return { ok: false, error: AUTH_MESSAGES.emailAlreadyRegistered }
    throw error
  }

  if ('error' in outcome) return { ok: false, error: outcome.error }
  await clearFlowCookie()
  await sendWelcomeEmail(outcome.email, outcome.name, outcome.trialGranted ? trial.trialDays : 0)
  return { ok: true }
}

// Lets a registered but unverified person reach the code step from the sign-in form. Only a correct password for a pending registration triggers a code.
export async function precheckSignIn(input: { email: string; password: string }): Promise<SignInPrecheckResult> {
  const email = normalizeEmail(input?.email)
  const password = typeof input?.password === 'string' ? input.password : ''
  if (!isValidEmailFormat(email) || !password) return { status: 'CONTINUE' }

  const ip = await clientIp()
  const ipLimit = await consumeRateLimit(`precheck:ip:${ip}`, 30, WINDOW_MS)
  const emailLimit = await consumeRateLimit(`precheck:email:${email}`, 10, WINDOW_MS)
  if (!ipLimit.allowed || !emailLimit.allowed) return { status: 'ERROR', error: AUTH_MESSAGES.tooManyAttempts }

  const [pending] = await db.select().from(pendingRegistrations).where(eq(pendingRegistrations.email, email)).limit(1)
  if (!pending || pending.expiresAt <= new Date()) return { status: 'CONTINUE' }
  if (!(await compare(password, pending.passwordHash))) return { status: 'CONTINUE' }

  const flowToken = createFlowToken()
  const now = new Date()
  const outcome = await db.transaction(async (tx) => {
    const [locked] = await tx
      .select()
      .from(pendingRegistrations)
      .where(eq(pendingRegistrations.id, pending.id))
      .limit(1)
      .for('update')
    if (!locked) return { status: 'GONE' as const }
    await tx
      .update(pendingRegistrations)
      .set({ flowTokenHash: hashFlowToken(flowToken) })
      .where(eq(pendingRegistrations.id, locked.id))
    if (now.getTime() - locked.lastCodeSentAt.getTime() < OTP_RESEND_COOLDOWN_MS) {
      return { status: 'COOLDOWN' as const, retryAfterSeconds: secondsUntilResend(locked.lastCodeSentAt, now) }
    }
    const { code, codeId } = await insertVerificationCode(tx, locked.id, now)
    return { status: 'ISSUED' as const, name: locked.name, code, codeId }
  })

  if (outcome.status === 'GONE') return { status: 'CONTINUE' }
  if (outcome.status === 'ISSUED') {
    const delivered = await deliverVerificationCode(email, outcome.name, outcome.code, outcome.codeId)
    if (!delivered) return { status: 'ERROR', error: AUTH_MESSAGES.deliveryFailed }
  }

  await setFlowCookie(flowToken)
  return {
    status: 'VERIFICATION_REQUIRED',
    maskedEmail: maskEmail(email),
    retryAfterSeconds: outcome.status === 'COOLDOWN' ? outcome.retryAfterSeconds : RESEND_SECONDS,
  }
}
