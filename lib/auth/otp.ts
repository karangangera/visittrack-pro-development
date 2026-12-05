import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto'

export const OTP_TTL_MS = 5 * 60_000
export const OTP_MAX_ATTEMPTS = 5
export const OTP_RESEND_COOLDOWN_MS = 60_000
export const PENDING_REGISTRATION_TTL_MS = 60 * 60_000

function signingKey(): string {
  const secret = process.env.AUTH_SECRET
  if (!secret) throw new Error('AUTH_SECRET is required to issue email verification codes.')
  return secret
}

export function generateOtp(): string {
  return randomInt(0, 1_000_000).toString().padStart(6, '0')
}

export function hashOtp(pendingRegistrationId: string, code: string): string {
  return createHmac('sha256', signingKey()).update(`email-otp:${pendingRegistrationId}:${code}`).digest('hex')
}

export function isOtpMatch(pendingRegistrationId: string, submittedCode: string, storedHash: string): boolean {
  const expected = Buffer.from(hashOtp(pendingRegistrationId, submittedCode), 'hex')
  const stored = Buffer.from(storedHash, 'hex')
  return expected.length === stored.length && timingSafeEqual(expected, stored)
}

export function createFlowToken(): string {
  return randomBytes(32).toString('base64url')
}

export function hashFlowToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}
