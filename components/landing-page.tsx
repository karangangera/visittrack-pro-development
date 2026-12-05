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
 <div><span className="landing-badge">FIELD OPERATIONS &amp; DOCUMENT AUTOMATION</span><h1>Less paperwork.<br/>More productive <span>fieldwork.</span></h1><p className="landing-hero-sub">Manage client visits, track working hours and turn business documents into Excel — all in one connected workspace.</p><div className="landing-hero-ctas"><Link href="/sign-up" className="primary-button landing-hero-primary">{trial?`Start ${trial.trialDays}-day free trial`:'Get started'} {icon('arrow_forward')}</Link><Link href="/features" className="map-button landing-hero-secondary">Explore features</Link></div><div className="home-note">{icon('devices')} Built for mobile, tablet and desktop.</div></div>
 <div className="home-preview" aria-label="Illustrative product preview"><div className="home-preview-top"><TrackzyLogo variant="wordmark" height={26}/><span>WORKSPACE PREVIEW</span></div><div className="home-preview-body"><div className="home-preview-label">Field operations</div><div className="home-preview-metrics"><div>{icon('location_on')}<small>Client visits</small><strong>4 / 6</strong></div><div>{icon('schedule')}<small>Working time</small><strong>05:42</strong></div></div><div className="home-preview-row">{icon('domain')}<div><strong>Company directory</strong><small>Organize and plan visits</small></div>{icon('chevron_right')}</div><div className="home-preview-row">{icon('table_view')}<div><strong>Document to Excel</strong><small>Extract, review and export</small></div>{icon('chevron_right')}</div></div></div>
 </div></section>
 <section className="landing-section home-links"><div className="landing-section-head"><span className="eyebrow">EXPLORE TRACKZYSOFT</span><h2>One platform. Two everyday workflows.</h2></div><div className="home-link-grid">{[['/visit-management','location_on','Field operations','Manage companies, visits, follow-ups and team activity.'],['/excel-converter','table_view','Document conversion','Convert supported business documents into Excel workbooks.']].map(([href,i,title,desc])=><Link className="landing-service-card home-link" href={href} key={href}><span className="landing-service-icon">{icon(i)}</span><h3>{title}</h3><p>{desc}</p><span className="home-link-more">Learn more {icon('arrow_forward')}</span></Link>)}</div></section>
 <section className="landing-section home-bottom"><h2>Find a plan that fits your business.</h2><Link href="/pricing" className="primary-button landing-hero-primary">View plans {icon('arrow_forward')}</Link></section>
 <footer className="landing-footer"><div className="landing-footer-inner"><TrackzyLogo variant="wordmark-dark" height={24}/><span>Field operations &amp; document intelligence.</span>{supportEmail&&<a href={`mailto:${supportEmail}`}>Contact support</a>}<Link href="/about">About</Link><Link href="/pricing">Plans</Link></div></footer></div>
}
