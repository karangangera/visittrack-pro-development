import { getPublicSiteUrl } from '@/lib/app-url'

export const SITE_NAME = 'TrackzySoft'

export function getSiteUrl(requestHeaders?: { get(name: string): string | null }): string {
  return getPublicSiteUrl(requestHeaders)
}
