import type { MetadataRoute } from 'next'
import { getSiteUrl } from '@/lib/site-url'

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

export default function robots(): MetadataRoute.Robots {
  const siteUrl = getSiteUrl()
  return {
    rules: { userAgent: '*', allow: '/', disallow: PRIVATE_PATHS },
    sitemap: `${siteUrl}/sitemap.xml`,
    host: siteUrl,
  }
}
