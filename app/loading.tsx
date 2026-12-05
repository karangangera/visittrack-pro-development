'use client'

import { usePathname } from 'next/navigation'
import { TrackzyLogo } from '@/components/trackzy-logo'

export default function Loading() {
  const pathname = usePathname()
  // Public pages use non-blocking navigation; pricing has its own fallback.
  if (['/', '/about', '/features', '/pricing', '/visit-management', '/excel-converter'].includes(pathname) || (typeof document !== 'undefined' && document.querySelector('.landing-shell'))) return null
  return (
    <div className="global-full-loader" role="status" aria-live="polite" aria-label="Loading page">
      <div className="route-loading-bar" />
      <div className="global-loader-box">
        <div className="global-loader-orbit">
          <TrackzyLogo variant="symbol" height={28} />
          <span className="global-loader-ring" aria-hidden="true" />
        </div>
        <strong>TrackzySoft</strong>
        <span>Preparing your view…</span>
      </div>
    </div>
  )
}
