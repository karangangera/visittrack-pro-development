'use client'

import Link from 'next/link'
import { useState } from 'react'
import { signIn } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import { registerAccount } from '@/app/actions/auth'
import { PasswordInput } from '@/components/ui-feedback'

export function AuthForm({ mode }: { mode: 'sign-in' | 'sign-up' }) {
  const router = useRouter()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const isSignUp = mode === 'sign-up'
  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setBusy(true)
    const data = new FormData(event.currentTarget)
    const name = String(data.get('name') ?? '')
    const email = String(data.get('email') ?? '').trim().toLowerCase()
    const password = String(data.get('password') ?? '')
    const phone = String(data.get('phone') ?? '')
    try {
      if (isSignUp) {
        const result = await registerAccount({ name, email, password, phone })
        if (!result.ok) { setError(result.error ?? 'Could not create your account.'); setBusy(false); return }
      }
      const result = await signIn('credentials', { email, password, redirect: false })
      if (result?.error) { setError(isSignUp ? 'Your account was created, but sign-in failed. Please sign in.' : 'Email or password is incorrect.'); setBusy(false); return }
      router.replace('/')
      router.refresh()
    } catch {
      setError(isSignUp ? 'Could not create your account. Please try again.' : 'Could not sign in. Please try again.')
      setBusy(false)
    }
  }
  return <form className="auth-form" onSubmit={handleSubmit}>
    {isSignUp && <label>Full name<input autoComplete="name" name="name" required minLength={2} maxLength={100} placeholder="Riya Sharma" /></label>}
    <label>Email address<input autoComplete="email" name="email" required type="email" maxLength={254} placeholder="you@company.com" /></label>
    {isSignUp && <label>Phone number <span className="optional-label">Optional</span><input autoComplete="tel" name="phone" type="tel" maxLength={32} placeholder="+91 98765 43210" /></label>}
    <label>Password<PasswordInput autoComplete={isSignUp ? 'new-password' : 'current-password'} name="password" required minLength={isSignUp ? 10 : 1} maxLength={128} placeholder={isSignUp ? 'At least 10 characters' : 'Enter your password'} /></label>
    {!isSignUp && <div className="forgot-row"><Link href="/forgot-password">Forgot password?</Link></div>}
    {isSignUp && <p className="password-hint">Use at least 10 characters with uppercase, lowercase, and a number.</p>}
    {error && <p className="auth-error" role="alert">{error}</p>}
    <button className="auth-submit" type="submit" disabled={busy}>{busy ? 'Please wait…' : isSignUp ? 'Create free account' : 'Sign in'}<span className="material-symbols-outlined" aria-hidden="true">arrow_forward</span></button>
  </form>
}
