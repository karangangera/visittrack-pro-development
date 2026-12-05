'use server'

import { cookies } from 'next/headers'
import { GOOGLE_INTENT_COOKIE } from '@/lib/auth/google'

// Records whether the Google round trip started from sign-up or sign-in, so the callback can apply the right rules.
export async function setGoogleIntent(intent: 'signin' | 'signup') {
  ;(await cookies()).set(GOOGLE_INTENT_COOKIE, intent, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 10 * 60,
  })
}
