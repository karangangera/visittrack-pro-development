import PublicFooter from '@/components/public-footer'
import type { Metadata } from 'next'
import Link from 'next/link'
import PublicHeader from '@/components/public-header'

export const metadata: Metadata = {
  title: "Field Visit Management",
  description: "TrackzySoft helps field teams organize client visits and record working hours.",
  alternates: { canonical: '/visit-management' },
  openGraph: { title: "Field Visit Management | TrackzySoft", description: "TrackzySoft helps field teams organize client visits and record working hours.", url: '/visit-management' },
}

const cards = [["domain","Company management","Organize customer records by priority and plan your next visit."],["timer","Time tracking","Record working time and breaks with punch-in and punch-out tools."],["photo_camera","Visit records","Capture notes and photos where your plan supports them."],["event_note","Follow-up management","Keep upcoming customer follow-ups organized."],["groups","Team coordination","Manage team access and review activity based on permissions."],["bar_chart","Reporting","Review visit history and export supported reports."]]
const steps = ["Organize your companies","Record visits and follow-ups","Review activity and reports"]
export default function PublicPage(){return <main className="landing-shell"><PublicHeader/><section className="landing-hero product-hero"><div className="landing-hero-grid"><div><span className="landing-badge">FIELD OPERATIONS SERVICES</span><h1>Manage every client visit with confidence.</h1><p className="landing-hero-sub">Bring company records, field activity, follow-ups and team reporting into one connected workspace.</p><div className="landing-hero-ctas"><Link href="/sign-up" className="primary-button landing-hero-primary">Get started</Link><Link href="/#pricing" className="map-button landing-hero-secondary">Compare plans</Link></div></div><div className="landing-preview-card product-workflow"><span className="eyebrow">FIELD TEAM WORKFLOW</span>{steps.map((step,i)=><div key={step} style={{padding:'16px 0',borderBottom:i===steps.length-1?'none':'1px solid var(--border)'}}><strong>{i+1}. {step}</strong></div>)}</div></div></section><section className="landing-section"><div className="landing-section-head"><span className="eyebrow">EXPLORE THE TOOLS</span><h2>Tools for field operations</h2></div><div className="landing-services-grid product-capabilities">{cards.map(([icon,title,desc])=><article className="landing-service-card" key={title}><span className="landing-service-icon"><span className="material-symbols-outlined" aria-hidden="true">{icon}</span></span><h3>{title}</h3><p>{desc}</p></article>)}</div></section><section className="landing-section product-end"><div className="landing-section-head"><h2>Find the right plan for your business</h2><Link href="/#pricing" className="primary-button landing-hero-primary">View plans</Link></div></section><PublicFooter/></main>}
