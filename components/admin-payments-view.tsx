'use client'

import { useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { adminMarkPaymentRefunded, adminSendPaymentReminder } from '@/app/actions/admin-v2'
import { DataPagination } from '@/components/ui-feedback'

type PaymentItem = {
  id: string
  userName: string
  userEmail: string
  planName: string
  billingCycle: string
  amountInr: number
  discountInr: number
  finalAmountInr: number
  status: string
  invoiceNumber: string | null
  failureReason: string | null
  createdAt: string
}

const icon = (name: string) => (
  <span aria-hidden="true" className="material-symbols-outlined">
    {name}
  </span>
)

export default function AdminPaymentsView({ payments }: { payments: PaymentItem[] }) {
  const router = useRouter()
  const [filter, setFilter] = useState('ALL')
  const [msg, setMsg] = useState('')
  const [busyId, setBusyId] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)

  const filtered = useMemo(
    () => (filter === 'ALL' ? payments : payments.filter((p) => p.status === filter)),
    [payments, filter],
  )
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize))
  const safePage = Math.min(page, pageCount)
  const paged = filtered.slice((safePage - 1) * pageSize, safePage * pageSize)

  return (
    <div className="convert-stack">
      {msg && <div className="auth-success" role="status">{icon('check')}<span>{msg}</span></div>}
      <div className="filter-pills" style={{ alignSelf: 'flex-start' }}>
        {['ALL', 'PAID', 'FAILED', 'CANCELLED', 'REFUNDED', 'CREATED'].map((s) => (
          <button type="button" key={s} className={filter === s ? 'filter-active' : ''} onClick={() => setFilter(s)}>
            {s}
          </button>
        ))}
      </div>

      <section className="admin-table-card" style={{ marginTop: 0 }}>
        <div className="admin-section-heading">
          <div>
            <h2>Payments &amp; Invoices</h2>
            <p>{filtered.length} payment record(s)</p>
          </div>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th>DATE</th><th>USER</th><th>PLAN</th><th>AMOUNT</th><th>INVOICE</th><th>STATUS</th><th>ACTIONS</th></tr>
            </thead>
            <tbody>
              {paged.map((p) => (
                <tr key={p.id}>
                  <td className="numeric">{p.createdAt.slice(0, 10)}</td>
                  <td><strong>{p.userName}</strong><br /><small>{p.userEmail}</small></td>
                  <td>{p.planName} ({p.billingCycle})</td>
                  <td className="numeric">Rs {p.finalAmountInr} {p.discountInr > 0 ? `(disc ${p.discountInr})` : ''}</td>
                  <td className="numeric">{p.invoiceNumber || '—'}</td>
                  <td>
                    <span className={`status-chip ${p.status === 'PAID' ? 'status-complete' : p.status === 'FAILED' ? 'status-disabled' : 'status-live'}`}>
                      {p.status}
                    </span>
                  </td>
                  <td>
                    <div className="admin-actions">
                      {p.status === 'PAID' && (
                        <>
                          <a href={`/api/invoices/${p.id}`} title="Download PDF invoice" className="map-button" style={{ flex: 'none', minHeight: '26px', padding: '0 6px' }}>
                            {icon('download')}
                          </a>
                          <button
                            type="button"
                            title="Mark Refunded"
                            disabled={busyId === p.id}
                            onClick={async () => {
                              setBusyId(p.id)
                              await adminMarkPaymentRefunded(p.id)
                              setMsg('Marked as refunded.')
                              setBusyId('')
                              router.refresh()
                            }}
                          >
                            {icon('undo')}
                          </button>
                        </>
                      )}
                      {p.status === 'FAILED' && (
                        <button
                          type="button"
                          title="Send payment reminder"
                          disabled={busyId === p.id}
                          onClick={async () => {
                            setBusyId(p.id)
                            await adminSendPaymentReminder(p.id)
                            setMsg(`Reminder sent to ${p.userEmail}.`)
                            setBusyId('')
                          }}
                        >
                          {icon('mail')}
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && <tr><td colSpan={7} className="empty-row">No payments match this filter.</td></tr>}
            </tbody>
          </table>
        </div>
        <DataPagination
          totalItems={filtered.length}
          page={safePage}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
          label="payments"
        />
      </section>
    </div>
  )
}
