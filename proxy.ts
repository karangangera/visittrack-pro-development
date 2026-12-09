import { NextRequest, NextResponse } from 'next/server'

const PUBLIC_PATHS = new Set([
  '/',
  '/about',
  '/features',
  '/pricing',
  '/visit-management',
  '/excel-converter',
  '/sign-in',
  '/sign-up',
  '/forgot-password',
  '/reset-password',
  '/sitemap.xml',
  '/robots.txt',
  '/googled9330869350a0aa6.html',
])

function isPublicPath(pathname: string) {
  if (PUBLIC_PATHS.has(pathname)) return true
  if (pathname.startsWith('/api/auth')) return true
  if (pathname === '/api/payments/webhook') return true
  if (pathname.startsWith('/_next')) return true
  if (/^\/google[a-z0-9]+\.html$/i.test(pathname)) return true
  if (
    pathname.startsWith('/favicon') ||
    pathname.startsWith('/assets/') ||
    pathname.startsWith('/pdfjs/') ||
    pathname === '/pdf.worker.min.mjs' ||
    pathname === '/manifest.webmanifest' ||
    pathname === '/apple-touch-icon.png' ||
    pathname.endsWith('.png') ||
    pathname.endsWith('.svg') ||
    pathname.endsWith('.jpg') ||
    pathname.endsWith('.ico') ||
    pathname.endsWith('.xml') ||
    pathname.endsWith('.txt') ||
    pathname.endsWith('.webmanifest') ||
    pathname.endsWith('.wasm') ||
    pathname.endsWith('.bcmap')
  ) {
    return true
  }
  return false
}

function hasSessionCookie(request: NextRequest) {
  return request.cookies.getAll().some(
    (cookie) =>
      (cookie.name === 'authjs.session-token' ||
        cookie.name === '__Secure-authjs.session-token' ||
        cookie.name === 'next-auth.session-token' ||
        cookie.name === '__Secure-next-auth.session-token' ||
        cookie.name.startsWith('authjs.session-token.') ||
        cookie.name.startsWith('__Secure-authjs.session-token.')) &&
      cookie.value.length > 0,
  )
}

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl

  if (isPublicPath(pathname)) {
    return NextResponse.next()
  }

  if (!hasSessionCookie(request)) {
    if (pathname.startsWith('/api/')) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        {
          status: 401,
          headers: {
            'Cache-Control': 'no-store, no-cache, must-revalidate, private',
            Pragma: 'no-cache',
          },
        },
      )
    }
    const signInUrl = new URL('/sign-in', request.url)
    const redirectRes = NextResponse.redirect(signInUrl)
    redirectRes.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0')
    redirectRes.headers.set('Pragma', 'no-cache')
    redirectRes.headers.set('Expires', '0')
    return redirectRes
  }

  const response = NextResponse.next()
  response.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0')
  response.headers.set('Pragma', 'no-cache')
  response.headers.set('Expires', '0')
  response.headers.set('Vary', 'Cookie')
  return response
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|pdfjs/|pdf\\.worker\\.min\\.mjs|favicon.ico|sitemap\\.xml|robots\\.txt).*)'],
}
