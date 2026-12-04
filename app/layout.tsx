import { Analytics } from '@vercel/analytics/next'
import type { Metadata, Viewport } from 'next'
import { GlobalUiProvider } from '@/components/ui-feedback'
import './globals.css'

const SITE_URL = 'https://v0-trackzy.vercel.app'
const SITE_DESCRIPTION =
  'Trackzy is a field visit and field team management platform for businesses. Track client visits, working hours, follow-ups, team performance, and convert PDFs and documents into Excel.'

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: 'Trackzy - Field Visit & Team Management Software',
    template: '%s | Trackzy',
  },
  applicationName: 'Trackzy',
  description: SITE_DESCRIPTION,
  keywords: [
    'Trackzy',
    'Trackzy software',
    'field visit management software',
    'field team management',
    'field sales tracking software',
    'employee visit tracking',
    'client visit tracking',
    'field staff attendance',
    'field work reporting',
    'PDF to Excel converter',
    'bank statement to Excel',
  ],
  alternates: { canonical: '/' },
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
    url: SITE_URL,
    locale: 'en_IN',
    siteName: 'Trackzy',
    title: 'Trackzy - Field Visit & Team Management Software',
    description: SITE_DESCRIPTION,
    images: [{ url: '/assets/brand/badge.png', width: 512, height: 512, alt: 'Trackzy logo' }],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Trackzy - Field Visit & Team Management Software',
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
    name: 'Trackzy',
    url: SITE_URL,
    description: SITE_DESCRIPTION,
    inLanguage: 'en-IN',
  },
  {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    name: 'Trackzy',
    url: SITE_URL,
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
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:opsz,wght,FILL,GRAD@20..24,400..600,0&amp;display=swap" />
      </head>
      <body className="antialiased">
        <GlobalUiProvider>{children}</GlobalUiProvider>
        {process.env.VERCEL === '1' && <Analytics />}
      </body>
    </html>
  )
}
