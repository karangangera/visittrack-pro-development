import type { MetadataRoute } from 'next'
import { getSiteUrl } from '@/lib/site-url'

export default function sitemap(): MetadataRoute.Sitemap {
  return ['/', '/about', '/features', '/pricing', '/visit-management', '/excel-converter'].map(path => ({ url: `${getSiteUrl()}${path}` }))
}
