import Link from 'next/link'
import { TrackzyLogo } from '@/components/trackzy-logo'

const icon = (name: string) => <span aria-hidden="true" className="material-symbols-outlined">{name}</span>

export default function PublicHeader({ home = false }: { home?: boolean }) {
  return (
    <header className="landing-header">
        <div className="landing-header-inner">
          <Link href="/" className="brand" aria-label="TrackzySoft Home">
            <TrackzyLogo variant="wordmark" height={32} />
          </Link>
          <nav className="landing-nav" aria-label="Landing sections">
            <Link href={home ? "#services" : "/visit-management"}>Services</Link>
            <Link href={home ? "#excel-engine" : "/excel-converter"}>Excel Converter</Link>
            <Link href={home ? "#pricing" : "/pricing"}>Plans</Link>
            <Link href="/about">About</Link>
            <Link href="/features">Features</Link>
          </nav>
          <div className="landing-header-actions">
            <Link href="/sign-in" className="primary-button landing-cta-btn">
              {icon('login')} Sign in / Sign up
            </Link>
          </div>
        </div>
      </header>
  )
}
