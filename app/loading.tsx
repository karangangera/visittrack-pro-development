import { TrackzyLogo } from '@/components/trackzy-logo'

export default function Loading() {
  return (
    <div className="route-loading" role="status" aria-live="polite" aria-label="Loading page">
      <div className="route-loading-bar" />
      <div className="route-loading-card">
        <TrackzyLogo variant="badge" height={24} />
        <span className="route-spinner" aria-hidden="true" />
        <span>Loading Trackzy…</span>
      </div>
    </div>
  )
}
