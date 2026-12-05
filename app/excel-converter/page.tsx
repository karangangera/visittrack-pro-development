import type { Metadata } from 'next'
import Link from 'next/link'

export const metadata: Metadata = {
  title: "Document to Excel Converter",
  description: "Explore TrackzySoft document conversion tools for bank statements, invoices and supported documents.",
  alternates: { canonical: '/excel-converter' },
  openGraph: { title: "Document to Excel Converter | TrackzySoft", description: "Explore TrackzySoft document conversion tools for bank statements, invoices and supported documents.", url: '/excel-converter' },
}

export default function PublicPage() {
  return (
    <main className="landing-shell">
      <header className="landing-header"><div className="landing-header-inner"><Link href="/" className="brand">TrackzySoft</Link><Link href="/sign-up" className="primary-button">Get started</Link></div></header>
      <section style={{ maxWidth: 800, margin: '0 auto', padding: '64px 24px', lineHeight: 1.8 }}>
        <h1>Document to Excel Converter</h1>
        <p>Explore TrackzySoft document conversion tools for bank statements, invoices and supported documents.</p>
        <p>The conversion workspace supports extracting tables from supported PDF, image and document files into Excel workbooks. Review converted data for accuracy before using it in business or accounting workflows.</p>
        <nav aria-label="Explore TrackzySoft"><p><Link href="/">Home</Link> · <Link href="/about">About</Link> · <Link href="/features">Features</Link> · <Link href="/visit-management">Visit management</Link> · <Link href="/excel-converter">Excel converter</Link></p></nav>
      </section>
    </main>
  )
}
