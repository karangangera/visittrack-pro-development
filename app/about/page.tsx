import type { Metadata } from 'next'
import Link from 'next/link'

export const metadata: Metadata = {
  title: "About TrackzySoft",
  description: "TrackzySoft is a web-based field operations and visit management platform for businesses that coordinate client visits and field teams.",
  alternates: { canonical: '/about' },
  openGraph: { title: "About TrackzySoft | TrackzySoft", description: "TrackzySoft is a web-based field operations and visit management platform for businesses that coordinate client visits and field teams.", url: '/about' },
}

export default function PublicPage() {
  return (
    <main className="landing-shell">
      <header className="landing-header"><div className="landing-header-inner"><Link href="/" className="brand">TrackzySoft</Link><Link href="/sign-up" className="primary-button">Get started</Link></div></header>
      <section style={{ maxWidth: 800, margin: '0 auto', padding: '64px 24px', lineHeight: 1.8 }}>
        <h1>About TrackzySoft</h1>
        <p>TrackzySoft is a web-based field operations and visit management platform for businesses that coordinate client visits and field teams.</p>
        <p>TrackzySoft brings company records, visit tracking, follow-up reminders and reporting into one workspace. Teams can record working and break time and review visit history. The platform also provides document-to-Excel conversion tools.</p>
        <nav aria-label="Explore TrackzySoft"><p><Link href="/">Home</Link> · <Link href="/about">About</Link> · <Link href="/features">Features</Link> · <Link href="/visit-management">Visit management</Link> · <Link href="/excel-converter">Excel converter</Link></p></nav>
      </section>
    </main>
  )
}
