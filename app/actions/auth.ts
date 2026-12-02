'use server'

import { hash } from 'bcryptjs'
import { eq } from 'drizzle-orm'
import { signOut } from '@/auth'
import { db } from '@/lib/db'
import { subscriptions, users } from '@/lib/db/schema'

export async function registerAccount(input: { name: string; email: string; password: string; phone?: string }) {
  if (!input || typeof input !== 'object') return { error: 'Account details are required.' }
  const name = typeof input.name === 'string' ? input.name.trim() : ''
  const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : ''
  const password = typeof input.password === 'string' ? input.password : ''
  if (name.length < 2 || name.length > 100) return { error: 'Name must be between 2 and 100 characters.' }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return { error: 'Enter a valid email address.' }
  if (password.length < 10 || password.length > 128) return { error: 'Use a password between 10 and 128 characters.' }
  if (!/[a-z]/.test(password) || !/[A-Z]/.test(password) || !/[0-9]/.test(password)) return { error: 'Include an uppercase letter, a lowercase letter, and a number.' }
  const [existing] = await db.select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1)
  if (existing) return { error: 'An account with that email already exists.' }
  const passwordHash = await hash(password, 12)
  try {
    const result = await db.transaction(async (tx) => {
      const [user] = await tx.insert(users).values({ name, email, phone: typeof input.phone === 'string' ? input.phone.trim().slice(0, 32) : '', passwordHash }).returning({ id: users.id })
      const expiryDate = new Date(Date.now() + 60 * 86_400_000)
      await tx.insert(subscriptions).values({ userId: user.id, expiryDate })
      return user
    })
    return { ok: true, userId: result.id }
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'code' in error && (error as { code: unknown }).code === '23505') return { error: 'An account with that email already exists.' }
    throw error
  }
}

export async function signOutAction() {
  await signOut({ redirectTo: '/sign-in' })
}
