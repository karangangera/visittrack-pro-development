'use client'

import { useEffect, useState } from 'react'
import { resendRegistrationCode, verifyRegistrationCode } from '@/app/actions/email-verification'
import { AUTH_MESSAGES } from '@/lib/auth/messages'

type EmailVerificationStepProps = {
  maskedEmail: string
  initialCooldownSeconds: number
  onVerified: () => Promise<void>
  onChangeDetails: () => void
}

export function EmailVerificationStep({
  maskedEmail,
  initialCooldownSeconds,
  onVerified,
  onChangeDetails,
}: EmailVerificationStepProps) {
  const [code, setCode] = useState('')
  const [notice, setNotice] = useState(AUTH_MESSAGES.codeSent(maskedEmail))
  const [error, setError] = useState('')
  const [cooldown, setCooldown] = useState(initialCooldownSeconds)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (cooldown <= 0) return
    const timer = window.setTimeout(() => setCooldown((seconds) => seconds - 1), 1000)
    return () => window.clearTimeout(timer)
  }, [cooldown])

  async function handleVerify(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setBusy(true)
    try {
      const result = await verifyRegistrationCode({ code })
      if (!result.ok) {
        setError(result.error)
        return
      }
      await onVerified()
    } catch {
      setError(AUTH_MESSAGES.deliveryFailed)
    } finally {
      setBusy(false)
    }
  }

  async function handleResend() {
    setError('')
    setBusy(true)
    try {
      const result = await resendRegistrationCode()
      if (!result.ok) {
        setError(result.error)
        return
      }
      setNotice(AUTH_MESSAGES.codeSent(result.maskedEmail))
      setCooldown(result.retryAfterSeconds)
      setCode('')
    } catch {
      setError(AUTH_MESSAGES.deliveryFailed)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="auth-form" onSubmit={handleVerify}>
      <p className="auth-success" role="status">{notice}</p>
      <label>
        Verification code
        <input
          autoComplete="one-time-code"
          inputMode="numeric"
          name="code"
          pattern="[0-9]{6}"
          maxLength={6}
          required
          value={code}
          onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
          placeholder="6-digit code"
          className="text-center text-xl font-semibold tracking-[0.4em]"
        />
      </label>
      {error && <p className="auth-error" role="alert">{error}</p>}
      <button className="auth-submit" type="submit" disabled={busy || code.length !== 6}>
        {busy ? 'Please wait…' : 'Verify email'}
        <span className="material-symbols-outlined" aria-hidden="true">arrow_forward</span>
      </button>
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
        <button
          type="button"
          onClick={handleResend}
          disabled={busy || cooldown > 0}
          className="font-medium underline underline-offset-4 disabled:no-underline disabled:opacity-60"
        >
          {cooldown > 0 ? `Resend code in ${cooldown}s` : 'Resend code'}
        </button>
        <button type="button" onClick={onChangeDetails} className="font-medium underline underline-offset-4">
          Change details
        </button>
      </div>
    </form>
  )
}
