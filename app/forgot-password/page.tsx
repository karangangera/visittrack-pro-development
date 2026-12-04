'use client'

import Link from 'next/link'
import { useState } from 'react'
import { requestPasswordReset } from '@/app/actions/auth'
import { TrackzyLogo } from '@/components/trackzy-logo'

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setMessage('')
    setBusy(true)
    try {
      const res = await requestPasswordReset(email)
      if (res.error) setError(res.error)
      else setMessage(res.message ?? 'If an active account exists for that email, a password reset link has been sent.')
    } catch {
      setError('Something went wrong. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="auth-shell">
      <section className="auth-card">
        <Link href="/sign-in" className="auth-brand" aria-label="TrackzySoft">
          <TrackzyLogo variant="wordmark" height={36} />
        </Link>
        <span className="auth-eyebrow">ACCOUNT RECOVERY</span>
        <h1>Forgot password</h1>
        <p className="auth-intro">Enter your registered email address and we will send a time-limited reset link.</p>
        <form className="auth-form" onSubmit={handleSubmit}>
          <label>
            <span>Email address <span className="req-star">*</span></span>
            <input
              type="email"
              name="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@company.com"
            />
          </label>
          {error && <p className="auth-error" role="alert">{error}</p>}
          {message && <p className="auth-success" role="status">{message}</p>}
          <button className="auth-submit" type="submit" disabled={busy}>
            {busy ? 'Sending…' : 'Send reset link'}
            <span className="material-symbols-outlined" aria-hidden="true">arrow_forward</span>
          </button>
        </form>
        <p className="auth-switch">
          Remembered it? <Link href="/sign-in">Back to sign in</Link>
        </p>
      </section>
    </main>
  )
}
