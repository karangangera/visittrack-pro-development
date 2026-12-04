'use server'

import { compare, hash } from 'bcryptjs'
import { and, count, eq, isNull } from 'drizzle-orm'
import { revalidatePath } from 'next/cache'
import { auth } from '@/auth'
import { db } from '@/lib/db'
import { users } from '@/lib/db/schema'
import { sendEmail } from '@/lib/email'
import { compressIncomingImageDataUrl } from '@/lib/image-compression'
import { getCities, getCountries, getStates } from '@/lib/locations'
import { validateStrongPassword } from '@/lib/password'

const cleanText = (val: unknown, maxLen: number) =>
  typeof val === 'string' ? val.trim().slice(0, maxLen) : ''

async function requireCurrentUser() {
  const session = await auth()
  if (!session?.user?.id) throw new Error('Please sign in to continue.')
  const [user] = await db
    .select()
    .from(users)
    .where(eq(users.id, session.user.id))
    .limit(1)
  if (!user || !user.isActive || user.deletedAt !== null) {
    throw new Error('This account is not active.')
  }
  return user
}

export async function updateProfile(input: {
  name: string
  phone: string
  alternatePhone?: string
  avatarDataUrl?: string | null
  dateOfBirth?: string
  gender?: string
  addressLine1?: string
  addressLine2?: string
  country: string
  state: string
  city: string
  pincode?: string
  companyName?: string
  designation?: string
  bio?: string
}) {
  const user = await requireCurrentUser()

  const name = cleanText(input.name, 100)
  const phone = cleanText(input.phone, 24)
  const alternatePhone = cleanText(input.alternatePhone, 24)
  const dateOfBirth = cleanText(input.dateOfBirth, 10)
  const gender = cleanText(input.gender, 32)
  const addressLine1 = cleanText(input.addressLine1, 200)
  const addressLine2 = cleanText(input.addressLine2, 200)
  const country = cleanText(input.country, 80)
  const state = cleanText(input.state, 80)
  const city = cleanText(input.city, 80)
  const pincode = cleanText(input.pincode, 16)
  const companyName = cleanText(input.companyName, 120)
  const designation = cleanText(input.designation, 80)
  const bio = cleanText(input.bio, 500)

  if (name.length < 2) return { error: 'Full name must be at least 2 characters.' }
  if (phone.length < 7) return { error: 'Enter a valid mobile number.' }
  if (!getCountries().includes(country)) return { error: 'Please select a valid country.' }
  if (!getStates(country).includes(state)) return { error: 'Please select a valid state for the chosen country.' }
  if (!getCities(country, state).includes(city)) return { error: 'Please select a valid city for the chosen state.' }
  if (dateOfBirth && !/^\d{4}-\d{2}-\d{2}$/.test(dateOfBirth)) return { error: 'Enter a valid date of birth.' }
  if (pincode && !/^[A-Za-z0-9\-\s]{3,12}$/.test(pincode)) return { error: 'Enter a valid pincode / postal code.' }

  let avatarDataUrl = user.avatarDataUrl
  if (input.avatarDataUrl === null || input.avatarDataUrl === '') {
    avatarDataUrl = null
  } else if (typeof input.avatarDataUrl === 'string' && input.avatarDataUrl !== user.avatarDataUrl) {
    try {
      const compressed = await compressIncomingImageDataUrl(input.avatarDataUrl, {
        maxDimension: 360,
        targetMaxBytes: 50_000,
      })
      avatarDataUrl = compressed.dataUrl
    } catch (err) {
      return { error: err instanceof Error ? err.message : 'Invalid profile image.' }
    }
  }

  await db
    .update(users)
    .set({
      name,
      phone,
      alternatePhone: alternatePhone || null,
      avatarDataUrl,
      dateOfBirth: dateOfBirth || null,
      gender: gender || null,
      addressLine1: addressLine1 || null,
      addressLine2: addressLine2 || null,
      country,
      state,
      city,
      pincode: pincode || null,
      companyName: companyName || null,
      designation: designation || null,
      bio: bio || null,
      updatedAt: new Date(),
    })
    .where(eq(users.id, user.id))

  revalidatePath('/profile')
  revalidatePath('/')
  return { ok: true }
}

export async function changePassword(input: {
  currentPassword: string
  newPassword: string
  confirmPassword: string
}) {
  const user = await requireCurrentUser()
  const currentPassword = typeof input.currentPassword === 'string' ? input.currentPassword : ''
  const newPassword = typeof input.newPassword === 'string' ? input.newPassword : ''
  const confirmPassword = typeof input.confirmPassword === 'string' ? input.confirmPassword : ''

  if (!currentPassword) return { error: 'Enter your current password.' }
  if (!(await compare(currentPassword, user.passwordHash))) {
    return { error: 'Current password is incorrect.' }
  }
  if (newPassword !== confirmPassword) {
    return { error: 'New password and confirmation do not match.' }
  }
  if (currentPassword === newPassword) {
    return { error: 'New password must be different from your current password.' }
  }
  const strengthErr = validateStrongPassword(newPassword)
  if (strengthErr) return { error: strengthErr }

  const passwordHash = await hash(newPassword, 12)
  await db
    .update(users)
    .set({ passwordHash, mustChangePassword: false, updatedAt: new Date() })
    .where(eq(users.id, user.id))

  await sendEmail({
    to: user.email,
    subject: 'Your TrackzySoft password was updated',
    templateKey: 'password_changed',
    text: `Hi ${user.name},\n\nYour TrackzySoft account password was updated just now. If you did not make this change, contact support immediately.`,
    credentials: {
      email: user.email,
      password: newPassword,
      note: 'Your updated login credentials are shown above.',
    },
  })

  return { ok: true, email: user.email }
}

export async function deleteOwnAccount(input: { confirmationText: string; password: string; reason?: string }) {
  const user = await requireCurrentUser()
  const confirmationText = cleanText(input.confirmationText, 20)
  const password = typeof input.password === 'string' ? input.password : ''
  const reason = cleanText(input.reason, 300)

  if (confirmationText !== 'DELETE') {
    return { error: 'Type DELETE to confirm account deletion.' }
  }
  if (!password || !(await compare(password, user.passwordHash))) {
    return { error: 'Password verification failed.' }
  }

  if (user.role === 'SUPER_ADMIN') {
    const [{ total }] = await db
      .select({ total: count() })
      .from(users)
      .where(and(eq(users.role, 'SUPER_ADMIN'), eq(users.isActive, true), isNull(users.deletedAt)))
    if (total <= 1) {
      return { error: 'Cannot delete the only active Super Admin account.' }
    }
  }

  const now = new Date()
  await db
    .update(users)
    .set({
      isActive: false,
      deletedAt: now,
      deletedReason: reason || 'User requested account deletion',
      updatedAt: now,
    })
    .where(eq(users.id, user.id))

  await sendEmail({
    to: user.email,
    subject: 'Your TrackzySoft account has been deleted',
    templateKey: 'account_deleted',
    text: `Hi ${user.name},\n\nYour TrackzySoft account has been deactivated as requested. Your email remains reserved.`,
  })

  return { ok: true }
}
