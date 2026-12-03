import EmbeddedPostgres from 'embedded-postgres'
import fs from 'node:fs'
import path from 'node:path'

const dataDir = path.resolve(process.cwd(), '.pgdata')
const pg = new EmbeddedPostgres({
  databaseDir: dataDir,
  user: 'postgres',
  password: 'postgres',
  port: 5432,
  persistent: true,
})

const needsInit = !fs.existsSync(path.join(dataDir, 'PG_VERSION'))
if (needsInit) {
  await pg.initialise()
}
await pg.start()

try {
  await pg.createDatabase('visittrack')
} catch {
  // Already exists
}

console.log('PostgreSQL ready at postgresql://postgres:postgres@127.0.0.1:5432/visittrack')

const stop = async () => {
  try {
    await pg.stop()
  } finally {
    process.exit(0)
  }
}
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
setInterval(() => {}, 60_000)
