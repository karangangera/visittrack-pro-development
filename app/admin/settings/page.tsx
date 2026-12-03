import AdminShell from '@/components/admin-shell'
import AdminSettingsView from '@/components/admin-settings-view'
import { db } from '@/lib/db'
import { platformSettings } from '@/lib/db/schema'
import { requireAdminPage } from '@/lib/admin-rbac'
import { getRazorpayCredentials } from '@/lib/razorpay'

export const dynamic = 'force-dynamic'

export default async function AdminSettingsPage() {
  const actor = await requireAdminPage('settings.manage')
  const rows = await db.select().from(platformSettings)
  const settings = Object.fromEntries(rows.map((r) => [r.key, r.value]))
  const rzp = getRazorpayCredentials()

  return (
    <AdminShell
      actor={{
        id: actor.id,
        name: actor.name,
        email: actor.email,
        role: actor.role,
        permissions: Array.from(actor.permissions),
      }}
      title="Platform Settings"
      subtitle="Manage SMTP & Razorpay integration status, upload limits, app defaults, and maintenance mode."
    >
      <AdminSettingsView
        initialSettings={settings}
        envStatus={{
          smtpConfigured: Boolean(process.env.SMTP_HOST?.trim()),
          razorpayConfigured: rzp.isConfigured,
          ocrMode: process.env.OCR_API_KEY ? 'External OCR + Local Tesseract.js' : 'Local Tesseract.js (Built-in)',
        }}
      />
    </AdminShell>
  )
}
