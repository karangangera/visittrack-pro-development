const LOCALHOST_RE = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i

export function isLocalhostUrl(url: string | undefined | null): boolean {
  return Boolean(url && LOCALHOST_RE.test(url.trim()))
}

export function isHostedEnvironment(): boolean {
  return Boolean(
    process.env.VERCEL === '1' ||
      process.env.VERCEL_URL ||
      process.env.VERCEL_PROJECT_PRODUCTION_URL,
  )
}

/**
 * Prevents copied `.env` localhost URLs from overriding Vercel's live host in Auth.js / emails.
 */
export function sanitizeHostedAuthUrlEnv(requestHost?: string | null): void {
  const hostIsRemote = Boolean(requestHost && !isLocalhostUrl(`https://${requestHost}`))
  if (!isHostedEnvironment() && !hostIsRemote) return

  for (const key of ['AUTH_URL', 'NEXTAUTH_URL', 'NEXT_PUBLIC_APP_URL'] as const) {
    if (isLocalhostUrl(process.env[key])) {
      delete process.env[key]
    }
  }
}

export function getAppBaseUrl(requestHeaders?: { get(name: string): string | null }): string {
  const hosted = isHostedEnvironment()
  const candidates = [
    process.env.NEXT_PUBLIC_APP_URL,
    process.env.AUTH_URL,
    process.env.NEXTAUTH_URL,
    process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : undefined,
    process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : undefined,
  ]
  for (const cand of candidates) {
    const clean = cand?.trim().replace(/\/$/, '')
    if (!clean) continue
    if (hosted && isLocalhostUrl(clean)) continue
    return clean
  }
  if (requestHeaders) {
    const host = requestHeaders.get('x-forwarded-host') || requestHeaders.get('host')
    const proto = requestHeaders.get('x-forwarded-proto') || 'https'
    if (host && (!hosted || !isLocalhostUrl(`https://${host}`))) {
      return `${proto}://${host}`.replace(/\/$/, '')
    }
  }
  return 'http://localhost:3000'
}
