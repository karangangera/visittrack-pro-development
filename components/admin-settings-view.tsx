'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { adminSaveSettings } from '@/app/actions/admin-v2'

const icon = (name: string) => (
  <span aria-hidden="true" className="material-symbols-outlined">
    {name}
  </span>
)

export default function AdminSettingsView({
  initialSettings,
  envStatus,
}: {
  initialSettings: Record<string, string>
  envStatus: { smtpConfigured: boolean; razorpayConfigured: boolean; ocrMode: string }
}) {
  const router = useRouter()
  const [appName, setAppName] = useState(initialSettings.app_name || 'TrackzySoft')
  const [supportEmail, setSupportEmail] = useState(initialSettings.support_email || '')
  const [defaultTrialDays, setDefaultTrialDays] = useState(initialSettings.default_trial_days || '60')
  const [maxUploadMb, setMaxUploadMb] = useState(initialSettings.max_upload_mb || '10')
  const [maintenanceMode, setMaintenanceMode] = useState(initialSettings.maintenance_mode === 'true')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')

  return (
    <div className="convert-stack">
      {msg && <div className="auth-success" role="status">{icon('check')}<span>{msg}</span></div>}

      <section className="section-card">
        <div className="section-card-head">
          <div>
            <h2>Secrets &amp; Integration Status (Environment Variables)</h2>
            <p>Sensitive credentials live in environment variables and are never stored in source code.</p>
          </div>
        </div>
        <div className="billing-summary-grid">
          <div><small>SMTP EMAIL</small><strong>{envStatus.smtpConfigured ? 'Configured via SMTP_*' : 'Dev Log Mode (set SMTP_* in .env)'}</strong></div>
          <div><small>RAZORPAY</small><strong>{envStatus.razorpayConfigured ? 'Configured via RAZORPAY_*' : 'Missing keys (set RAZORPAY_* in .env)'}</strong></div>
          <div><small>OCR ENGINE</small><strong>{envStatus.ocrMode}</strong></div>
        </div>
      </section>

      <form
        className="section-card"
        onSubmit={async (e) => {
          e.preventDefault()
          setBusy(true)
          setMsg('')
          await adminSaveSettings({
            app_name: appName,
            support_email: supportEmail,
            default_trial_days: defaultTrialDays,
            max_upload_mb: maxUploadMb,
            maintenance_mode: maintenanceMode ? 'true' : 'false',
          })
          setBusy(false)
          setMsg('Platform settings saved.')
          router.refresh()
        }}
      >
        <div className="section-card-head">
          <div>
            <h2>Platform Defaults &amp; Maintenance Mode</h2>
            <p>Configure upload limits, global trial days, and maintenance banner.</p>
          </div>
          <button type="submit" className="primary-button" disabled={busy}>{icon('save')} Save Settings</button>
        </div>
        <div className="profile-grid">
          <label><span>Application Name</span><input value={appName} onChange={(e) => setAppName(e.target.value)} /></label>
          <label><span>Support Contact Email</span><input type="email" value={supportEmail} onChange={(e) => setSupportEmail(e.target.value)} /></label>
          <label><span>Default Trial Days</span><input type="number" min={1} max={365} value={defaultTrialDays} onChange={(e) => setDefaultTrialDays(e.target.value)} /></label>
          <label><span>Max Upload Size (MB) for Convert-to-Excel</span><input type="number" min={1} max={50} value={maxUploadMb} onChange={(e) => setMaxUploadMb(e.target.value)} /></label>
          <label className="full-span" style={{ flexDirection: 'row', alignItems: 'center', gap: '8px' }}>
            <input type="checkbox" style={{ width: 'auto', minHeight: 'auto' }} checked={maintenanceMode} onChange={(e) => setMaintenanceMode(e.target.checked)} />
            <span>Enable Maintenance Mode (displays maintenance banner to non-admin users)</span>
          </label>
        </div>
      </form>
    </div>
  )
}
