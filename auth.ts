import NextAuth from 'next-auth'
import Credentials from 'next-auth/providers/credentials'
import { compare } from 'bcryptjs'
import { eq } from 'drizzle-orm'
import { db } from '@/lib/db'
import { loginHistory, users } from '@/lib/db/schema'
import { ensurePlatformBootstrapped } from '@/lib/seed-platform'

const isHttps = Boolean(
  process.env.AUTH_URL?.startsWith('https://') ||
  process.env.NEXT_PUBLIC_APP_URL?.startsWith('https://') ||
  process.env.VERCEL === '1',
)

const cookieOptions = {
  httpOnly: true,
  sameSite: (isHttps ? 'none' : 'lax') as 'none' | 'lax',
  path: '/',
  secure: isHttps,
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  secret: process.env.AUTH_SECRET,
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
  providers: [Credentials({
    credentials: {
      email: { label: 'Email', type: 'email' },
      password: { label: 'Password', type: 'password' },
    },
    async authorize(credentials) {
      await ensurePlatformBootstrapped()
      const email = typeof credentials.email === 'string' ? credentials.email.trim().toLowerCase() : ''
      const password = typeof credentials.password === 'string' ? credentials.password : ''
      if (!email || !password || password.length > 200) return null
      const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1)
      if (!user || !user.isActive || user.deletedAt !== null || !(await compare(password, user.passwordHash))) return null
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
      }
    },
  })],
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.id = user.id
        token.role = user.role
        token.passwordFingerprint = user.passwordFingerprint
      } else if (token.id) {
        if (!token.passwordFingerprint) return null
        const [current] = await db
          .select({
            passwordHash: users.passwordHash,
            role: users.role,
            isActive: users.isActive,
            deletedAt: users.deletedAt,
          })
          .from(users)
          .where(eq(users.id, String(token.id)))
          .limit(1)
        if (!current?.isActive || current.deletedAt !== null || current.passwordHash.slice(0, 16) !== token.passwordFingerprint) return null
        token.role = current.role
      }
      return token
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.id = String(token.id)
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
})
