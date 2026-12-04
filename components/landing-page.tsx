'use client'

import Link from 'next/link'
import { useState } from 'react'
import { TrackzyLogo } from '@/components/trackzy-logo'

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

const icon = (name: string) => (
  <span aria-hidden="true" className="material-symbols-outlined">
    {name}
  </span>
)

const SERVICES = [
  {
    icon: 'timer',
    title: 'Live Punch-In / Out & Break Timers',
    desc: 'Track field visit start/end times and exact HH:MM:SS working vs break duration in real time across mobile, tablet, and desktop.',
  },
  {
    icon: 'domain',
    title: 'Priority Company Directory & Maps',
    desc: 'Organize clients by High, Medium, or Low priority, launch one-tap Google Maps navigation, and upload compressed proof-of-visit photos.',
  },
  {
    icon: 'table_view',
    title: 'Universal Convert-to-Excel Engine',
    desc: 'Convert multi-table Bank Statements, Invoices, scanned PDFs, DOCX, CSV, and JPG/PNG/WEBP/BMP/TIFF/AVIF images into multi-sheet .xlsx files.',
  },
  {
    icon: 'bar_chart',
    title: 'Instant Reports & Branded Excel',
    desc: 'Query Today, Yesterday, Last 7 Days, Month, or Custom date ranges with persistent non-deleted history and one-click branded exports.',
  },
  {
    icon: 'event_note',
    title: 'Follow-ups, Streaks & Analytics',
    desc: 'Keep daily field streaks alive, schedule company follow-up reminders, monitor target attainment, and track team progress in real time.',
  },
  {
    icon: 'payments',
    title: 'Razorpay Billing & PDF Invoices',
    desc: 'Transparent monthly/yearly plans with instant coupon discounts, verified Razorpay checkouts, and downloadable invoice PDFs.',
  },
]

