import { NextRequest, NextResponse } from 'next/server'

const AUTH_COOKIE_NAMES = [
  'authjs.session-token',
  '__Secure-authjs.session-token',
  'authjs.csrf-token',
  '__Host-authjs.csrf-token',
  'authjs.callback-url',
  '__Secure-authjs.callback-url',
  'next-auth.session-token',
  '__Secure-next-auth.session-token',
  'next-auth.csrf-token',
  '__Host-next-auth.csrf-token',
  'next-auth.callback-url',
  '__Secure-next-auth.callback-url',
]

function buildLogoutResponse(request: NextRequest) {
  const host = request.headers.get('x-forwarded-host') || request.headers.get('host')
  const proto = request.headers.get('x-forwarded-proto') || (request.url.startsWith('https') ? 'https' : 'http')
  const signInUrl = host ? `${proto}://${host}/sign-in?loggedOut=1` : '/sign-in?loggedOut=1'
  const response = NextResponse.redirect(signInUrl, { status: 303 })

  response.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate, max-age=0')
  response.headers.set('Pragma', 'no-cache')
  response.headers.set('Expires', '0')

  const namesToClear = new Set(AUTH_COOKIE_NAMES)
  for (const cookie of request.cookies.getAll()) {
    if (
      cookie.name.includes('authjs.') ||
      cookie.name.includes('next-auth.')
    ) {
      namesToClear.add(cookie.name)
    }
  }

  for (const name of namesToClear) {
    const isSecureCookie = name.startsWith('__Secure-') || name.startsWith('__Host-')
    response.cookies.set(name, '', {
      path: '/',
      maxAge: 0,
      expires: new Date(0),
      httpOnly: true,
      sameSite: 'lax',
      secure: isSecureCookie,
    })
  }
  response.cookies.delete('vt_impersonate')

  return response
}

export async function POST(request: NextRequest) {
  return buildLogoutResponse(request)
}

export async function GET(request: NextRequest) {
  return buildLogoutResponse(request)
}
