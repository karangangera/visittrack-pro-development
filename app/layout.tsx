import { Analytics } from '@vercel/analytics/next'
import type { Metadata, Viewport } from 'next'
import { GlobalUiProvider } from '@/components/ui-feedback'
import './globals.css'

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL || process.env.AUTH_URL || 'http://localhost:3000'),
  title: {
    default: 'Trackzy | Field Operations & Visit Management',
    template: '%s | Trackzy',
  },
  applicationName: 'Trackzy',
  description:
    'Trackzy is a smart field operations and visit management platform that helps businesses manage companies, track field visits, monitor working hours, and analyze team performance.',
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
    siteName: 'Trackzy',
    title: 'Trackzy | Field Operations & Visit Management',
    description:
      'Trackzy is a smart field operations and visit management platform that helps businesses manage companies, track field visits, monitor working hours, and analyze team performance.',
    images: [{ url: '/assets/brand/badge.png', width: 512, height: 512, alt: 'Trackzy Logo' }],
  },
  twitter: {
    card: 'summary',
    title: 'Trackzy | Field Operations & Visit Management',
    description:
      'Trackzy is a smart field operations and visit management platform that helps businesses manage companies, track field visits, monitor working hours, and analyze team performance.',
    images: ['/assets/brand/badge.png'],
  },
}

export const viewport: Viewport = {
  colorScheme: 'light',
  themeColor: '#0B514B',
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en">
      <head>
        <meta name="google-site-verification" content="uumHzIEc7nbO9M_s-ZXOUBhQ9uj4nQ_XVrXraCHLCSE" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&amp;family=DM+Mono:wght@400;500&amp;display=swap" />
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined:opsz,wght,FILL,GRAD@20..24,400..600,0..1,0&amp;display=swap" />
      </head>
      <body className="antialiased">
        <GlobalUiProvider>{children}</GlobalUiProvider>
        {process.env.VERCEL === '1' && <Analytics />}
      </body>
    </html>
  )
}
