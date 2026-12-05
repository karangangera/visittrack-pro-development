import { resolveMx } from 'node:dns/promises'

export type DomainCheck = 'DELIVERABLE' | 'NOT_DELIVERABLE' | 'LOOKUP_FAILED'

const DNS_TIMEOUT_MS = 3_000
const CACHE_TTL_MS = 10 * 60_000
const DEFINITIVE_DNS_ERRORS = new Set(['ENOTFOUND', 'ENODATA'])
const cache = new Map<string, { result: 'DELIVERABLE' | 'NOT_DELIVERABLE'; expiresAt: number }>()

function withTimeout<T>(lookup: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(Object.assign(new Error('DNS lookup timed out'), { code: 'ETIMEOUT' })), DNS_TIMEOUT_MS)
  })
  return Promise.race([lookup, timeout]).finally(() => clearTimeout(timer))
}

function remember(domain: string, result: 'DELIVERABLE' | 'NOT_DELIVERABLE') {
  cache.set(domain, { result, expiresAt: Date.now() + CACHE_TTL_MS })
  return result
}

// A domain can receive mail only if it publishes MX records that point to a real host (null MX per RFC 7505 is excluded).
export async function checkEmailDomain(domain: string): Promise<DomainCheck> {
  const normalized = domain.toLowerCase()
  const cached = cache.get(normalized)
  if (cached && cached.expiresAt > Date.now()) return cached.result

  try {
    const records = await withTimeout(resolveMx(normalized))
    const hasMailHost = records.some((record) => record.exchange && record.exchange !== '.')
    return remember(normalized, hasMailHost ? 'DELIVERABLE' : 'NOT_DELIVERABLE')
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code
    if (code && DEFINITIVE_DNS_ERRORS.has(code)) return remember(normalized, 'NOT_DELIVERABLE')
    return 'LOOKUP_FAILED'
  }
}
