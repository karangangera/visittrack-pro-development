import type { Metadata } from 'next'
import Link from 'next/link'

export const metadata: Metadata = {
  title: "Field Visit Management",
  description: "TrackzySoft helps field teams organize client visits and record working hours.",
  alternates: { canonical: '/visit-management' },
  openGraph: { title: "Field Visit Management | TrackzySoft", description: "TrackzySoft helps field teams organize client visits and record working hours.", url: '/visit-management' },
}

export default function PublicPage() {
  return (
    <main className="landing-shell">
      <header className="landing-header"><div className="landing-header-inner"><Link href="/" className="brand">TrackzySoft</Link><Link href="/sign-up" className="primary-button">Get started</Link></div></header>
      <section style={{ maxWidth: 800, margin: '0 auto', padding: '64px 24px', lineHeight: 1.8 }}>
        <h1>Field Visit Management</h1>
        <p>TrackzySoft helps field teams organize client visits and record working hours.</p>
        <p>Use the company directory to plan visits, record start and end times, capture proof of visits and review visit history. Follow-up reminders help teams keep track of upcoming client activity.</p>
        <nav aria-label="Explore TrackzySoft"><p><Link href="/">Home</Link> · <Link href="/about">About</Link> · <Link href="/features">Features</Link> · <Link href="/visit-management">Visit management</Link> · <Link href="/excel-converter">Excel converter</Link></p></nav>
      </section>
    </main>
  )
}
