import type { Metadata } from 'next'
import Link from 'next/link'
import PublicHeader from '@/components/public-header'

export const metadata: Metadata = {
  title: "Field Visit Management",
  description: "TrackzySoft helps field teams organize client visits and record working hours.",
  alternates: { canonical: '/visit-management' },
  openGraph: { title: "Field Visit Management | TrackzySoft", description: "TrackzySoft helps field teams organize client visits and record working hours.", url: '/visit-management' },
}

export default function PublicPage() {
  return (
    <main className="landing-shell">
      <PublicHeader />
      <section className="landing-hero">
        <h1>Field Visit Management</h1>
        <p>TrackzySoft helps field teams organize client visits and record working hours.</p>
        <p>Use the company directory to plan visits, record start and end times, capture proof of visits and review visit history. Follow-up reminders help teams keep track of upcoming client activity.</p>
        <nav aria-label="Explore TrackzySoft"><p><Link href="/">Home</Link> · <Link href="/about">About</Link> · <Link href="/features">Features</Link> · <Link href="/visit-management">Visit management</Link> · <Link href="/excel-converter">Excel converter</Link></p></nav>
      </section>
    </main>
  )
}
