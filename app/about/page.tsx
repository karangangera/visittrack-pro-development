import type { Metadata } from 'next'
import PublicMarketing from '@/components/public-marketing'

export const metadata: Metadata = {
  title: "About TrackzySoft",
  description: "TrackzySoft is a web-based field operations and visit management platform for businesses that coordinate client visits and field teams.",
  alternates: { canonical: '/about' },
  openGraph: { title: "About TrackzySoft | TrackzySoft", description: "TrackzySoft is a web-based field operations and visit management platform for businesses that coordinate client visits and field teams.", url: '/about' },
}

export default function PublicPage() {
  return <PublicMarketing kind="about" />
}
