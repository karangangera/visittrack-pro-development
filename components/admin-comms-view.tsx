'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { adminBroadcastAnnouncement, adminUpdateEmailTemplate } from '@/app/actions/admin-v2'
import { DataPagination } from '@/components/ui-feedback'

type AnnouncementRow = { id: string; title: string; body: string; targetPlanCode: string | null; sendEmail: boolean; createdByEmail: string; createdAt: string }
type TemplateRow = { id: string; key: string; name: string; subject: string; bodyText: string; updatedAt: string }

const icon = (name: string) => (
  <span aria-hidden="true" className="material-symbols-outlined">
    {name}
  </span>
)

export default function AdminCommsView({
  announcements,
  templates,
}: {
  announcements: AnnouncementRow[]
  templates: TemplateRow[]
}) {
  const router = useRouter()
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [targetPlan, setTargetPlan] = useState('')
  const [sendEmailFlag, setSendEmailFlag] = useState(false)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const pageCount = Math.max(1, Math.ceil(announcements.length / pageSize))
  const safePage = Math.min(page, pageCount)
  const pagedAnnouncements = announcements.slice((safePage - 1) * pageSize, safePage * pageSize)

  async function run(fn: () => Promise<void>) {
    setBusy(true)
    setError('')
    setMsg('')
    try {
      await fn()
      router.refresh()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Action failed.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="convert-stack">
      {error && <div className="action-error" role="alert">{icon('error')}<span>{error}</span></div>}
      {msg && <div className="auth-success" role="status">{icon('check')}<span>{msg}</span></div>}

      <form
        className="section-card"
        onSubmit={(e) => {
          e.preventDefault()
          void run(async () => {
            const res = await adminBroadcastAnnouncement({
              title,
              body,
              targetPlanCode: targetPlan || null,
              sendEmailFlag,
            })
            setTitle('')
            setBody('')
            setMsg(`Broadcast delivered to ${res.recipients} user(s).`)
          })
        }}
      >
        <div className="section-card-head">
          <div>
            <h2>Broadcast Announcement</h2>
            <p>Send in-app notifications (and optional email) to all users or a specific plan.</p>
          </div>
          <button type="submit" className="primary-button" disabled={busy}>{icon('campaign')} Broadcast</button>
        </div>
        <div className="profile-grid">
          <label>
            <span>Title <span className="req-star">*</span></span>
            <input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. New Convert-to-Excel OCR upgrade" />
          </label>
          <label>
            <span>Target Audience</span>
            <select value={targetPlan} onChange={(e) => setTargetPlan(e.target.value)}>
              <option value="">All Active Users</option>
              <option value="TRIAL">Trial Plan Users</option>
              <option value="PLUS">Plus Plan Users</option>
              <option value="PRO">Pro Plan Users</option>
            </select>
          </label>
          <label className="full-span">
            <span>Message <span className="req-star">*</span></span>
            <textarea required rows={3} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Write announcement details..." />
          </label>
          <label style={{ flexDirection: 'row', alignItems: 'center', gap: '8px' }}>
            <input type="checkbox" style={{ width: 'auto', minHeight: 'auto' }} checked={sendEmailFlag} onChange={(e) => setSendEmailFlag(e.target.checked)} />
            <span>Also send via Email (SMTP)</span>
          </label>
        </div>
      </form>

      <section className="admin-table-card" style={{ marginTop: 0 }}>
        <div className="admin-section-heading">
          <div><h2>Recent Broadcasts</h2><p>{announcements.length} sent</p></div>
        </div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>TITLE</th><th>AUDIENCE</th><th>EMAIL</th><th>BY</th><th>DATE</th></tr></thead>
            <tbody>
              {pagedAnnouncements.map((a) => (
                <tr key={a.id}>
                  <td><strong>{a.title}</strong><br /><small>{a.body.slice(0, 90)}</small></td>
                  <td>{a.targetPlanCode || 'All users'}</td>
                  <td>{a.sendEmail ? 'Yes' : 'In-app only'}</td>
                  <td>{a.createdByEmail}</td>
                  <td className="numeric">{a.createdAt.slice(0, 10)}</td>
                </tr>
              ))}
              {announcements.length === 0 && <tr><td colSpan={5} className="empty-row">No announcements sent yet.</td></tr>}
            </tbody>
          </table>
        </div>
        <DataPagination
          totalItems={announcements.length}
          page={safePage}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
          label="announcements"
        />
      </section>

      <section className="section-card">
        <div className="section-card-head">
          <div>
            <h2>Email Templates</h2>
            <p>Edit system notification subjects and bodies.</p>
          </div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          {templates.map((tpl) => (
            <TemplateEditor
              key={tpl.id}
              tpl={tpl}
              busy={busy}
              onSave={(subject, bodyText) =>
                void run(async () => {
                  await adminUpdateEmailTemplate({ key: tpl.key, subject, bodyText })
                  setMsg(`Saved template "${tpl.name}".`)
                })
              }
            />
          ))}
        </div>
      </section>
    </div>
  )
}

function TemplateEditor({
  tpl,
  busy,
  onSave,
}: {
  tpl: TemplateRow
  busy: boolean
  onSave: (subject: string, bodyText: string) => void
}) {
  const [subject, setSubject] = useState(tpl.subject)
  const [bodyText, setBodyText] = useState(tpl.bodyText)

  return (
    <div style={{ border: '1px solid #EDE6D8', borderRadius: '10px', padding: '14px', background: '#FAF8F3' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
        <strong>{tpl.name} (<code>{tpl.key}</code>)</strong>
        <button type="button" className="map-button" style={{ flex: 'none' }} disabled={busy} onClick={() => onSave(subject, bodyText)}>
          Save Template
        </button>
      </div>
      <div className="profile-grid" style={{ gridTemplateColumns: '1fr' }}>
        <label>Subject <input value={subject} onChange={(e) => setSubject(e.target.value)} /></label>
        <label>Body <textarea rows={3} value={bodyText} onChange={(e) => setBodyText(e.target.value)} /></label>
      </div>
    </div>
  )
}
