import type { MetadataRoute } from 'next'
import { headers } from 'next/headers'
import { getSiteUrl } from '@/lib/site-url'

export const dynamic = 'force-dynamic'

const PRIVATE_PATHS = [
  '/api/',
  '/admin',
  '/billing',
  '/companies',
  '/convert',
  '/performance',
  '/profile',
  '/reports',
  '/settings',
  '/support',
  '/team',
  '/upgrade',
  '/usage',
]

export default async function robots(): Promise<MetadataRoute.Robots> {
  const siteUrl = getSiteUrl(await headers())
  return {
    rules: { userAgent: '*', allow: '/', disallow: PRIVATE_PATHS },
    sitemap: `${siteUrl}/sitemap.xml`,
    host: siteUrl,
  }
}
