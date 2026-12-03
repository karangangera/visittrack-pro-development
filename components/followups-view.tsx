'use client'

import Link from 'next/link'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { createFollowUp, deleteFollowUp, toggleFollowUpStatus } from '@/app/actions/user-pages'
import { DataPagination } from '@/components/ui-feedback'

type FollowUpItem = {
  id: string
  companyId: string
  companyName: string
  title: string
  notes: string | null
  dueAt: string
  status: string
}

const icon = (name: string) => (
  <span aria-hidden="true" className="material-symbols-outlined">
    {name}
  </span>
)

export default function FollowUpsView({
  hasAccess,
  companies,
  items,
  canCreate = true,
  canUpdate = true,
  canDelete = true,
}: {
  hasAccess: boolean
  companies: { id: string; name: string }[]
  items: FollowUpItem[]
  canCreate?: boolean
  canUpdate?: boolean
  canDelete?: boolean
}) {
  const router = useRouter()
  const [companyId, setCompanyId] = useState(companies[0]?.id ?? '')
  const [title, setTitle] = useState('')
  const [dueAt, setDueAt] = useState('')
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [msg, setMsg] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)

  if (!hasAccess) {
    return (
      <section className="locked-feature-card">
        <span className="locked-icon">{icon('lock')}</span>
        <h2>Follow-ups &amp; Reminders is a Plus &amp; Pro Feature</h2>
        <p>Schedule follow-up calls and visits for your companies with due/overdue tracking and reminders.</p>
        <Link href="/upgrade" className="primary-button">{icon('workspace_premium')} Upgrade Plan</Link>
      </section>
    )
  }

  const nowIso = new Date().toISOString()
  const pageCount = Math.max(1, Math.ceil(items.length / pageSize))
  const safePage = Math.min(page, pageCount)
  const pagedItems = items.slice((safePage - 1) * pageSize, safePage * pageSize)

  return (
    <div className="convert-stack">
      {error && <div className="action-error" role="alert">{icon('error')}<span>{error}</span></div>}
      {msg && <div className="auth-success" role="status">{icon('check')}<span>{msg}</span></div>}

      {canCreate && (
        <form
          className="section-card"
          onSubmit={async (e) => {
            e.preventDefault()
            setBusy(true)
            setError('')
            setMsg('')
            try {
              await createFollowUp({ companyId, title, dueAt, notes })
              setTitle('')
              setDueAt('')
              setNotes('')
              setMsg('Follow-up reminder scheduled.')
              router.refresh()
            } catch (err) {
              setError(err instanceof Error ? err.message : 'Could not schedule follow-up.')
            } finally {
              setBusy(false)
            }
          }}
        >
          <div className="section-card-head">
            <div>
              <h2>Schedule Follow-up</h2>
              <p>Pick a company, title, and due date/time.</p>
            </div>
            <button type="submit" className="primary-button" disabled={busy || !companies.length}>{icon('add')} Schedule</button>
          </div>
          <div className="profile-grid">
            <label>
              <span>Company <span className="req-star">*</span></span>
              <select required value={companyId} onChange={(e) => setCompanyId(e.target.value)}>
                {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>
            <label>
              <span>Due Date &amp; Time <span className="req-star">*</span></span>
              <input required type="datetime-local" value={dueAt} onChange={(e) => setDueAt(e.target.value)} />
            </label>
            <label>
              <span>Follow-up Title <span className="req-star">*</span></span>
              <input required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Send revised quotation" />
            </label>
            <label>
              <span>Notes</span>
              <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional context" />
            </label>
          </div>
        </form>
      )}

      <section className="admin-table-card" style={{ marginTop: 0 }}>
        <div className="admin-section-heading">
          <div><h2>Your Follow-ups</h2><p>{items.length} scheduled item(s)</p></div>
        </div>
        <div className="table-wrap">
          <table>
            <thead><tr><th>COMPANY</th><th>TITLE</th><th>DUE</th><th>STATE</th><th>ACTIONS</th></tr></thead>
            <tbody>
              {pagedItems.map((item) => {
                const overdue = item.status === 'PENDING' && item.dueAt < nowIso
                return (
                  <tr key={item.id}>
                    <td><strong>{item.companyName}</strong></td>
                    <td>{item.title}{item.notes ? <><br /><small>{item.notes}</small></> : null}</td>
                    <td className="numeric">{item.dueAt.slice(0, 16).replace('T', ' ')}</td>
                    <td>
                      <span className={`status-chip ${item.status === 'COMPLETED' ? 'status-complete' : overdue ? 'status-disabled' : 'status-live'}`}>
                        {item.status === 'COMPLETED' ? 'Completed' : overdue ? 'Overdue' : 'Due'}
                      </span>
                    </td>
                    <td>
                      <div className="admin-actions">
                        {canUpdate && (
                          <button
                            type="button"
                            title={item.status === 'COMPLETED' ? 'Reopen' : 'Mark complete'}
                            onClick={async () => {
                              await toggleFollowUpStatus(item.id, item.status === 'COMPLETED' ? 'PENDING' : 'COMPLETED')
                              router.refresh()
                            }}
                          >
                            {icon(item.status === 'COMPLETED' ? 'undo' : 'check')}
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            title="Delete"
                            onClick={async () => {
                              await deleteFollowUp(item.id)
                              router.refresh()
                            }}
                          >
                            {icon('delete')}
                          </button>
                        )}
                        {!canUpdate && !canDelete && <span>—</span>}
                      </div>
                    </td>
                  </tr>
                )
              })}
              {items.length === 0 && <tr><td colSpan={5} className="empty-row">No follow-ups scheduled yet.</td></tr>}
            </tbody>
          </table>
        </div>
        <DataPagination
          totalItems={items.length}
          page={safePage}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
          label="follow-ups"
        />
      </section>
    </div>
  )
}
