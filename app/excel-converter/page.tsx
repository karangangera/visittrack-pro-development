import type { Metadata } from 'next'
import Link from 'next/link'
import PublicHeader from '@/components/public-header'

export const metadata: Metadata = {
  title: "Document to Excel Converter",
  description: "Explore TrackzySoft document conversion tools for bank statements, invoices and supported documents.",
  alternates: { canonical: '/excel-converter' },
  openGraph: { title: "Document to Excel Converter | TrackzySoft", description: "Explore TrackzySoft document conversion tools for bank statements, invoices and supported documents.", url: '/excel-converter' },
}

export default function PublicPage() {
  return (
    <main className="landing-shell">
      <PublicHeader />
      <section className="landing-hero">
        <h1>Document to Excel Converter</h1>
        <p>Explore TrackzySoft document conversion tools for bank statements, invoices and supported documents.</p>
        <p>The conversion workspace supports extracting tables from supported PDF, image and document files into Excel workbooks. Review converted data for accuracy before using it in business or accounting workflows.</p>
        <nav aria-label="Explore TrackzySoft"><p><Link href="/">Home</Link> · <Link href="/about">About</Link> · <Link href="/features">Features</Link> · <Link href="/visit-management">Visit management</Link> · <Link href="/excel-converter">Excel converter</Link></p></nav>
      </section>
    </main>
  )
}
