'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createSupportTicket } from '@/app/actions/user-pages'
import { DataPagination } from '@/components/ui-feedback'

type TicketItem = {
  id: string
  subject: string
  category: string
  priority: string
  status: string
  message: string
  createdAt: string
  replies: { id: string; authorName: string; authorRole: string; message: string; createdAt: string }[]
}

const FAQS = [
  { q: 'How does the Day Streak work?', a: 'Your streak counts distinct days with at least one punch-in. A gap of up to 3 consecutive days keeps your streak alive; 4 consecutive missed days resets it to 0.' },
  { q: 'Are files uploaded to Convert to Excel stored on the server?', a: 'No. Files are processed in memory only and discarded immediately after generating your .xlsx file. Only usage metadata is recorded.' },
  { q: 'How are break times calculated?', a: 'Breaks are tracked live to the exact second (HH:MM:SS) and saved accurately in your visit logs and Excel reports.' },
  { q: 'How do I upgrade or cancel auto-renewal?', a: 'Open Upgrade & Billing to compare plans, apply coupons, pay via Razorpay, download PDF invoices, or cancel auto-renewal anytime.' },
]

const icon = (name: string) => (
  <span aria-hidden="true" className="material-symbols-outlined">
    {name}
  </span>
)

export default function SupportView({
  tickets,
  hasPrioritySupport,
  supportEmail,
}: {
  tickets: TicketItem[]
  hasPrioritySupport: boolean
  supportEmail?: string
}) {
  const router = useRouter()
  const [subject, setSubject] = useState('')
  const [category, setCategory] = useState('GENERAL')
  const [priority, setPriority] = useState(hasPrioritySupport ? 'HIGH' : 'NORMAL')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const pageCount = Math.max(1, Math.ceil(tickets.length / pageSize))
  const safePage = Math.min(page, pageCount)
  const pagedTickets = tickets.slice((safePage - 1) * pageSize, safePage * pageSize)

  return (
    <div className="convert-stack">
      <section className="section-card">
        <div className="section-card-head">
          <div>
            <h2>Frequently Asked Questions</h2>
            <p>Quick answers about streaks, reports, billing, and Convert to Excel.</p>
          </div>
          {hasPrioritySupport && <span className="status-chip status-complete">Priority Support Active</span>}
        </div>
        {supportEmail && (
          <div className="subscription-notice" style={{ marginBottom: '14px' }}>
            {icon('mail')}
            <span>
              Need to connect directly for urgent support or account queries? Reach out at{' '}
              <a href={`mailto:${supportEmail}`} style={{ fontWeight: 700, textDecoration: 'underline' }}>
                {supportEmail}
              </a>
            </span>
          </div>
        )}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          {FAQS.map((f) => (
            <details key={f.q} style={{ border: '1px solid #EDE6D8', borderRadius: '10px', padding: '12px', background: '#FAF8F3' }}>
              <summary style={{ fontWeight: 700, fontSize: '13px', cursor: 'pointer' }}>{f.q}</summary>
              <p style={{ margin: '8px 0 0', fontSize: '12px', color: '#405A53', lineHeight: 1.6 }}>{f.a}</p>
            </details>
          ))}
        </div>
      </section>

      <form
        className="section-card"
        onSubmit={async (e) => {
          e.preventDefault()
          setBusy(true)
          setError('')
          setMsg('')
          try {
            await createSupportTicket({ subject, category, priority, message })
            setSubject('')
            setMessage('')
            setMsg('Support ticket submitted. Our team will respond shortly.')
            router.refresh()
          } catch (err) {
            setError(err instanceof Error ? err.message : 'Failed to submit ticket.')
          } finally {
            setBusy(false)
          }
        }}
      >
        <div className="section-card-head">
          <div><h2>Raise a Support Ticket</h2><p>Reaches the Super Admin Support Inbox directly.</p></div>
          <button type="submit" className="primary-button" disabled={busy}>{icon('send')} Submit Ticket</button>
        </div>
        {error && <div className="action-error" role="alert">{icon('error')}<span>{error}</span></div>}
        {msg && <div className="auth-success" role="status">{icon('check')}<span>{msg}</span></div>}
        <div className="profile-grid">
          <label>
            <span>Subject <span className="req-star">*</span></span>
            <input required value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Brief summary of your issue" />
          </label>
          <label>
            <span>Category</span>
            <select value={category} onChange={(e) => setCategory(e.target.value)}>
              <option value="GENERAL">General Question</option>
              <option value="BILLING">Billing &amp; Plans</option>
              <option value="EXCEL">Convert to Excel</option>
              <option value="BUG">Bug Report</option>
            </select>
          </label>
          <label>
            <span>Priority</span>
            <select value={priority} onChange={(e) => setPriority(e.target.value)}>
              <option value="LOW">Low</option>
              <option value="NORMAL">Normal</option>
              {hasPrioritySupport && <option value="HIGH">High (Pro Priority)</option>}
            </select>
          </label>
          <label className="full-span">
            <span>Message <span className="req-star">*</span></span>
            <textarea required rows={3} minLength={10} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Describe your issue or feedback in detail..." />
          </label>
        </div>
      </form>

      <section className="section-card">
        <div className="section-card-head"><div><h2>My Tickets ({tickets.length})</h2><p>Track status and admin replies</p></div></div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
          {pagedTickets.map((t) => (
            <div key={t.id} style={{ border: '1px solid #EDE6D8', borderRadius: '10px', padding: '14px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <strong>{t.subject}</strong>
                <span className={`status-chip ${t.status === 'RESOLVED' || t.status === 'CLOSED' ? 'status-complete' : 'status-live'}`}>{t.status}</span>
              </div>
              <p style={{ margin: '6px 0', fontSize: '12px', color: '#405A53' }}>{t.message}</p>
              {t.replies.map((r) => (
                <div key={r.id} style={{ marginTop: '8px', padding: '8px 10px', background: '#E6F4F1', borderRadius: '8px', fontSize: '12px' }}>
                  <strong>{r.authorName}:</strong> {r.message}
                </div>
              ))}
            </div>
          ))}
          {tickets.length === 0 && <p className="empty-row">No support tickets raised yet.</p>}
        </div>
        {tickets.length > 0 && (
          <DataPagination
            totalItems={tickets.length}
            page={safePage}
            pageSize={pageSize}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
            label="tickets"
          />
        )}
      </section>
    </div>
  )
}