export default function LandingPage({
  plans,
  supportEmail,
}: {
  plans: LandingPlanCard[]
  supportEmail?: string
}) {
  const [billingCycle, setBillingCycle] = useState<'MONTHLY' | 'YEARLY'>('MONTHLY')

  return (
    <div className="landing-shell">
      <header className="landing-header">
        <div className="landing-header-inner">
          <Link href="/" className="brand" aria-label="TrackzySoft Home">
            <TrackzyLogo variant="wordmark" height={32} />
          </Link>
          <nav className="landing-nav" aria-label="Landing sections">
            <a href="#services">Services</a>
            <a href="#excel-engine">Excel Converter</a>
            <a href="#pricing">Plans</a>
          </nav>
          <div className="landing-header-actions">
            <Link href="/sign-in" className="landing-signin-link">
              Sign in
            </Link>
            <Link href="/sign-up" className="primary-button landing-cta-btn">
              {icon('login')} Login / Register
            </Link>
          </div>
        </div>
      </header>

      <section className="landing-hero">
        <div className="landing-hero-grid">
          <div>
            <span className="landing-badge">{icon('verified')} FIELD OPERATIONS &amp; EXCEL AUTOMATION PLATFORM</span>
            <h1>Account for every client visit, field hour, and document workflow.</h1>
            <p className="landing-hero-sub">
              TrackzySoft unifies live punch-in/out timers, proof-of-visit photo capture, territory reports, follow-up reminders, and an accurate multi-table PDF &amp; OCR Excel converter in one fast workspace.
            </p>
            <div className="landing-hero-ctas">
              <Link href="/sign-up" className="primary-button landing-hero-primary">
                {icon('rocket_launch')} Start 60-Day Free Trial
              </Link>
              <Link href="/sign-in" className="map-button landing-hero-secondary">
                {icon('arrow_forward')} Member Sign In
              </Link>
            </div>
            <div className="landing-trust-row">
              <span>{icon('check_circle')} 60-day full-feature trial</span>
              <span>{icon('check_circle')} Zero file retention on OCR/PDF</span>
              <span>{icon('check_circle')} Mobile, tablet &amp; laptop ready</span>
            </div>
          </div>

          <div className="landing-preview-card" aria-hidden="true">
            <div className="landing-preview-head">
              <span className="landing-preview-pill">LIVE FIELD SNAPSHOT</span>
              <span className="status-chip status-complete">Online</span>
            </div>
            <div className="landing-preview-kpis">
              <div>
                <small>DAILY TARGET</small>
                <strong className="numeric">4 / 4 Visits</strong>
              </div>
              <div>
                <small>WORK DURATION</small>
                <strong className="numeric">06:42:18</strong>
              </div>
              <div>
                <small>ACTIVE STREAK</small>
                <strong className="numeric">12 Days</strong>
              </div>
              <div>
                <small>EXCEL SHEETS</small>
                <strong className="numeric">6 Tabs Ready</strong>
              </div>
            </div>
            <div className="landing-preview-feature-strip">
              <div>
                <strong>Coordinate-Aligned Bank Statement &amp; Invoice Extraction</strong>
                <p>Account Summary · Account Transactions · Deposits · Withdrawals · Service Charges · Checks Paid</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section id="services" className="landing-section">
        <div className="landing-section-head">
          <span className="eyebrow">EVERYTHING YOUR TEAM NEEDS</span>
          <h2>Complete Field Operations &amp; Reporting Suite</h2>
          <p>Built for field sales reps, service engineers, and operations managers.</p>
        </div>
        <div className="landing-services-grid">
          {SERVICES.map((svc) => (
            <article key={svc.title} className="landing-service-card">
              <span className="landing-service-icon">{icon(svc.icon)}</span>
              <h3>{svc.title}</h3>
              <p>{svc.desc}</p>
            </article>
          ))}
        </div>
      </section>

      <section id="excel-engine" className="landing-section landing-highlight-band">
        <div className="landing-engine-box">
          <div>
            <span className="eyebrow" style={{ color: '#F5B83D' }}>UNIVERSAL DOCUMENT CONVERTER</span>
            <h2>PDF, Bank Statements &amp; Images to Structured Excel</h2>
            <p>
              Upload bank statements, invoices, receipts, CSVs, DOCX, or photos in JPG, PNG, WEBP, BMP, TIFF, or AVIF. TrackzySoft preserves sparse Debit/Credit columns, splits multi-table pages cleanly into separate worksheets, and discards source files immediately after download.
            </p>
            <div className="landing-format-pills">
              <span>PDF (Multi-page)</span>
              <span>JPG / JPEG</span>
              <span>PNG</span>
              <span>WEBP</span>
              <span>BMP</span>
              <span>TIFF / TIF</span>
              <span>AVIF</span>
              <span>DOCX / CSV</span>
            </div>
          </div>
          <div className="landing-engine-cta">
            <Link href="/sign-up" className="primary-button" style={{ background: '#F5B83D', borderColor: '#F5B83D', color: '#3A2A08' }}>
              {icon('table_view')} Try Convert to Excel
            </Link>
          </div>
        </div>
      </section>

      <section id="pricing" className="landing-section">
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
      </section>

      <footer className="landing-footer">
        <div className="landing-footer-inner">
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
            <TrackzyLogo variant="wordmark-dark" height={24} />
            <span>Field operations &amp; document intelligence, accounted for.</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap' }}>
            {supportEmail && (
              <a href={`mailto:${supportEmail}`} style={{ color: '#B9D6CF', fontWeight: 600 }}>
                Support: {supportEmail}
              </a>
            )}
            <Link href="/sign-in" style={{ color: '#F5B83D', fontWeight: 700 }}>Sign in</Link>
            <Link href="/sign-up" style={{ color: '#FFFFFF', fontWeight: 700 }}>Register</Link>
          </div>
        </div>
      </footer>
    </div>
  )
}
