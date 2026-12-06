import NextAuth from 'next-auth'
import Credentials from 'next-auth/providers/credentials'
import Google from 'next-auth/providers/google'
import { headers } from 'next/headers'
import { compare } from 'bcryptjs'
import { eq } from 'drizzle-orm'
import { isHostedEnvironment, isLocalhostUrl, sanitizeHostedAuthUrlEnv } from '@/lib/app-url'
import { db } from '@/lib/db'
import { loginHistory, users } from '@/lib/db/schema'
import { normalizeEmail } from '@/lib/auth/email-address'
import { resolveGoogleSignIn } from '@/lib/auth/google'
import { consumeRateLimit } from '@/lib/rate-limit'
import { ensurePlatformBootstrapped } from '@/lib/seed-platform'

sanitizeHostedAuthUrlEnv()

const isHttps = Boolean(
  process.env.AUTH_URL?.startsWith('https://') ||
  process.env.NEXT_PUBLIC_APP_URL?.startsWith('https://') ||
  isHostedEnvironment(),
)

const cookieOptions = {
  httpOnly: true,
  sameSite: 'lax' as const,
  path: '/',
  secure: isHttps,
}

function sanitizeEnvSecret(value: string | undefined): string {
  return (value || '').trim().replace(/^["']|["']$/g, '').trim()
}

function getGoogleCredentials() {
  const rawId = sanitizeEnvSecret(process.env.GOOGLE_CLIENT_ID || process.env.AUTH_GOOGLE_ID)
  // Guard against accidental URL prefixes pasted into Vercel (Google OAuth client IDs never start with http(s)://)
  const clientId = rawId.replace(/^https?:\/\//i, '').replace(/\/+$/, '')
  const clientSecret = sanitizeEnvSecret(process.env.GOOGLE_CLIENT_SECRET || process.env.AUTH_GOOGLE_SECRET)
  return { clientId, clientSecret, configured: Boolean(clientId && clientSecret) }
}

export function googleSignInEnabled(): boolean {
  return getGoogleCredentials().configured
}

const LOGIN_WINDOW_MS = 15 * 60_000

async function resolveTenant(user: { teamOwnerId: string | null }) {
  if (!user.teamOwnerId) return { tenantOwnerId: null as string | null, teamPermissionVersion: 0 }
  const [parent] = await db
    .select({
      id: users.id,
      isActive: users.isActive,
      deletedAt: users.deletedAt,
      teamPermissionVersion: users.teamPermissionVersion,
    })
    .from(users)
    .where(eq(users.id, user.teamOwnerId))
    .limit(1)
  if (!parent || !parent.isActive || parent.deletedAt !== null) return null
  return { tenantOwnerId: parent.id, teamPermissionVersion: parent.teamPermissionVersion }
}

export const { handlers, auth, signIn, signOut } = NextAuth(() => {
  const google = getGoogleCredentials()
  return {
    secret: process.env.AUTH_SECRET || process.env.NEXTAUTH_SECRET,
    trustHost: true,
    useSecureCookies: isHttps,
    cookies: {
    sessionToken: {
      name: isHttps ? '__Secure-authjs.session-token' : 'authjs.session-token',
      options: cookieOptions,
    },
    csrfToken: {
      name: isHttps ? '__Host-authjs.csrf-token' : 'authjs.csrf-token',
      options: cookieOptions,
    },
    callbackUrl: {
      name: isHttps ? '__Secure-authjs.callback-url' : 'authjs.callback-url',
      options: cookieOptions,
    },
  },
  session: { strategy: 'jwt', maxAge: 60 * 60 * 24 * 7 },
  pages: { signIn: '/sign-in' },
  providers: [
    Credentials({
      credentials: {
        email: { label: 'Email', type: 'email' },
        password: { label: 'Password', type: 'password' },
      },
      async authorize(credentials) {
        await ensurePlatformBootstrapped()
        const email = normalizeEmail(credentials.email)
        const password = typeof credentials.password === 'string' ? credentials.password : ''
        if (!email || !password || password.length > 200) return null

        const reqHeaders = await headers()
        const ip = reqHeaders.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local'
        const ipLimit = await consumeRateLimit(`login:ip:${ip}`, 30, LOGIN_WINDOW_MS)
        const emailLimit = await consumeRateLimit(`login:email:${email}`, 10, LOGIN_WINDOW_MS)
        if (!ipLimit.allowed || !emailLimit.allowed) return null

        const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1)
        if (!user || !user.isActive || user.deletedAt !== null || !(await compare(password, user.passwordHash))) return null
        if (!user.emailVerifiedAt) return null

        const tenant = await resolveTenant(user)
        if (!tenant) return null

        await Promise.all([
          db.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, user.id)),
          db.insert(loginHistory).values({ userId: user.id, ipAddress: 'web', userAgent: 'browser' }),
        ]).catch(() => {})
        return {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
          passwordFingerprint: user.passwordHash.slice(0, 16),
          tenantOwnerId: tenant.tenantOwnerId,
          teamPermissionVersion: tenant.teamPermissionVersion,
        }
      },
    }),
    ...(google.configured
      ? [
          Google({
            clientId: google.clientId,
            clientSecret: google.clientSecret,
            authorization: { params: { prompt: 'select_account' } },
          }),
        ]
      : []),
  ],
  callbacks: {
    async signIn({ account, profile }) {
      if (account?.provider !== 'google') return true
      return resolveGoogleSignIn(profile)
    },
    async jwt({ token, user, account }) {
      if (account?.provider === 'google') {
        // Google sessions are only issued for accounts that were linked by a verified Google identity during sign-up.
        const [linked] = await db
          .select({
            id: users.id,
            role: users.role,
            passwordHash: users.passwordHash,
            teamOwnerId: users.teamOwnerId,
            isActive: users.isActive,
            deletedAt: users.deletedAt,
            emailVerifiedAt: users.emailVerifiedAt,
          })
          .from(users)
          .where(eq(users.googleSub, account.providerAccountId))
          .limit(1)
        const tenant = linked ? await resolveTenant(linked) : null
        if (!linked || !tenant || !linked.isActive || linked.deletedAt !== null || !linked.emailVerifiedAt) return null

        token.id = linked.id
        token.role = linked.role
        token.passwordFingerprint = linked.passwordHash.slice(0, 16)
        token.tenantOwnerId = tenant.tenantOwnerId
        token.teamPermissionVersion = tenant.teamPermissionVersion
        token.authTime = Date.now()
        await db.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, linked.id))
        return token
      }

      if (user) {
        token.id = user.id
        token.role = user.role
        token.passwordFingerprint = user.passwordFingerprint
        token.tenantOwnerId = user.tenantOwnerId ?? null
        token.teamPermissionVersion = user.teamPermissionVersion ?? 0
        token.authTime = Date.now()
      } else if (token.id) {
        if (!token.passwordFingerprint) return null
        const [current] = await db
          .select({
            passwordHash: users.passwordHash,
            role: users.role,
            isActive: users.isActive,
            deletedAt: users.deletedAt,
            teamOwnerId: users.teamOwnerId,
            emailVerifiedAt: users.emailVerifiedAt,
          })
          .from(users)
          .where(eq(users.id, String(token.id)))
          .limit(1)
        if (
          !current?.isActive ||
          current.deletedAt !== null ||
          !current.emailVerifiedAt ||
          current.passwordHash.slice(0, 16) !== token.passwordFingerprint
        ) {
          return null
        }

        if (current.teamOwnerId) {
          // Enforce tenant-scoped team permission version invalidation for Team Members ONLY
          if (!token.teamPermissionVersion || token.tenantOwnerId !== current.teamOwnerId) {
            return null
          }
          const [parent] = await db
            .select({
              isActive: users.isActive,
              deletedAt: users.deletedAt,
              teamPermissionVersion: users.teamPermissionVersion,
            })
            .from(users)
            .where(eq(users.id, current.teamOwnerId))
            .limit(1)
          if (
            !parent ||
            !parent.isActive ||
            parent.deletedAt !== null ||
            parent.teamPermissionVersion !== token.teamPermissionVersion
          ) {
            return null
          }
        } else if (token.tenantOwnerId) {
          // User was removed from their team since signing in -> force re-authentication
          return null
        }

        token.role = current.role
      }
      return token
    },
    async redirect({ url, baseUrl }) {
      const safeBase = isHostedEnvironment() && isLocalhostUrl(baseUrl) ? 'https://trackzysoft.vercel.app' : baseUrl
      if (url.startsWith('/')) return `${safeBase}${url}`
      if (!isLocalhostUrl(safeBase) && isLocalhostUrl(url)) return safeBase
      try {
        const parsed = new URL(url)
        if (parsed.origin === safeBase) return url
      } catch {
        // fallback to safeBase
      }
      return safeBase
    },
    async session({ session, token }) {
      session.authTime = typeof token.authTime === 'number' ? token.authTime : undefined
      if (session.user) {
        session.user.id = String(token.id)
        session.user.tenantOwnerId = typeof token.tenantOwnerId === 'string' ? token.tenantOwnerId : null
        session.user.role =
          token.role === 'SUPER_ADMIN'
            ? 'SUPER_ADMIN'
            : token.role === 'SUB_ADMIN'
              ? 'SUB_ADMIN'
              : 'FIELD_REP'
      }
      return session
    },
  },
  }
})
