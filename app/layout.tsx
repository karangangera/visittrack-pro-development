import { Analytics } from '@vercel/analytics/next'
import type { Metadata, Viewport } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'VisitTrack PRO — Field Visits & Hours',
  description: 'Track daily field visits, client hours, and field progress with VisitTrack PRO.',
  generator: 'v0.app',
  icons: {
    icon: [
      {
        url: '/icon-light-32x32.png',
        media: '(prefers-color-scheme: light)',
      },
      {
        url: '/icon-dark-32x32.png',
        media: '(prefers-color-scheme: dark)',
      },
      {
        url: '/icon.svg',
        type: 'image/svg+xml',
      },
    ],
    apple: '/apple-icon.png',
  },
}

export const viewport: Viewport = {
  colorScheme: 'light',
  themeColor: '#FBF7F0',
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Material+Symbols+Outlined&amp;icon_names=add,admin_panel_settings,alt_route,archive,arrow_back,arrow_forward,bar_chart,bolt,calendar_month,calendar_today,check,chevron_left,chevron_right,close,coffee,content_copy,domain,domain_add,download,edit,error,event_available,flag,format_list_bulleted,hourglass_top,info,key,local_fire_department,location_on,logout,manage_accounts,menu,more_horiz,near_me,person,person_check,person_off,pin_drop,play_arrow,priority_high,save,schedule,search,space_dashboard,stop_circle,task_alt,tune,unarchive,verified_user,visibility&amp;display=block" />
      </head>
      <body className="antialiased">
        {children}
        {process.env.NODE_ENV === 'production' && <Analytics />}
      </body>
    </html>
  )
}
