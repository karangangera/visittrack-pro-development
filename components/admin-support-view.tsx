'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { adminReplySupportTicket } from '@/app/actions/admin-v2'
import { DataPagination } from '@/components/ui-feedback'

type TicketRow = {
  id: string
  userName: string
  userEmail: string
  subject: string
  category: string
  priority: string
  status: string
  message: string
  createdAt: string
  replies: { id: string; authorName: string; authorRole: string; message: string; createdAt: string }[]
}

const icon = (name: string) => (
  <span aria-hidden="true" className="material-symbols-outlined">
    {name}
  </span>
)

export default function AdminSupportView({ tickets }: { tickets: TicketRow[] }) {
  const router = useRouter()
  const [filter, setFilter] = useState('ALL')
  const [replyText, setReplyText] = useState<Record<string, string>>({})
  const [statusMap, setStatusMap] = useState<Record<string, string>>({})
  const [busyId, setBusyId] = useState('')
  const [msg, setMsg] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)

  const filtered = filter === 'ALL' ? tickets : tickets.filter((t) => t.status === filter)
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize))
  const safePage = Math.min(page, pageCount)
  const paged = filtered.slice((safePage - 1) * pageSize, safePage * pageSize)

  return (
    <div className="convert-stack">
      {msg && <div className="auth-success" role="status">{icon('check')}<span>{msg}</span></div>}
      <div className="filter-pills" style={{ alignSelf: 'flex-start' }}>
        {['ALL', 'OPEN', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'].map((s) => (
          <button type="button" key={s} className={filter === s ? 'filter-active' : ''} onClick={() => setFilter(s)}>
            {s}
          </button>
        ))}
      </div>

      {paged.map((t) => (
        <section key={t.id} className="section-card">
          <div className="section-card-head">
            <div>
              <h2>{t.subject}</h2>
              <p>{t.userName} ({t.userEmail}) · {t.category} · Priority: {t.priority}</p>
            </div>
            <span className={`status-chip ${t.status === 'RESOLVED' || t.status === 'CLOSED' ? 'status-complete' : 'status-live'}`}>
              {t.status}
            </span>
          </div>
          <p style={{ margin: '0 0 12px', fontSize: '13px', color: '#2B4640' }}>{t.message}</p>

          {t.replies.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '12px' }}>
              {t.replies.map((r) => (
                <div key={r.id} style={{ padding: '10px', borderRadius: '8px', background: '#FAF8F3', border: '1px solid #EDE6D8' }}>
                  <strong style={{ fontSize: '11px' }}>{r.authorName} ({r.authorRole})</strong>
                  <p style={{ margin: '4px 0 0', fontSize: '12px' }}>{r.message}</p>
                </div>
              ))}
            </div>
          )}

          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
            <input
              style={{ flex: 1, minWidth: '220px', minHeight: '36px', border: '1px solid #EDE6D8', borderRadius: '8px', padding: '0 10px', fontSize: '12px' }}
              placeholder="Write a reply..."
              value={replyText[t.id] ?? ''}
              onChange={(e) => setReplyText((cur) => ({ ...cur, [t.id]: e.target.value }))}
            />
            <select
              value={statusMap[t.id] ?? t.status}
              onChange={(e) => setStatusMap((cur) => ({ ...cur, [t.id]: e.target.value }))}
              style={{ minHeight: '36px', border: '1px solid #EDE6D8', borderRadius: '8px', padding: '0 8px', fontSize: '12px' }}
            >
              <option value="OPEN">OPEN</option>
              <option value="IN_PROGRESS">IN_PROGRESS</option>
              <option value="RESOLVED">RESOLVED</option>
              <option value="CLOSED">CLOSED</option>
            </select>
            <button
              type="button"
              className="primary-button"
              disabled={busyId === t.id}
              onClick={async () => {
                setBusyId(t.id)
                await adminReplySupportTicket({
                  ticketId: t.id,
                  message: replyText[t.id] ?? '',
                  status: statusMap[t.id] ?? t.status,
                })
                setReplyText((cur) => ({ ...cur, [t.id]: '' }))
                setMsg(`Updated ticket "${t.subject}".`)
                setBusyId('')
                router.refresh()
              }}
            >
              Send &amp; Update
            </button>
          </div>
        </section>
      ))}
      {filtered.length === 0 && (
        <section className="section-card"><p className="empty-row">No support tickets match this filter.</p></section>
      )}
      {filtered.length > 0 && (
        <section className="section-card" style={{ padding: 0 }}>
          <DataPagination
            totalItems={filtered.length}
            page={safePage}
            pageSize={pageSize}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
            label="tickets"
          />
        </section>
      )}
    </div>
  )
}
