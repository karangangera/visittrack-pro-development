'use server'

import { createHash, randomBytes } from 'node:crypto'
import { hash } from 'bcryptjs'
import { and, eq, gt, isNull } from 'drizzle-orm'
import { headers } from 'next/headers'
import { db } from '@/lib/db'
import { passwordResets, users } from '@/lib/db/schema'
import { sendEmail } from '@/lib/email'
import { validateStrongPassword } from '@/lib/password'
import { consumeRateLimit } from '@/lib/rate-limit'

const sha256 = (value: string) => createHash('sha256').update(value).digest('hex')

export async function requestPasswordReset(emailInput: string) {
  const email = typeof emailInput === 'string' ? emailInput.trim().toLowerCase() : ''
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    return { error: 'Enter a valid email address.' }
  }

  const reqHeaders = await headers()
  const ip = reqHeaders.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local'

  const ipLimit = await consumeRateLimit(`pwd-reset:ip:${ip}`, 10, 15 * 60_000)
  const emailLimit = await consumeRateLimit(`pwd-reset:email:${email}`, 5, 15 * 60_000)
  if (!ipLimit.allowed || !emailLimit.allowed) {
    return { error: `Too many reset attempts. Please try again in ${Math.max(ipLimit.retryAfterSeconds, emailLimit.retryAfterSeconds)} seconds.` }
  }

  const genericMessage = 'If an active account exists for that email, a password reset link has been sent.'

  const [user] = await db
    .select({
      id: users.id,
      name: users.name,
      email: users.email,
      isActive: users.isActive,
      deletedAt: users.deletedAt,
    })
    .from(users)
    .where(eq(users.email, email))
    .limit(1)

  // Block reset flow for non-existent, inactive, or soft-deleted accounts without revealing account existence
  if (!user || !user.isActive || user.deletedAt !== null) {
    return { ok: true, message: genericMessage }
  }

  const rawToken = randomBytes(32).toString('hex')
  const tokenHash = sha256(rawToken)
  const expiresAt = new Date(Date.now() + 30 * 60_000)

  await db.insert(passwordResets).values({
    userId: user.id,
    tokenHash,
    expiresAt,
    requestIp: ip.slice(0, 64),
  })

  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || process.env.AUTH_URL || 'http://localhost:3000'
  const resetUrl = `${baseUrl}/reset-password?token=${rawToken}`

  await sendEmail({
    to: user.email,
    subject: 'Reset your TrackzySoft password',
    templateKey: 'password_reset',
    text: `Hi ${user.name},\n\nUse this time-limited link (valid for 30 minutes) to reset your password:\n${resetUrl}\n\nIf you did not request this, you can safely ignore this email.`,
    metadata: {
      resetPath: `/reset-password?token=${rawToken}`,
      expiresAt: expiresAt.toISOString(),
    },
  })

  return { ok: true, message: genericMessage }
}

export async function resetPasswordWithToken(input: { token: string; password: string; confirmPassword: string }) {
  const token = typeof input?.token === 'string' ? input.token.trim() : ''
  const password = typeof input?.password === 'string' ? input.password : ''
  const confirmPassword = typeof input?.confirmPassword === 'string' ? input.confirmPassword : ''

  if (!token || token.length < 32) {
    return { error: 'This password reset link is invalid or has expired.' }
  }

  const reqHeaders = await headers()
  const ip = reqHeaders.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local'
  const ipLimit = await consumeRateLimit(`pwd-reset-submit:ip:${ip}`, 10, 15 * 60_000)
  if (!ipLimit.allowed) {
    return { error: `Too many attempts. Try again in ${ipLimit.retryAfterSeconds} seconds.` }
  }

  if (password !== confirmPassword) {
    return { error: 'Passwords do not match.' }
  }
  const strengthErr = validateStrongPassword(password)
  if (strengthErr) {
    return { error: strengthErr }
  }

  const tokenHash = sha256(token)
  const now = new Date()

  const [resetRow] = await db
    .select({
      id: passwordResets.id,
      userId: passwordResets.userId,
      email: users.email,
      name: users.name,
      isActive: users.isActive,
      deletedAt: users.deletedAt,
    })
    .from(passwordResets)
    .innerJoin(users, eq(users.id, passwordResets.userId))
    .where(
      and(
        eq(passwordResets.tokenHash, tokenHash),
        isNull(passwordResets.usedAt),
        gt(passwordResets.expiresAt, now),
      ),
    )
    .limit(1)

  // Block deleted accounts even if they held a prior token
  if (!resetRow || !resetRow.isActive || resetRow.deletedAt !== null) {
    return { error: 'This password reset link is invalid, expired, or no longer eligible.' }
  }

  const passwordHash = await hash(password, 12)
  await db.transaction(async (tx) => {
    await tx
      .update(users)
      .set({ passwordHash, mustChangePassword: false, updatedAt: now })
      .where(eq(users.id, resetRow.userId))
    await tx.update(passwordResets).set({ usedAt: now }).where(eq(passwordResets.id, resetRow.id))
  })

  await sendEmail({
    to: resetRow.email,
    subject: 'Your TrackzySoft password has been updated',
    templateKey: 'password_changed',
    text: `Hi ${resetRow.name},\n\nYour TrackzySoft password was successfully reset. If this was not you, contact support immediately.`,
  })

  return { ok: true }
}
