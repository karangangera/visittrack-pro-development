'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { adminCreateCoupon, adminDeleteCoupon, adminToggleCoupon } from '@/app/actions/admin-v2'
import { DataPagination } from '@/components/ui-feedback'

type CouponRow = {
  id: string
  code: string
  description: string | null
  discountType: string
  discountValue: number
  validFrom: string | null
  validUntil: string | null
  usageLimit: number | null
  usedCount: number
  applicablePlanCodes: string
  isActive: boolean
}

const icon = (name: string) => (
  <span aria-hidden="true" className="material-symbols-outlined">
    {name}
  </span>
)

export default function AdminCouponsView({ coupons }: { coupons: CouponRow[] }) {
  const router = useRouter()
  const [code, setCode] = useState('')
  const [description, setDescription] = useState('')
  const [discountType, setDiscountType] = useState<'PERCENT' | 'FLAT'>('PERCENT')
  const [discountValue, setDiscountValue] = useState('20')
  const [validUntil, setValidUntil] = useState('')
  const [usageLimit, setUsageLimit] = useState('100')
  const [applicablePlans, setApplicablePlans] = useState<string[]>(['PLUS', 'PRO'])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [msg, setMsg] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const pageCount = Math.max(1, Math.ceil(coupons.length / pageSize))
  const safePage = Math.min(page, pageCount)
  const pagedCoupons = coupons.slice((safePage - 1) * pageSize, safePage * pageSize)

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
            await adminCreateCoupon({
              code,
              description,
              discountType,
              discountValue: Number(discountValue),
              validUntil: validUntil || undefined,
              usageLimit: usageLimit ? Number(usageLimit) : null,
              applicablePlanCodes: applicablePlans,
            })
            setCode('')
            setDescription('')
            setMsg('Coupon created.')
          })
        }}
      >
        <div className="section-card-head">
          <div>
            <h2>Create Discount Coupon</h2>
            <p>Percent or flat INR discount codes redeemable on the Upgrade Plan page.</p>
          </div>
          <button type="submit" className="primary-button" disabled={busy}>{icon('add')} Create Coupon</button>
        </div>
        <div className="profile-grid">
          <label>
            <span>Coupon Code <span className="req-star">*</span></span>
            <input required value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="e.g. LAUNCH25" />
          </label>
          <label>
            <span>Description</span>
            <input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Launch offer 25% off" />
          </label>
          <label>
            <span>Discount Type</span>
            <select value={discountType} onChange={(e) => setDiscountType(e.target.value as 'PERCENT' | 'FLAT')}>
              <option value="PERCENT">Percent (%)</option>
              <option value="FLAT">Flat Amount (Rs)</option>
            </select>
          </label>
          <label>
            <span>Discount Value <span className="req-star">*</span></span>
            <input required type="number" min={1} value={discountValue} onChange={(e) => setDiscountValue(e.target.value)} />
          </label>
          <label>
            <span>Valid Until</span>
            <input type="date" value={validUntil} onChange={(e) => setValidUntil(e.target.value)} />
          </label>
          <label>
            <span>Usage Limit (blank for unlimited)</span>
            <input type="number" min={1} value={usageLimit} onChange={(e) => setUsageLimit(e.target.value)} />
          </label>
          <label className="full-span">
            <span>Applicable Plans</span>
            <div style={{ display: 'flex', gap: '14px', paddingTop: '6px' }}>
              {['PLUS', 'PRO'].map((p) => (
                <label key={p} style={{ flexDirection: 'row', alignItems: 'center', gap: '6px' }}>
                  <input
                    type="checkbox"
                    style={{ width: 'auto', minHeight: 'auto' }}
                    checked={applicablePlans.includes(p)}
                    onChange={(e) =>
                      setApplicablePlans((cur) => (e.target.checked ? [...cur, p] : cur.filter((x) => x !== p)))
                    }
                  />
                  {p}
                </label>
              ))}
            </div>
          </label>
        </div>
      </form>

      <section className="admin-table-card" style={{ marginTop: 0 }}>
        <div className="admin-section-heading">
          <div>
            <h2>Active &amp; Past Coupons</h2>
            <p>{coupons.length} coupon(s)</p>
          </div>
        </div>
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th>CODE</th><th>DISCOUNT</th><th>PLANS</th><th>USED / LIMIT</th><th>VALID UNTIL</th><th>STATUS</th><th>ACTIONS</th></tr>
            </thead>
            <tbody>
              {pagedCoupons.map((c) => (
                <tr key={c.id}>
                  <td><strong>{c.code}</strong><br /><small>{c.description}</small></td>
                  <td className="numeric">{c.discountType === 'PERCENT' ? `${c.discountValue}%` : `Rs ${c.discountValue}`}</td>
                  <td>{c.applicablePlanCodes}</td>
                  <td className="numeric">{c.usedCount} / {c.usageLimit ?? '∞'}</td>
                  <td className="numeric">{c.validUntil ? c.validUntil.slice(0, 10) : 'No expiry'}</td>
                  <td><span className={`status-chip ${c.isActive ? 'status-complete' : 'status-disabled'}`}>{c.isActive ? 'Active' : 'Paused'}</span></td>
                  <td>
                    <div className="admin-actions">
                      <button type="button" onClick={() => void run(() => adminToggleCoupon(c.id, !c.isActive).then(() => setMsg('Updated coupon.')))}>
                        {icon(c.isActive ? 'pause' : 'play_arrow')}
                      </button>
                      <button type="button" onClick={() => void run(() => adminDeleteCoupon(c.id).then(() => setMsg('Deleted coupon.')))}>
                        {icon('delete')}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {coupons.length === 0 && <tr><td colSpan={7} className="empty-row">No coupons created yet.</td></tr>}
            </tbody>
          </table>
        </div>
        <DataPagination
          totalItems={coupons.length}
          page={safePage}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
          label="coupons"
        />
      </section>
    </div>
  )
}
