import type { Metadata } from 'next'
import Link from 'next/link'

export const metadata: Metadata = {
  title: "TrackzySoft Features",
  description: "Explore field visit tracking, company management, reporting and document conversion in TrackzySoft.",
  alternates: { canonical: '/features' },
  openGraph: { title: "TrackzySoft Features | TrackzySoft", description: "Explore field visit tracking, company management, reporting and document conversion in TrackzySoft.", url: '/features' },
}

export default function PublicPage() {
  return (
    <main className="landing-shell">
      <header className="landing-header"><div className="landing-header-inner"><Link href="/" className="brand">TrackzySoft</Link><Link href="/sign-up" className="primary-button">Get started</Link></div></header>
      <section style={{ maxWidth: 800, margin: '0 auto', padding: '64px 24px', lineHeight: 1.8 }}>
        <h1>TrackzySoft Features</h1>
        <p>Explore field visit tracking, company management, reporting and document conversion in TrackzySoft.</p>
        <p>Field teams can record punch-in and punch-out times, organize companies by priority and capture visit photos. Managers can review reports and follow-up activity. Document conversion tools support bank statements, invoices and other supported files.</p>
        <nav aria-label="Explore TrackzySoft"><p><Link href="/">Home</Link> · <Link href="/about">About</Link> · <Link href="/features">Features</Link> · <Link href="/visit-management">Visit management</Link> · <Link href="/excel-converter">Excel converter</Link></p></nav>
      </section>
    </main>
  )
}
