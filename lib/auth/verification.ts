import { cookies } from 'next/headers'
import { and, desc, eq } from 'drizzle-orm'
import { db } from '@/lib/db'
import { emailVerificationCodes, pendingRegistrations } from '@/lib/db/schema'
import { sendEmail } from '@/lib/email'
import { OTP_RESEND_COOLDOWN_MS, OTP_TTL_MS, generateOtp, hashOtp } from '@/lib/auth/otp'

export const FLOW_COOKIE_NAME = 'trackzy_signup_flow'
const FLOW_COOKIE_MAX_AGE_SECONDS = 60 * 60

type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0]

export async function setFlowCookie(token: string) {
  const store = await cookies()
  store.set(FLOW_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: FLOW_COOKIE_MAX_AGE_SECONDS,
  })
}

export async function readFlowToken(): Promise<string | null> {
  return (await cookies()).get(FLOW_COOKIE_NAME)?.value ?? null
}

export async function clearFlowCookie() {
  ;(await cookies()).delete(FLOW_COOKIE_NAME)
}

export function secondsUntilResend(lastCodeSentAt: Date, now: Date): number {
  const remainingMs = OTP_RESEND_COOLDOWN_MS - (now.getTime() - lastCodeSentAt.getTime())
  return Math.max(0, Math.ceil(remainingMs / 1000))
}

// Call inside a transaction that already holds the pending row lock. Supersedes every earlier active code.
export async function insertVerificationCode(tx: Transaction, pendingRegistrationId: string, now: Date) {
  await tx
    .update(emailVerificationCodes)
    .set({ status: 'SUPERSEDED' })
    .where(and(eq(emailVerificationCodes.pendingRegistrationId, pendingRegistrationId), eq(emailVerificationCodes.status, 'ACTIVE')))

  const code = generateOtp()
  const [row] = await tx
    .insert(emailVerificationCodes)
    .values({
      pendingRegistrationId,
      codeHash: hashOtp(pendingRegistrationId, code),
      expiresAt: new Date(now.getTime() + OTP_TTL_MS),
    })
    .returning({ id: emailVerificationCodes.id })
  await tx
    .update(pendingRegistrations)
    .set({ lastCodeSentAt: now })
    .where(eq(pendingRegistrations.id, pendingRegistrationId))
  return { code, codeId: row.id }
}

// The code is logged only as a redacted preview, so it never lands in the email log table.
export async function deliverVerificationCode(email: string, name: string, code: string, codeId: string): Promise<boolean> {
  const result = await sendEmail({
    to: email,
    subject: 'Your TrackzySoft verification code',
    templateKey: 'email_verification',
    text: `Hi ${name},\n\nYour TrackzySoft verification code is ${code}. It expires in 5 minutes.\n\nIf you did not request this code, you can ignore this email.`,
    logPreview: 'Email verification code (redacted)',
  })
  if (result.status === 'FAILED') {
    await db
      .update(emailVerificationCodes)
      .set({ status: 'SUPERSEDED' })
      .where(eq(emailVerificationCodes.id, codeId))
    return false
  }
  return true
}

export async function sendAlreadyRegisteredNotice(email: string, name: string) {
  await sendEmail({
    to: email,
    subject: 'Your TrackzySoft account',
    templateKey: 'account_exists_notice',
    text: `Hi ${name || 'there'},\n\nSomeone tried to create a TrackzySoft account with this email address, but an account already exists. If this was you, sign in instead. If you forgot your password, use the password reset link on the sign-in page.\n\nIf this was not you, no action is needed.`,
  })
}

export async function sendWelcomeEmail(email: string, name: string, trialDays: number) {
  const text =
    trialDays > 0
      ? `Hi ${name},\n\nWelcome to TrackzySoft! Your email is verified and your free trial is active for ${trialDays} days.`
      : `Hi ${name},\n\nWelcome back to TrackzySoft! Your fresh account is ready. Choose a plan on the Upgrade page whenever you are ready to activate your workspace.`
  await sendEmail({
    to: email,
    subject: 'Welcome to TrackzySoft',
    templateKey: 'welcome',
    text,
  })
}
