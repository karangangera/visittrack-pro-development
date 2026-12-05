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
      className="auth-google-btn"
    >
      <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24">
        <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z" />
        <path fill="#34A853" d="M12 24c3.3 0 6.08-1.09 8.1-2.96l-3.88-3.05c-1.1.74-2.51 1.18-4.22 1.18-3.24 0-5.99-2.19-6.97-5.13H1.03v3.14C3.05 21.2 7.21 24 12 24Z" />
        <path fill="#FBBC05" d="M5.03 14.04A7.18 7.18 0 0 1 4.65 12c0-.71.13-1.4.38-2.04V6.82H1.03A11.98 11.98 0 0 0 0 12c0 1.94.46 3.77 1.03 5.18l4-3.14Z" />
        <path fill="#EA4335" d="M12 4.83c1.8 0 3.41.62 4.68 1.84l3.51-3.51C18.07 1.19 15.3 0 12 0 7.21 0 3.05 2.8 1.03 6.82l4 3.14c.98-2.94 3.73-5.13 6.97-5.13Z" />
      </svg>
      <span>{busy ? 'Redirecting to Google…' : intent === 'signup' ? 'Sign up with Google' : 'Sign in with Google'}</span>
    </button>
  )
}
