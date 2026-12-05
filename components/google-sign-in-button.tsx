'use client'

import { useState } from 'react'
import { signIn } from 'next-auth/react'
import { setGoogleIntent } from '@/app/actions/google-intent'

export function GoogleSignInButton({ intent }: { intent: 'signin' | 'signup' }) {
  const [busy, setBusy] = useState(false)

  async function handleClick() {
    setBusy(true)
    await setGoogleIntent(intent)
    await signIn('google', { callbackUrl: '/' })
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={busy}
      className="flex w-full items-center justify-center gap-2 rounded-md border border-border bg-background px-4 py-3 text-sm font-medium text-foreground transition-colors hover:bg-muted disabled:opacity-60"
    >
      {busy ? 'Redirecting to Google…' : intent === 'signup' ? 'Sign up with Google' : 'Sign in with Google'}
    </button>
  )
}
