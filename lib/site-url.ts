export const SITE_NAME = 'TrackzySoft'

export function getSiteUrl(): string {
  return process.env.NEXT_PUBLIC_APP_URL || process.env.AUTH_URL || 'http://localhost:3000'
}
