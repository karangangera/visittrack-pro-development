import type { Metadata } from 'next'
import PublicMarketing from '@/components/public-marketing'

export const metadata: Metadata = {
  title: "TrackzySoft Features",
  description: "Explore field visit tracking, company management, reporting and document conversion in TrackzySoft.",
  alternates: { canonical: '/features' },
  openGraph: { title: "TrackzySoft Features | TrackzySoft", description: "Explore field visit tracking, company management, reporting and document conversion in TrackzySoft.", url: '/features' },
}

export default function PublicPage() {
  return <PublicMarketing kind="features" />
}
