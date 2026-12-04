import { Pool } from 'pg'
import { drizzle } from 'drizzle-orm/node-postgres'
import * as schema from './schema'

const globalForPg = globalThis as unknown as { visitTrackPool?: Pool }

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required to connect TrackzySoft to PostgreSQL.')

export const pool = globalForPg.visitTrackPool ?? new Pool({ connectionString: process.env.DATABASE_URL, max: 5, idleTimeoutMillis: 30_000 })
if (process.env.NODE_ENV !== 'production') globalForPg.visitTrackPool = pool

export const db = drizzle(pool, { schema })
