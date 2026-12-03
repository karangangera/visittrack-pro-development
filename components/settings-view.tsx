'use client'

import Link from 'next/link'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { updateUserSettings } from '@/app/actions/user-pages'

const icon = (name: string) => (
  <span aria-hidden="true" className="material-symbols-outlined">
    {name}
  </span>
)

export default function SettingsView({
  initial,
}: {
  initial: {
    preferredTheme: string
    notifyEmailReminders: boolean
    notifyInApp: boolean
    notifyBillingAlerts: boolean
  }
}) {
  const router = useRouter()
  const [theme, setTheme] = useState(initial.preferredTheme === 'dark' ? 'dark' : 'light')
  const [notifyEmail, setNotifyEmail] = useState(initial.notifyEmailReminders)
  const [notifyInApp, setNotifyInApp] = useState(initial.notifyInApp)
  const [notifyBilling, setNotifyBilling] = useState(initial.notifyBillingAlerts)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')

  return (
    <div className="convert-stack">
      <form
        className="section-card"
        onSubmit={async (e) => {
          e.preventDefault()
          setBusy(true)
          setMsg('')
          await updateUserSettings({
            preferredTheme: theme,
            notifyEmailReminders: notifyEmail,
            notifyInApp,
            notifyBillingAlerts: notifyBilling,
          })
          if (typeof document !== 'undefined') {
            document.documentElement.classList.toggle('dark', theme === 'dark')
            document.cookie = `vt_theme=${theme}; path=/; max-age=31536000; SameSite=Lax`
          }
          setBusy(false)
          setMsg('Preferences saved.')
          router.refresh()
        }}
      >
        <div className="section-card-head">
          <div>
            <h2>Appearance &amp; Notification Settings</h2>
            <p>Choose your workspace theme and control which emails and alerts you receive.</p>
          </div>
          <button type="submit" className="primary-button" disabled={busy}>
            {icon('save')} Save Preferences
          </button>
        </div>
        {msg && (
          <div className="auth-success" role="status">
            {icon('check')}
            <span>{msg}</span>
          </div>
        )}
        <div className="profile-grid">
          <label className="full-span">
            <span>Workspace Theme</span>
            <select name="theme" value={theme} onChange={(e) => setTheme(e.target.value)}>
              <option value="light">Warm Light (Default)</option>
              <option value="dark">Forest Dark</option>
            </select>
          </label>
          <div className="full-span" style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginTop: '6px' }}>
            <strong style={{ fontSize: '12px', color: '#405A53' }}>Notification Preferences</strong>
            <label className="perm-check-item">
              <input type="checkbox" checked={notifyEmail} onChange={(e) => setNotifyEmail(e.target.checked)} />
              <span>Email reminders for follow-ups &amp; trial expiry</span>
            </label>
            <label className="perm-check-item">
              <input type="checkbox" checked={notifyInApp} onChange={(e) => setNotifyInApp(e.target.checked)} />
              <span>In-app notifications &amp; announcements</span>
            </label>
            <label className="perm-check-item">
              <input type="checkbox" checked={notifyBilling} onChange={(e) => setNotifyBilling(e.target.checked)} />
              <span>Billing, invoice &amp; payment alerts</span>
            </label>
          </div>
        </div>
      </form>

      <section className="section-card">
        <div className="section-card-head">
          <div>
            <h2>Account &amp; Workspace Shortcuts</h2>
            <p>Manage security, profile details, subscription billing, or contact support.</p>
          </div>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
          <Link href="/profile" className="map-button" style={{ flex: 'none', minHeight: '36px', padding: '0 14px', fontSize: '11px' }}>
            {icon('person')} Edit Profile
          </Link>
          <Link href="/profile?tab=password" className="map-button" style={{ flex: 'none', minHeight: '36px', padding: '0 14px', fontSize: '11px' }}>
            {icon('key')} Change Password
          </Link>
          <Link href="/billing" className="map-button" style={{ flex: 'none', minHeight: '36px', padding: '0 14px', fontSize: '11px' }}>
            {icon('receipt_long')} Billing &amp; Invoices
          </Link>
          <Link href="/support" className="map-button" style={{ flex: 'none', minHeight: '36px', padding: '0 14px', fontSize: '11px' }}>
            {icon('support_agent')} Help &amp; Support
          </Link>
        </div>
      </section>
    </div>
  )
}
