import type { DefaultSession } from 'next-auth'
declare module 'next-auth' {
  interface Session {
    user: {
      id: string
      role: 'FIELD_REP' | 'SUB_ADMIN' | 'SUPER_ADMIN'
    } & DefaultSession['user']
  }

  interface User {
    role: 'FIELD_REP' | 'SUB_ADMIN' | 'SUPER_ADMIN'
    passwordFingerprint: string
  }
}

declare module 'next-auth/jwt' {
  interface JWT {
    id: string
    role: 'FIELD_REP' | 'SUB_ADMIN' | 'SUPER_ADMIN'
    passwordFingerprint: string
  }
}
