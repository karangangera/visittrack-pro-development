import type { MetadataRoute } from 'next'
import { headers } from 'next/headers'
import { getSiteUrl } from '@/lib/site-url'

export const dynamic = 'force-dynamic'

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const siteUrl = getSiteUrl(await headers())
  return [
    { url: `${siteUrl}/`, lastModified: new Date(), changeFrequency: 'weekly', priority: 1 },
    { url: `${siteUrl}/sign-up`, changeFrequency: 'monthly', priority: 0.8 },
    { url: `${siteUrl}/sign-in`, changeFrequency: 'monthly', priority: 0.5 },
  ]
}
