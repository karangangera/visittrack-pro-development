import PublicFooter from '@/components/public-footer'
import Link from 'next/link'
import PublicHeader from '@/components/public-header'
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


const icon=(name:string)=><span className="material-symbols-outlined" aria-hidden="true">{name}</span>
export default function LandingPage({plans,supportEmail}:{plans:LandingPlanCard[];supportEmail?:string}){
 const trial=plans.find(p=>p.monthlyPriceInr===0 && p.trialDays>0)
 return <div className="landing-shell public-home"><PublicHeader/>
 <section className="landing-hero home-intro"><div className="landing-hero-grid">
 <div><span className="landing-badge">FIELD OPERATIONS &amp; DOCUMENT AUTOMATION</span><h1>Run your field operations.<br/><span>Simplify your paperwork.</span></h1><p className="landing-hero-sub">Manage client visits, track working hours and turn business documents into Excel — all in one connected workspace.</p><div className="landing-hero-ctas"><Link href="/sign-up" className="primary-button landing-hero-primary">{trial?`Start ${trial.trialDays}-day free trial`:'Get started'} {icon('arrow_forward')}</Link><Link href="/features" className="map-button landing-hero-secondary">See how it works</Link></div><div className="home-note">{icon('devices')} Built for mobile, tablet and desktop.</div></div>
 <div className="home-preview" aria-label="Illustrative product preview"><div className="home-preview-top"><TrackzyLogo variant="wordmark" height={26}/><span>WORKSPACE PREVIEW</span></div><div className="home-preview-body"><div className="home-preview-label">Field operations</div><div className="home-preview-metrics"><div>{icon('location_on')}<small>Client visits</small><strong>4 / 6</strong></div><div>{icon('schedule')}<small>Working time</small><strong>05:42</strong></div></div><div className="home-preview-row">{icon('domain')}<div><strong>Company directory</strong><small>Organize and plan visits</small></div>{icon('chevron_right')}</div><div className="home-preview-row">{icon('table_view')}<div><strong>Document to Excel</strong><small>Extract, review and export</small></div>{icon('chevron_right')}</div></div></div>
 </div></section>
 <section className="landing-section home-links"><div className="landing-section-head"><span className="eyebrow">EXPLORE TRACKZYSOFT</span><h2>One platform. Two everyday workflows.</h2></div><div className="home-link-grid">{[['/visit-management','location_on','Field operations','Manage companies, visits, follow-ups and team activity.'],['/excel-converter','table_view','Document conversion','Convert supported business documents into Excel workbooks.']].map(([href,i,title,desc])=><Link className="landing-service-card home-link" href={href} key={href}><span className="landing-service-icon">{icon(i)}</span><h3>{title}</h3><p>{desc}</p><span className="home-link-more">Learn more {icon('arrow_forward')}</span></Link>)}</div></section>
 <section className="landing-section home-outcomes"><div className="landing-section-head"><span className="eyebrow">THE BUSINESS VALUE</span><h2>Make every working day easier to account for.</h2><p>Move from fragmented records to a more organized operating routine.</p></div><div className="home-outcome-grid">{[['visibility','Know what happened','Keep a clearer record of customer activity instead of relying on scattered messages and handwritten notes.'],['schedule','Spend less time consolidating','Reduce the repetitive work of bringing daily records together for review.'],['fact_check','Make handovers easier','Give colleagues a consistent starting point when reviewing previous work.']].map(([i,t,d])=><article key={t}><span className="landing-service-icon">{icon(i)}</span><h3>{t}</h3><p>{d}</p></article>)}</div></section>
<section className="landing-section home-day"><div><span className="eyebrow">A BETTER WORKING ROUTINE</span><h2>From morning planning to end-of-day review.</h2><p>Use one workspace throughout the day, whether you are visiting customers or preparing records at the office.</p></div><ol>{[['Before work','Identify the customers and tasks that need attention.'],['During work','Keep records as activity happens rather than reconstructing the day later.'],['After work','Review the day and prepare the information needed for tomorrow.']].map(([t,d])=><li key={t}><strong>{t}</strong><p>{d}</p></li>)}</ol></section>
<section className="landing-section home-final"><div><h2>Ready to organize your working day?</h2><p>Explore the available subscriptions or create your account.</p></div><div className="landing-hero-ctas"><Link href="/sign-up" className="primary-button landing-hero-primary">Get started {icon('arrow_forward')}</Link><Link href="/pricing" className="map-button landing-hero-secondary">View pricing</Link></div></section>
 <PublicFooter supportEmail={supportEmail}/></div>
}
