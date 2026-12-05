import { Analytics } from '@vercel/analytics/next'
import type { Metadata, Viewport } from 'next'
import { GlobalUiProvider } from '@/components/ui-feedback'
import { getSiteUrl } from '@/lib/site-url'
import 'material-symbols/outlined.css'
import './globals.css'

const SITE_DESCRIPTION =
  'TrackzySoft is a smart field operations and visit management platform that helps businesses manage companies, track field visits, monitor working hours, and analyze team performance.'

export const metadata: Metadata = {
  metadataBase: new URL(getSiteUrl()),
  title: {
    default: 'TrackzySoft – Official Website | Field Operations & Visit Management',
    template: '%s | TrackzySoft',
  },
  applicationName: 'TrackzySoft',
  keywords: [
    'TrackzySoft',
    'Trackzy',
    'field operations software',
    'visit tracking app',
    'field visit management',
    'punch in punch out tracker',
    'bank statement to Excel converter',
    'PDF to Excel converter',
  ],
  authors: [{ name: 'TrackzySoft' }],
  creator: 'TrackzySoft',
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-image-preview': 'large',
      'max-snippet': -1,
      'max-video-preview': -1,
    },
  },
  category: 'business software',
  description: SITE_DESCRIPTION,
  manifest: '/manifest.webmanifest',
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: 'any' },
      { url: '/favicon.svg', type: 'image/svg+xml' },
      { url: '/favicon-16x16.png', sizes: '16x16', type: 'image/png' },
      { url: '/favicon-32x32.png', sizes: '32x32', type: 'image/png' },
      { url: '/favicon-48x48.png', sizes: '48x48', type: 'image/png' },
      { url: '/favicon-64x64.png', sizes: '64x64', type: 'image/png' },
    ],
    shortcut: ['/favicon.ico'],
    apple: [{ url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
  openGraph: {
    type: 'website',
    url: getSiteUrl(),
    locale: 'en_IN',
    siteName: 'TrackzySoft',
    title: 'TrackzySoft – Official Website | Field Operations & Visit Management',
    description: SITE_DESCRIPTION,
    images: [{ url: '/assets/brand/badge.png', width: 512, height: 512, alt: 'TrackzySoft Logo' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'TrackzySoft – Official Website | Field Operations & Visit Management',
    description: SITE_DESCRIPTION,
    images: ['/assets/brand/badge.png'],
  },
}

export const viewport: Viewport = {
  colorScheme: 'light',
  themeColor: '#0B514B',
}

const structuredData = [
  {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    '@id': `${getSiteUrl()}/#website`,
    name: 'TrackzySoft',
    alternateName: 'Trackzy',
    publisher: { '@id': `${getSiteUrl()}/#organization` },
    url: getSiteUrl(),
    description: SITE_DESCRIPTION,
    inLanguage: 'en-IN',
  },
  {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    '@id': `${getSiteUrl()}/#organization`,
    name: 'TrackzySoft',
    url: getSiteUrl(),
    logo: new URL('/assets/brand/badge.png', getSiteUrl()).href,
  },
  {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    '@id': `${getSiteUrl()}/#software`,
    publisher: { '@id': `${getSiteUrl()}/#organization` },
    name: 'TrackzySoft',
    url: getSiteUrl(),
    description: SITE_DESCRIPTION,
    applicationCategory: 'BusinessApplication',
    operatingSystem: 'Web',
    browserRequirements: 'Requires a modern web browser and internet connection.',
    featureList: [
      'Field visit tracking and management',
      'Live punch-in and punch-out timers',
      'Client and company directory',
      'Follow-up reminders and field team reporting',
      'PDF, image, and document to Excel conversion',
    ],
  },
]

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en">
      <head>
        <meta name="google-site-verification" content="uumHzIEc7nbO9M_s-ZXOUBhQ9uj4nQ_XVrXraCHLCSE" />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }}
        />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&amp;family=DM+Mono:wght@400;500&amp;display=swap" />
      </head>
      <body className="antialiased">
        <GlobalUiProvider>{children}</GlobalUiProvider>
        {process.env.VERCEL === '1' && <Analytics />}
      </body>
    </html>
  )
}
