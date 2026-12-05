'use client'
import Link from 'next/link'
import { useState } from 'react'
export type LandingPlanCard = {
  id: string
  code: string
  name: string
  description: string | null
  monthlyPriceInr: number
  monthlyDiscountInr: number
  yearlyPriceInr: number
  yearlyDiscountPct: number
  trialDays: number
  isHighlighted: boolean
  features: { key: string; name: string; displayValue: string; enabled: boolean }[]
}


const icon = (name: string) => <span aria-hidden="true" className="material-symbols-outlined">{name}</span>
export default function PublicPricing({plans}: {plans: LandingPlanCard[]}) {
const [billingCycle,setBillingCycle]=useState<'MONTHLY'|'YEARLY'>('MONTHLY')
return (<section id="pricing" className="landing-section">
        <div className="landing-section-head">
          <span className="eyebrow">TRANSPARENT PRICING</span>
          <h2>Start Free, Upgrade Anytime</h2>
          <p>Compare plans tailored for solo field reps and scaling teams.</p>
          <div className="filter-pills" style={{ marginTop: '14px' }}>
            <button
              type="button"
              className={billingCycle === 'MONTHLY' ? 'filter-active' : ''}
              onClick={() => setBillingCycle('MONTHLY')}
            >
              Monthly
            </button>
            <button
              type="button"
              className={billingCycle === 'YEARLY' ? 'filter-active' : ''}
              onClick={() => setBillingCycle('YEARLY')}
            >
              Yearly (Save up to 17%)
            </button>
          </div>
        </div>
        <div className="plans-grid">
          {plans.map((plan) => {
            const rawPrice = billingCycle === 'YEARLY' ? plan.yearlyPriceInr : plan.monthlyPriceInr
            const netMonthly =
              plan.monthlyPriceInr > 0 && plan.monthlyDiscountInr > 0
                ? Math.max(1, plan.monthlyPriceInr - plan.monthlyDiscountInr)
                : plan.monthlyPriceInr
            const displayPrice = billingCycle === 'YEARLY' ? plan.yearlyPriceInr : netMonthly
            const savings = Math.max(0, rawPrice - displayPrice)
            const savingsPct = rawPrice > 0 && savings > 0 ? Math.round((savings / rawPrice) * 100) : 0
            return (
              <article key={plan.id} className={`plan-card ${plan.isHighlighted ? 'plan-featured' : ''}`}>
                <div className="plan-card-head">
                  <span className="eyebrow">{plan.code}</span>
                  {plan.isHighlighted && <span className="pro-badge">RECOMMENDED</span>}
                </div>
                <h3>{plan.name}</h3>
                <p className="plan-desc">{plan.description || 'Field operations plan'}</p>
                <div className="plan-price">
                  {plan.monthlyPriceInr > 0 ? (
                    <div className="plan-price-row">
                      <div className="plan-price-figures">
                        <strong className="numeric plan-price-final">Rs {displayPrice}</strong>
                        {displayPrice < rawPrice && (
                          <>
                            <span className="plan-price-slash">/</span>
                            <s className="plan-strike numeric">Rs {rawPrice}</s>
                          </>
                        )}
                        <span className="plan-cycle-unit">/{billingCycle === 'YEARLY' ? 'year' : 'month'}</span>
                      </div>
                      {savings > 0 && (
                        <small className="plan-discount-badge">
                          Save Rs {savings} ({savingsPct}% OFF)
                        </small>
                      )}
                    </div>
                  ) : (
                    <>
                      <strong className="numeric">Free</strong>
                      <span>for {plan.trialDays} days</span>
                    </>
                  )}
                </div>
                <ul className="plan-feature-list">
                  {plan.features.slice(0, 7).map((f) => (
                    <li key={f.key} className={f.enabled ? 'feat-on' : 'feat-off'}>
                      {icon(f.enabled ? 'check_circle' : 'cancel')}
                      <span>
                        <strong>{f.name}:</strong> {f.displayValue}
                      </span>
                    </li>
                  ))}
                </ul>
                <Link href="/sign-up" className="primary-button full-button">
                  {plan.monthlyPriceInr > 0 ? `Get ${plan.name}` : `Start ${plan.trialDays}-Day Free Trial`}
                </Link>
              </article>
            )
          })}
        </div>
      </section>)
}
