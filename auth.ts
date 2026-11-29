import NextAuth from 'next-auth'
import Credentials from 'next-auth/providers/credentials'
import { compare } from 'bcryptjs'
import { eq } from 'drizzle-orm'
import { db } from '@/lib/db'
import { users } from '@/lib/db/schema'

const previewCookie = { httpOnly: true, sameSite: 'none' as const, path: '/', secure: true }
const developmentCookies = process.env.NODE_ENV === 'development' ? {
  sessionToken: { name: '__Secure-authjs.session-token', options: previewCookie },
  csrfToken: { name: '__Host-authjs.csrf-token', options: previewCookie },
  callbackUrl: { name: '__Secure-authjs.callback-url', options: previewCookie },
} : undefined

export const { handlers, auth, signIn, signOut } = NextAuth({
  secret: process.env.AUTH_SECRET,
  trustHost: true,
  useSecureCookies: true,
  cookies: developmentCookies,
  session: { strategy: 'jwt', maxAge: 60 * 60 * 24 * 7 },
  pages: { signIn: '/sign-in' },
  providers: [Credentials({
    credentials: {
      email: { label: 'Email', type: 'email' },
      password: { label: 'Password', type: 'password' },
    },
    async authorize(credentials) {
      const email = typeof credentials.email === 'string' ? credentials.email.trim().toLowerCase() : ''
      const password = typeof credentials.password === 'string' ? credentials.password : ''
      if (!email || !password || password.length > 200) return null
      const [user] = await db.select().from(users).where(eq(users.email, email)).limit(1)
      if (!user || !user.isActive || !(await compare(password, user.passwordHash))) return null
      return { id: user.id, name: user.name, email: user.email, role: user.role, passwordFingerprint: user.passwordHash.slice(0, 16) }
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
        const [current] = await db.select({ passwordHash: users.passwordHash, role: users.role, isActive: users.isActive })
          .from(users).where(eq(users.id, String(token.id))).limit(1)
        if (!current?.isActive || current.passwordHash.slice(0, 16) !== token.passwordFingerprint) return null
        token.role = current.role
      }
      return token
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.id = String(token.id)
        session.user.role = token.role === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : 'FIELD_REP'
      }
      return session
    },
  },
})
