import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import EmbeddedPostgres from 'embedded-postgres'
import { Pool } from 'pg'

const ROOT = process.cwd()
const TEST_PG_DIR = path.join(ROOT, '.pgdata-seo-auth')
const TEST_PG_PORT = 5446
const TEST_HTTP_PORT = 3202
const BASE_URL = `http://127.0.0.1:${TEST_HTTP_PORT}`
const DB_URL = `postgresql://postgres:postgres@127.0.0.1:${TEST_PG_PORT}/visittrack`

function waitForUrl(url, timeoutMs = 45_000) {
  const start = Date.now()
  return new Promise((resolve, reject) => {
    const ping = async () => {
      try {
        const res = await fetch(url)
        if (res.status < 500) return resolve()
      } catch {
        // retry
      }
      if (Date.now() - start > timeoutMs) return reject(new Error(`Timeout waiting for ${url}`))
      setTimeout(ping, 500)
    }
    ping()
  })
}

async function main() {
  fs.rmSync(TEST_PG_DIR, { recursive: true, force: true })
  const pg = new EmbeddedPostgres({
    databaseDir: TEST_PG_DIR,
    user: 'postgres',
    password: 'postgres',
    port: TEST_PG_PORT,
    persistent: false,
  })
  await pg.initialise()
  await pg.start()
  await pg.createDatabase('visittrack')

  let serverProc
  try {
    const pool = new Pool({ connectionString: DB_URL })
    const drizzleFiles = fs.readdirSync(path.join(ROOT, 'drizzle')).filter((f) => f.endsWith('.sql')).sort()
    for (const f of drizzleFiles) {
      const sqlTxt = fs.readFileSync(path.join(ROOT, 'drizzle', f), 'utf8').replace(/--> statement-breakpoint/g, ';')
      await pool.query(sqlTxt)
    }
    await pool.end()

    serverProc = spawn(
      process.execPath,
      [path.join(ROOT, 'node_modules/next/dist/bin/next'), 'start', '-p', String(TEST_HTTP_PORT), '-H', '127.0.0.1'],
      {
        cwd: ROOT,
        env: {
          ...process.env,
          DATABASE_URL: DB_URL,
          AUTH_SECRET: 'seo-auth-test-secret-32-characters-min',
          // Simulate local .env containing a local AUTH_URL alongside live remote forwarded headers
          AUTH_URL: `http://${'localhost'}:3000`,
          NEXT_PUBLIC_APP_URL: `http://${'localhost'}:3000`,
          GOOGLE_CLIENT_ID: 'https://dummy-google-client-id.apps.googleusercontent.com/',
          GOOGLE_CLIENT_SECRET: '"dummy-google-client-secret"',
          NODE_ENV: 'production',
        },
        stdio: 'pipe',
      },
    )

    await waitForUrl(`${BASE_URL}/sign-in`)

    // 1. Verify /sitemap.xml serves raw XML 200 OK without redirecting to /sign-in or emitting localhost
    const sitemapRes = await fetch(`${BASE_URL}/sitemap.xml`, { redirect: 'manual' })
    assert.equal(sitemapRes.status, 200, `Expected /sitemap.xml HTTP 200, got ${sitemapRes.status}`)
    const sitemapCt = sitemapRes.headers.get('content-type') || ''
    assert.ok(sitemapCt.includes('xml'), `Expected XML Content-Type, got ${sitemapCt}`)
    const sitemapXml = await sitemapRes.text()
    assert.ok(sitemapXml.includes('<urlset') && sitemapXml.includes('https://trackzysoft.vercel.app'), 'Sitemap XML must list production URL')
    assert.ok(!sitemapXml.toLowerCase().includes('<html') && !sitemapXml.toLowerCase().includes('localhost'), 'Sitemap must NEVER contain HTML or localhost')
    console.log('PASS [1] GET /sitemap.xml -> HTTP 200 application/xml with production URL (no redirect, no HTML, no localhost)')

    // 2. Verify /robots.txt serves text/plain 200 OK pointing to https://trackzysoft.vercel.app/sitemap.xml
    const robotsRes = await fetch(`${BASE_URL}/robots.txt`, { redirect: 'manual' })
    assert.equal(robotsRes.status, 200)
    const robotsCt = robotsRes.headers.get('content-type') || ''
    assert.ok(robotsCt.includes('text/plain'), `Expected text/plain Content-Type, got ${robotsCt}`)
    const robotsTxt = await robotsRes.text()
    assert.ok(robotsTxt.includes('https://trackzysoft.vercel.app/sitemap.xml'))
    assert.ok(!robotsTxt.toLowerCase().includes('localhost'))
    console.log('PASS [2] GET /robots.txt -> HTTP 200 text/plain pointing to production sitemap.xml')

    // 3. Verify Google verification HTML file is publicly accessible without auth redirect
    const verifyRes = await fetch(`${BASE_URL}/googled9330869350a0aa6.html`, { redirect: 'manual' })
    assert.equal(verifyRes.status, 200)
    const verifyTxt = await verifyRes.text()
    assert.ok(verifyTxt.includes('google-site-verification: googled9330869350a0aa6.html'))
    console.log('PASS [3] GET /googled9330869350a0aa6.html -> HTTP 200 public access (unredirected)')

    // 4. Verify /sign-in & /sign-up render Google Auth button
    const signInHtml = await (await fetch(`${BASE_URL}/sign-in`)).text()
    assert.ok(signInHtml.includes('Sign in with Google'), '/sign-in must render Sign in with Google button')
    const signUpHtml = await (await fetch(`${BASE_URL}/sign-up`)).text()
    assert.ok(signUpHtml.includes('Sign up with Google'), '/sign-up must render Sign up with Google button')
    console.log('PASS [4] /sign-in & /sign-up render Google Login and Registration buttons cleanly')

    // 5. Verify /api/auth/providers & Google OAuth redirect URL honor remote host headers (NEVER localhost)
    const provRes = await fetch(`${BASE_URL}/api/auth/providers`, {
      headers: {
        'x-forwarded-host': 'trackzysoft.vercel.app',
        'x-forwarded-proto': 'https',
      },
    })
    assert.equal(provRes.status, 200)
    const providers = await provRes.json()
    assert.ok(providers.google, 'Google OAuth provider must be registered in /api/auth/providers')
    assert.equal(providers.google.callbackUrl, 'https://trackzysoft.vercel.app/api/auth/callback/google')
    console.log('PASS [5] /api/auth/providers exposes Google OAuth with https://trackzysoft.vercel.app/api/auth/callback/google (no localhost!)')

    // 6. Verify initiating Google OAuth via /api/auth/signin/google redirects to accounts.google.com with production redirect_uri
    const csrfRes = await fetch(`${BASE_URL}/api/auth/csrf`, {
      headers: {
        'x-forwarded-host': 'trackzysoft.vercel.app',
        'x-forwarded-proto': 'https',
      },
    })
    assert.equal(csrfRes.status, 200)
    const { csrfToken } = await csrfRes.json()
    const rawCookies = typeof csrfRes.headers.getSetCookie === 'function'
      ? csrfRes.headers.getSetCookie()
      : [csrfRes.headers.get('set-cookie') || '']
    const cookieHeader = rawCookies.map((c) => c.split(';')[0]).filter(Boolean).join('; ')

    const oauthRes = await fetch(`${BASE_URL}/api/auth/signin/google`, {
      method: 'POST',
      redirect: 'manual',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        cookie: cookieHeader,
        'x-forwarded-host': 'trackzysoft.vercel.app',
        'x-forwarded-proto': 'https',
      },
      body: new URLSearchParams({
        csrfToken,
        callbackUrl: 'https://trackzysoft.vercel.app/',
      }),
    })
    assert.ok(oauthRes.status === 302 || oauthRes.status === 303, `Expected 302/303 redirect from Google signin, got ${oauthRes.status}`)
    const oauthLocation = oauthRes.headers.get('location') || ''
    assert.ok(oauthLocation.startsWith('https://accounts.google.com/o/oauth2/v2/auth'), `Expected Google OAuth URL, got ${oauthLocation}`)
    assert.ok(oauthLocation.includes('client_id=dummy-google-client-id.apps.googleusercontent.com&'), `Expected sanitized client_id without https://, got ${oauthLocation}`)
    assert.ok(oauthLocation.includes('redirect_uri=https%3A%2F%2Ftrackzysoft.vercel.app%2Fapi%2Fauth%2Fcallback%2Fgoogle'), `Expected production callback in Google redirect, got ${oauthLocation}`)
    assert.ok(!oauthLocation.toLowerCase().includes('localhost'), `OAuth redirect must NEVER contain localhost: ${oauthLocation}`)
    console.log('PASS [6] POST /api/auth/signin/google -> 302 accounts.google.com with production redirect_uri (no localhost!)')

    console.log('\nALL SEO (SITEMAP / ROBOTS / NO-LOCALHOST) & GOOGLE OAUTH CHECKS PASSED!')
  } finally {
    if (serverProc) serverProc.kill()
    await pg.stop().catch(() => {})
    fs.rmSync(TEST_PG_DIR, { recursive: true, force: true })
  }
}

main().catch((err) => {
  console.error('SEO / GOOGLE AUTH TEST FAILURE:', err)
  process.exit(1)
})
