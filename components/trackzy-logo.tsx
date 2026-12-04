/* eslint-disable @next/next/no-img-element */

export type TrackzyLogoVariant = 'wordmark' | 'wordmark-dark' | 'badge' | 'symbol' | 'symbol-dark'

export function TrackzyLogo({
  variant = 'wordmark',
  height = 34,
  responsive = false,
  className = '',
  alt = 'TrackzySoft Logo',
}: {
  variant?: TrackzyLogoVariant
  height?: number
  responsive?: boolean
  className?: string
  alt?: string
}) {
  if (variant === 'wordmark-dark') {
    return (
      <span className={`trackzy-logo ${className}`}>
        <img
          src="/assets/brand/wordmark-dark-v2.svg"
          alt={alt}
          width={Math.round(height * 4)}
          height={height}
          className="trackzy-wordmark-img"
          style={{ height: `${height}px`, width: 'auto' }}
        />
      </span>
    )
  }

  if (variant === 'badge') {
    return (
      <span className={`trackzy-logo trackzy-badge-wrap ${className}`}>
        <img
          src="/assets/brand/badge.svg"
          alt={alt}
          width={height}
          height={height}
          className="trackzy-square-img"
          style={{ width: `${height}px`, height: `${height}px` }}
        />
      </span>
    )
  }

  if (variant === 'symbol-dark') {
    return (
      <span className={`trackzy-logo ${className}`}>
        <img
          src="/assets/brand/symbol-dark.svg"
          alt={alt}
          width={height}
          height={height}
          className="trackzy-square-img"
          style={{ width: `${height}px`, height: `${height}px` }}
        />
      </span>
    )
  }

  if (variant === 'symbol') {
    return (
      <span className={`trackzy-logo ${className}`}>
        <img
          src="/assets/brand/symbol.svg"
          alt={alt}
          width={height}
          height={height}
          className="trackzy-square-img trackzy-img-light"
          style={{ width: `${height}px`, height: `${height}px` }}
        />
        <img
          src="/assets/brand/symbol-dark.svg"
          alt={alt}
          width={height}
          height={height}
          className="trackzy-square-img trackzy-img-dark"
          style={{ width: `${height}px`, height: `${height}px` }}
        />
      </span>
    )
  }

  // Default: 'wordmark' (full wordmark on light/dark, optional mobile symbol fallback)
  return (
    <span className={`trackzy-logo ${responsive ? 'trackzy-logo-responsive' : ''} ${className}`}>
      <span className="trackzy-desktop-mark">
        <img
          src="/assets/brand/wordmark-v2.svg"
          alt={alt}
          width={Math.round(height * 4)}
          height={height}
          className="trackzy-wordmark-img trackzy-img-light"
          style={{ height: `${height}px`, width: 'auto' }}
        />
        <img
          src="/assets/brand/wordmark-dark-v2.svg"
          alt={alt}
          width={Math.round(height * 4)}
          height={height}
          className="trackzy-wordmark-img trackzy-img-dark"
          style={{ height: `${height}px`, width: 'auto' }}
        />
      </span>
      {responsive && (
        <span className="trackzy-mobile-mark">
          <img
            src="/assets/brand/symbol.svg"
            alt={alt}
            width={Math.min(height, 32)}
            height={Math.min(height, 32)}
            className="trackzy-square-img trackzy-img-light"
            style={{ width: `${Math.min(height, 32)}px`, height: `${Math.min(height, 32)}px` }}
          />
          <img
            src="/assets/brand/symbol-dark.svg"
            alt={alt}
            width={Math.min(height, 32)}
            height={Math.min(height, 32)}
            className="trackzy-square-img trackzy-img-dark"
            style={{ width: `${Math.min(height, 32)}px`, height: `${Math.min(height, 32)}px` }}
          />
        </span>
      )}
    </span>
  )
}
