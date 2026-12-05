'use client'

import Link from 'next/link'
import { useState } from 'react'
import { useRouter } from 'next/navigation'

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => {
      open: () => void
      on: (event: string, cb: (resp: unknown) => void) => void
    }
  }
}

export type PlanCardData = {
  id: string
  code: string
  name: string
  description: string | null
  monthlyPriceInr: number
  monthlyDiscountInr?: number
  yearlyPriceInr: number
  yearlyDiscountPct: number
  trialDays: number
  isHighlighted: boolean
  features: { key: string; name: string; displayValue: string; enabled: boolean }[]
}

const icon = (name: string) => (
  <span aria-hidden="true" className="material-symbols-outlined">
    {name}
  </span>
)

async function loadRazorpayScript(): Promise<boolean> {
  if (typeof window === 'undefined') return false
  if (window.Razorpay) return true
  return await new Promise((resolve) => {
    const script = document.createElement('script')
    script.src = 'https://checkout.razorpay.com/v1/checkout.js'
    script.onload = () => resolve(true)
    script.onerror = () => resolve(false)
    document.body.appendChild(script)
  })
}

export default function UpgradeView({
  plans,
  currentPlanCode,
  subscriptionStatus,
  daysRemaining,
  razorpayConfigured,
  customer,
  whatsappNumber,
}: {
  plans: PlanCardData[]
  currentPlanCode: string
  subscriptionStatus: string
  daysRemaining: number
  razorpayConfigured: boolean
  customer: { name: string; email: string }
  whatsappNumber: string
}) {
  const router = useRouter()
  const [billingCycle, setBillingCycle] = useState<'MONTHLY' | 'YEARLY'>('MONTHLY')
  const [couponInput, setCouponInput] = useState('')
  const [appliedCoupon, setAppliedCoupon] = useState<{
    code: string
    planCode: string
    discountInr: number
    finalAmountInr: number
  } | null>(null)
  const [couponError, setCouponError] = useState('')
  const [payingPlan, setPayingPlan] = useState('')
  const [error, setError] = useState('')
  const [successInfo, setSuccessInfo] = useState<{ message: string; paymentId?: string } | null>(null)

  async function applyCoupon(targetPlanCode: string) {
    setCouponError('')
    setAppliedCoupon(null)
    if (!couponInput.trim()) return
    try {
      const res = await fetch('/api/coupons/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: couponInput.trim(), planCode: targetPlanCode, billingCycle }),
      })
      const data = await res.json()
      if (!res.ok) {
        setCouponError(data.error || 'Invalid coupon')
        return
      }
      setAppliedCoupon({
        code: data.code,
        planCode: targetPlanCode,
        discountInr: data.discountInr,
        finalAmountInr: data.finalAmountInr,
      })
    } catch {
      setCouponError('Could not validate coupon.')
    }
  }

  async function handleCheckout(plan: PlanCardData) {
    setError('')
    setSuccessInfo(null)
    setPayingPlan(plan.code)
    try {
      const res = await fetch('/api/payments/create-order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          planCode: plan.code,
          billingCycle,
          couponCode: appliedCoupon?.planCode === plan.code ? appliedCoupon.code : couponInput.trim(),
        }),
      })
      const orderData = await res.json()
      if (!res.ok) {
        throw new Error(orderData.error || 'Could not start checkout.')
      }

      const loaded = await loadRazorpayScript()
      if (!loaded || !window.Razorpay) {
        throw new Error('Could not load Razorpay checkout script. Check network access.')
      }

      const rzp = new window.Razorpay({
        key: orderData.keyId,
        amount: orderData.amountPaise,
        currency: orderData.currency,
        name: 'TrackzySoft',
        description: `${plan.name} (${billingCycle})`,
        order_id: orderData.orderId,
        prefill: orderData.prefill,
        theme: { color: '#0B4F4A' },
        handler: async (response: { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string }) => {
          const verifyRes = await fetch('/api/payments/verify', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(response),
          })
          const verifyBody = await verifyRes.json()
          if (!verifyRes.ok) {
            setError(verifyBody.error || 'Payment verification failed.')
            setPayingPlan('')
            return
          }
          setSuccessInfo({
            message: `Payment verified! ${plan.name} (${billingCycle.toLowerCase()}) is now active (Invoice: ${verifyBody.invoiceNumber}).`,
            paymentId: verifyBody.paymentId,
          })
          setPayingPlan('')
          router.refresh()
        },
        modal: {
          ondismiss: async () => {
            await fetch('/api/payments/fail', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ razorpay_order_id: orderData.orderId, cancelled: true }),
            })
            setPayingPlan('')
          },
        },
      })
      rzp.on('payment.failed', async (resp: unknown) => {
        const desc =
          typeof resp === 'object' && resp !== null && 'error' in resp
            ? String((resp as { error?: { description?: string } }).error?.description || 'Payment failed')
            : 'Payment failed'
        await fetch('/api/payments/fail', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ razorpay_order_id: orderData.orderId, reason: desc }),
        })
        setError(desc)
        setPayingPlan('')
      })
      rzp.open()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Checkout failed.')
      setPayingPlan('')
    }
  }

  return (
    <div className="upgrade-stack">
      <section className="section-card upgrade-toolbar">
        <div>
          <h2>Choose Your Plan</h2>
          <p>
            Current status: <strong>{currentPlanCode}</strong> ({subscriptionStatus} · {daysRemaining} days remaining)
          </p>
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center' }}>
          <div className="filter-pills" role="group" aria-label="Billing cycle">
            <button
              type="button"
              className={billingCycle === 'MONTHLY' ? 'filter-active' : ''}
              onClick={() => {
                setBillingCycle('MONTHLY')
                setAppliedCoupon(null)
              }}
            >
              Monthly
            </button>
            <button
              type="button"
              className={billingCycle === 'YEARLY' ? 'filter-active' : ''}
              onClick={() => {
                setBillingCycle('YEARLY')
                setAppliedCoupon(null)
              }}
            >
              Yearly (Save up to 17%)
            </button>
          </div>
          <Link href="/billing" className="map-button">
            {icon('receipt_long')} Billing &amp; Invoices
          </Link>
        </div>
      </section>

      {!razorpayConfigured && (
        <div className="subscription-notice" role="status">
          {icon('info')} Razorpay is currently unavailable. You can request a manual payment via WhatsApp.
        </div>
      )}
      {error && (
        <div className="action-error" role="alert">
          {icon('error')} <span>{error}</span>
        </div>
      )}
      {successInfo && (
        <div className="auth-success" role="status" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px' }}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
            {icon('check')} <span>{successInfo.message}</span>
          </span>
          <span style={{ display: 'inline-flex', gap: '8px' }}>
            {successInfo.paymentId && (
              <a href={`/api/invoices/${successInfo.paymentId}`} className="map-button" style={{ flex: 'none' }}>
                {icon('download')} Download Invoice
              </a>
            )}
            <Link href="/billing" className="map-button" style={{ flex: 'none' }}>
              {icon('receipt_long')} Billing History
            </Link>
          </span>
        </div>
      )}

      <section className="section-card coupon-bar">
        <label style={{ flex: 1, minWidth: 0 }}>
          <span>Have a discount coupon?</span>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '4px' }}>
            <input
              name="couponCode"
              style={{ minWidth: '160px' }}
              value={couponInput}
              onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
              placeholder="Enter coupon code (e.g. SAVE20)"
            />
            {plans
              .filter((p) => p.monthlyPriceInr > 0)
              .map((p) => (
                <button
                  type="button"
                  key={p.code}
                  className="map-button"
                  style={{ flex: 'none' }}
                  onClick={() => void applyCoupon(p.code)}
                >
                  Apply to {p.name}
                </button>
              ))}
          </div>
        </label>
        {couponError && <p className="auth-error" style={{ margin: 0 }}>{couponError}</p>}
        {appliedCoupon && (
          <p className="auth-success" style={{ margin: 0 }}>
            Coupon <strong>{appliedCoupon.code}</strong> applied to {appliedCoupon.planCode}: -Rs {appliedCoupon.discountInr} (Payable: Rs {appliedCoupon.finalAmountInr})
          </p>
        )}
      </section>

      <div className="plans-grid">
        {plans.map((plan) => {
          const isCurrent = plan.code === currentPlanCode
          const monthlyDiscountInr = Math.max(0, plan.monthlyDiscountInr || 0)
          const rawListPrice = billingCycle === 'YEARLY' ? plan.yearlyPriceInr : plan.monthlyPriceInr
          const basePrice =
            billingCycle === 'MONTHLY' && plan.monthlyPriceInr > 0 && monthlyDiscountInr > 0
              ? Math.max(1, plan.monthlyPriceInr - monthlyDiscountInr)
              : rawListPrice
          const discounted =
            appliedCoupon && appliedCoupon.planCode === plan.code ? appliedCoupon.finalAmountInr : basePrice
          const isPaid = plan.monthlyPriceInr > 0
          const totalSavings = Math.max(0, rawListPrice - discounted)
          const savingsPct = rawListPrice > 0 && totalSavings > 0 ? Math.round((totalSavings / rawListPrice) * 100) : 0

          return (
            <article
              key={plan.id}
              className={`plan-card ${plan.isHighlighted ? 'plan-featured' : ''} ${isCurrent ? 'plan-current' : ''}`}
            >
              <div className="plan-card-head">
                <span className="eyebrow">{plan.code}</span>
                {isCurrent && <span className="status-chip status-complete">Current Plan</span>}
                {!isCurrent && plan.isHighlighted && <span className="pro-badge">RECOMMENDED</span>}
              </div>
              <h3>{plan.name}</h3>
              <p className="plan-desc">{plan.description || 'Field operations plan'}</p>
              <div className="plan-price">
                {isPaid ? (
                  <div className="plan-price-row">
                    <div className="plan-price-figures">
                      <strong className="numeric plan-price-final">Rs {discounted}</strong>
                      {discounted < rawListPrice && (
                        <>
                          <span className="plan-price-slash">/</span>
                          <s className="plan-strike numeric">Rs {rawListPrice}</s>
                        </>
                      )}
                      <span className="plan-cycle-unit">/{billingCycle === 'YEARLY' ? 'year' : 'month'}</span>
                    </div>
                    {totalSavings > 0 && (
                      <small className="plan-discount-badge">
                        Save Rs {totalSavings} ({savingsPct}% OFF)
                      </small>
                    )}
                  </div>
                ) : (
                  <>
                    <strong className="numeric">Rs 0</strong>
                    <span>/{plan.trialDays} days</span>
                  </>
                )}
              </div>
              <ul className="plan-feature-list">
                {plan.features.map((f) => (
                  <li key={f.key} className={f.enabled ? 'feat-on' : 'feat-off'}>
                    {icon(f.enabled ? 'check' : 'close')}
                    <span>
                      {f.name}: <strong>{f.displayValue}</strong>
                    </span>
                  </li>
                ))}
              </ul>
              {isPaid ? (
                <div style={{ display: 'grid', gap: '8px' }}>
                <a className="primary-button" target="_blank" rel="noopener noreferrer" href={`https://wa.me/${whatsappNumber.replace(/\D/g, '')}?text=${encodeURIComponent(['Hello TrackzySoft Team, I would like to purchase or upgrade my plan.', `Name: ${customer.name}`, `Email: ${customer.email}`, `Current plan: ${currentPlanCode}`, `Selected plan: ${plan.name} (${plan.code})`, `Billing cycle: ${billingCycle}`, `Quoted amount: INR ${discounted}`, `Coupon: ${appliedCoupon?.planCode === plan.code ? appliedCoupon.code : 'None'}`, 'Please confirm the price and payment instructions. Activate my plan after verifying payment.'].join('\n'))}`}>
                  {icon('chat')} Pay via WhatsApp
                </a>
                <button
                  type="button"
                  className="primary-button"
                  disabled={!razorpayConfigured || payingPlan === plan.code}
                  onClick={() => void handleCheckout(plan)}
                >
                  {icon('payments')}{' '}
                  {!razorpayConfigured ? 'Razorpay unavailable' : payingPlan === plan.code
                    ? 'Starting checkout…'
                    : isCurrent
                      ? `Pay via Razorpay — Renew (Rs ${discounted})`
                      : `Pay via Razorpay (Rs ${discounted})`}
                </button>
                <small>WhatsApp payments require manual verification and activation.</small>
                </div>
              ) : (
                <div className="plan-trial-note">
                  {isCurrent ? 'Your active free trial plan' : 'Included automatically on signup'}
                </div>
              )}
            </article>
          )
        })}
      </div>
    </div>
  )
}
