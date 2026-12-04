import type { MetadataRoute } from 'next'
import { getSiteUrl } from '@/lib/site-url'

export default function sitemap(): MetadataRoute.Sitemap {
  const siteUrl = getSiteUrl()
  return [
    { url: siteUrl, lastModified: new Date(), changeFrequency: 'weekly', priority: 1 },
    { url: `${siteUrl}/sign-up`, changeFrequency: 'monthly', priority: 0.8 },
    { url: `${siteUrl}/sign-in`, changeFrequency: 'monthly', priority: 0.5 },
  ]
}
