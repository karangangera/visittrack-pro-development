'use client'

import Link from 'next/link'
import { useState } from 'react'
import { signIn } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import { precheckSignIn, startRegistration } from '@/app/actions/email-verification'
import { EmailVerificationStep } from '@/components/email-verification-step'
import { GoogleSignInButton } from '@/components/google-sign-in-button'
import { PasswordInput } from '@/components/ui-feedback'
import { AUTH_MESSAGES } from '@/lib/auth/messages'

type Credentials = { email: string; password: string }
type PendingVerification = { maskedEmail: string; retryAfterSeconds: number }

export function AuthForm({ mode, googleEnabled }: { mode: 'sign-in' | 'sign-up'; googleEnabled: boolean }) {
  const router = useRouter()
  const isSignUp = mode === 'sign-up'
  const [pending, setPending] = useState<PendingVerification | null>(null)
  const [credentials, setCredentials] = useState<Credentials | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  function goToApp() {
    router.replace('/')
    router.refresh()
  }

  function startVerification(email: string, password: string, verification: PendingVerification) {
    setCredentials({ email, password })
    setPending(verification)
  }

  async function handleDetailsSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setBusy(true)
    const data = new FormData(event.currentTarget)
    const email = String(data.get('email') ?? '').trim().toLowerCase()
    const password = String(data.get('password') ?? '')
    try {
      if (isSignUp) {
        const result = await startRegistration({
          name: String(data.get('name') ?? ''),
          email,
          password,
          phone: String(data.get('phone') ?? ''),
        })
        if (result.ok) {
          startVerification(email, password, result)
        } else {
          setError(result.error)
        }
        return
      }

      const precheck = await precheckSignIn({ email, password })
      if (precheck.status === 'ERROR') {
        setError(precheck.error)
        return
      }
      if (precheck.status === 'VERIFICATION_REQUIRED') {
        startVerification(email, password, precheck)
        return
      }
      const result = await signIn('credentials', { email, password, redirect: false })
      if (result?.error) {
        setError(AUTH_MESSAGES.invalidLogin)
        return
      }
      goToApp()
    } catch {
      setError(AUTH_MESSAGES.deliveryFailed)
    } finally {
      setBusy(false)
    }
  }

  async function handleVerified() {
    const saved = credentials
    setCredentials(null)
    setPending(null)
    if (saved) {
      const result = await signIn('credentials', { ...saved, redirect: false })
      if (!result?.error) {
        goToApp()
        return
      }
    }
    router.replace('/sign-in?verified=1')
  }

  function handleChangeDetails() {
    setPending(null)
    setCredentials(null)
    setError('')
  }

  if (pending) {
    return (
      <EmailVerificationStep
        maskedEmail={pending.maskedEmail}
        initialCooldownSeconds={pending.retryAfterSeconds}
        onVerified={handleVerified}
        onChangeDetails={handleChangeDetails}
      />
    )
  }

  return (
    <>
      {googleEnabled && (
        <div className="flex flex-col gap-4">
          <GoogleSignInButton intent={isSignUp ? 'signup' : 'signin'} />
          <div className="flex items-center gap-3 text-sm text-muted-foreground" aria-hidden="true">
            <span className="h-px flex-1 bg-border" />
            or
            <span className="h-px flex-1 bg-border" />
          </div>
        </div>
      )}
      <form className="auth-form" onSubmit={handleDetailsSubmit}>
        {isSignUp && <label>Full name<input autoComplete="name" name="name" required minLength={2} maxLength={100} placeholder="Riya Sharma" /></label>}
        <label>Email address<input autoComplete="email" name="email" required type="email" maxLength={254} placeholder="you@company.com" /></label>
        {isSignUp && <label>Phone number <span className="optional-label">Optional</span><input autoComplete="tel" name="phone" type="tel" maxLength={32} placeholder="+91 98765 43210" /></label>}
        <label>Password<PasswordInput autoComplete={isSignUp ? 'new-password' : 'current-password'} name="password" required minLength={isSignUp ? 10 : 1} maxLength={128} placeholder={isSignUp ? 'At least 10 characters' : 'Enter your password'} /></label>
        {!isSignUp && <div className="forgot-row"><Link href="/forgot-password">Forgot password?</Link></div>}
        {isSignUp && <p className="password-hint">Use at least 10 characters with uppercase, lowercase, and a number. We will email a verification code before your account is activated.</p>}
        {error && <p className="auth-error" role="alert">{error}</p>}
        <button className="auth-submit" type="submit" disabled={busy}>{busy ? 'Please wait…' : isSignUp ? 'Continue' : 'Sign in'}<span className="material-symbols-outlined" aria-hidden="true">arrow_forward</span></button>
      </form>
    </>
  )
}
