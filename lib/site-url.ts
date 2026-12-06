import { DEFAULT_PRODUCTION_URL } from '@/lib/app-url'

export const SITE_NAME = 'TrackzySoft'

export function getSiteUrl(_requestHeaders?: { get(name: string): string | null }): string {
  return DEFAULT_PRODUCTION_URL
}
