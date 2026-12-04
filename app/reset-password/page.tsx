'use client'

import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { Suspense, useState } from 'react'
import { resetPasswordWithToken } from '@/app/actions/auth'
import { TrackzyLogo } from '@/components/trackzy-logo'
import { PasswordInput } from '@/components/ui-feedback'

function ResetPasswordForm() {
  const router = useRouter()
  const params = useSearchParams()
  const token = params.get('token') ?? ''
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)
  const [busy, setBusy] = useState(false)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      const res = await resetPasswordWithToken({ token, password, confirmPassword })
      if (res.error) {
        setError(res.error)
      } else {
        setDone(true)
        setTimeout(() => router.replace('/sign-in?reset=1'), 1200)
      }
    } catch {
      setError('Could not reset password. Please try again.')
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
        <span className="auth-eyebrow">SET NEW PASSWORD</span>
        <h1>Reset password</h1>
        <p className="auth-intro">Choose a strong password (10+ characters, uppercase, lowercase, number, and symbol).</p>
        {!token ? (
          <p className="auth-error" role="alert">Missing reset token. Please request a new password reset link.</p>
        ) : (
          <form className="auth-form" onSubmit={handleSubmit}>
            <label>
              <span>New password <span className="req-star">*</span></span>
              <PasswordInput
                name="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 10 characters with symbol"
              />
            </label>
            <label>
              <span>Confirm new password <span className="req-star">*</span></span>
              <PasswordInput
                name="confirmPassword"
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter your new password"
              />
            </label>
            {error && <p className="auth-error" role="alert">{error}</p>}
            {done && <p className="auth-success" role="status">Password updated! Redirecting to sign in…</p>}
            <button className="auth-submit" type="submit" disabled={busy || done}>
              {busy ? 'Updating…' : 'Update password'}
              <span className="material-symbols-outlined" aria-hidden="true">check</span>
            </button>
          </form>
        )}
        <p className="auth-switch">
          <Link href="/sign-in">Back to sign in</Link>
        </p>
      </section>
    </main>
  )
}

export default function ResetPasswordPage() {
  return (
    <Suspense fallback={<main className="auth-shell"><section className="auth-card"><p>Loading…</p></section></main>}>
      <ResetPasswordForm />
    </Suspense>
  )
}
