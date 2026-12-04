import { getAppBaseUrl } from '@/lib/app-url'

export const SITE_NAME = 'TrackzySoft'

export function getSiteUrl(): string {
  return getAppBaseUrl()
}
