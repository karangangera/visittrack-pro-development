import type { DefaultSession } from 'next-auth'
declare module 'next-auth' {
  interface Session {
    authTime?: number
    user: {
      id: string
      role: 'FIELD_REP' | 'SUB_ADMIN' | 'SUPER_ADMIN'
      tenantOwnerId?: string | null
    } & DefaultSession['user']
  }

  interface User {
    role: 'FIELD_REP' | 'SUB_ADMIN' | 'SUPER_ADMIN'
    passwordFingerprint: string
    tenantOwnerId?: string | null
    teamPermissionVersion?: number
  }
}

declare module 'next-auth/jwt' {
  interface JWT {
    id: string
    role: 'FIELD_REP' | 'SUB_ADMIN' | 'SUPER_ADMIN'
    passwordFingerprint: string
    tenantOwnerId?: string | null
    teamPermissionVersion?: number
    authTime?: number
  }
}
