import { NextRequest } from 'next/server'
import { handlers } from '@/auth'
import { isLocalhostUrl, sanitizeHostedAuthUrlEnv } from '@/lib/app-url'

function normalizeAuthRequest(request: NextRequest): NextRequest {
  const fwdHost = request.headers.get('x-forwarded-host')?.split(',')[0]?.trim()
  const headerHost = request.headers.get('host')?.split(',')[0]?.trim()
  const effectiveHost = fwdHost || headerHost
  sanitizeHostedAuthUrlEnv(effectiveHost)

  if (fwdHost && !isLocalhostUrl(`https://${fwdHost}`) && isLocalhostUrl(request.nextUrl.origin)) {
    const proto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() || 'https'
    const target = `${proto}://${fwdHost}${request.nextUrl.pathname}${request.nextUrl.search}`
    return new NextRequest(target, request)
  }
  return request
}

export async function GET(request: NextRequest) {
  return handlers.GET(normalizeAuthRequest(request))
}

export async function POST(request: NextRequest) {
  return handlers.POST(normalizeAuthRequest(request))
}
