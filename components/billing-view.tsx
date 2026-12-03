'use client'

import Link from 'next/link'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { DataPagination } from '@/components/ui-feedback'

export type PaymentRow = {
  id: string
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

export default function BillingView({
  planName,
  planCode,
  status,
  billingCycle,
  expiryDate,
  daysRemaining,
  autoRenew,
  payments,
}: {
  planName: string
  planCode: string
  status: string
  billingCycle: string
  expiryDate: string
  daysRemaining: number
  autoRenew: boolean
  payments: PaymentRow[]
}) {
  const router = useRouter()
  const [renewState, setRenewState] = useState(autoRenew)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const pageCount = Math.max(1, Math.ceil(payments.length / pageSize))
  const safePage = Math.min(page, pageCount)
  const pagedPayments = payments.slice((safePage - 1) * pageSize, safePage * pageSize)

  async function cancelAutoRenew() {
    setBusy(true)
    setError('')
    setMsg('')
    try {
      const res = await fetch('/api/billing/cancel-auto-renew', { method: 'POST' })
      if (!res.ok) {
        const b = await res.json().catch(() => ({}))
        throw new Error(b.error || 'Could not cancel auto-renew.')
      }
      setRenewState(false)
      setMsg('Auto-renewal has been cancelled. Your current period remains active until expiry.')
      router.refresh()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to update auto-renew.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="convert-stack">
      {error && <div className="action-error" role="alert">{icon('error')}<span>{error}</span></div>}
      {msg && <div className="auth-success" role="status">{icon('check')}<span>{msg}</span></div>}

      <section className="section-card">
        <div className="section-card-head">
          <div>
            <h2>Current Subscription</h2>
            <p>Manage renewal preferences, view trial/plan days left, and upgrade anytime.</p>
          </div>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <Link href="/upgrade" className="primary-button">
              {icon('workspace_premium')} Upgrade / Change Plan
            </Link>
            {renewState && status === 'ACTIVE' && (
              <button type="button" className="map-button" disabled={busy} onClick={cancelAutoRenew}>
                {busy ? 'Cancelling…' : 'Cancel auto-renew'}
              </button>
            )}
          </div>
        </div>
        <div className="billing-summary-grid">
          <div>
            <small>ACTIVE PLAN</small>
            <strong>{planName} ({planCode})</strong>
          </div>
          <div>
            <small>STATUS</small>
            <strong>{status}</strong>
          </div>
          <div>
            <small>BILLING CYCLE</small>
            <strong>{billingCycle}</strong>
          </div>
          <div>
            <small>{status === 'TRIAL' ? 'TRIAL DAYS LEFT' : 'RENEWAL / EXPIRY DATE'}</small>
            <strong>
              {status === 'TRIAL'
                ? `${daysRemaining} days left`
                : new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium' }).format(new Date(expiryDate))}
            </strong>
          </div>
          <div>
            <small>BILLING MODEL</small>
            <strong>One-time order{renewState ? ' · Auto-renew' : ' · Manual renew'}</strong>
          </div>
        </div>
      </section>

      <section className="logs-card" style={{ marginTop: 0 }}>
        <div className="logs-header">
          <div className="logs-title">
            {icon('receipt_long')}
            <div>
              <h2>Payment History &amp; Invoices</h2>
              <span>{payments.length} transaction(s)</span>
            </div>
          </div>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>DATE (IST)</th>
                <th>INVOICE #</th>
                <th>PLAN</th>
                <th>CYCLE</th>
                <th>GROSS</th>
                <th>DISCOUNT</th>
                <th>PAID</th>
                <th>STATUS</th>
                <th>INVOICE PDF</th>
              </tr>
            </thead>
            <tbody>
              {pagedPayments.map((p) => (
                <tr key={p.id}>
                  <td className="numeric">
                    {new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium' }).format(new Date(p.createdAt))}
                  </td>
                  <td className="numeric">{p.invoiceNumber || '—'}</td>
                  <td><strong>{p.planName}</strong></td>
                  <td>{p.billingCycle}</td>
                  <td className="numeric">Rs {p.amountInr}</td>
                  <td className="numeric">{p.discountInr > 0 ? `- Rs ${p.discountInr}` : '—'}</td>
                  <td className="numeric duration-cell">Rs {p.finalAmountInr}</td>
                  <td>
                    <span className={`status-chip ${p.status === 'PAID' ? 'status-complete' : p.status === 'CREATED' ? 'status-live' : 'status-disabled'}`}>
                      {p.status}
                    </span>
                  </td>
                  <td>
                    {p.status === 'PAID' ? (
                      <a href={`/api/invoices/${p.id}`} className="map-button" style={{ flex: 'none' }}>
                        {icon('download')} PDF
                      </a>
                    ) : (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                        <span title={p.failureReason || undefined}>{p.failureReason || 'Pending'}</span>
                        <Link href="/upgrade" className="map-button" style={{ flex: 'none', padding: '0 8px', minHeight: '26px' }}>
                          Retry
                        </Link>
                      </span>
                    )}
                  </td>
                </tr>
              ))}
              {payments.length === 0 && (
                <tr>
                  <td colSpan={9} className="empty-row">No payments recorded yet.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <DataPagination
          totalItems={payments.length}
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
