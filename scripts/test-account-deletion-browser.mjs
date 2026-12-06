import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createHmac } from 'node:crypto'
import fs from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { hash } from 'bcryptjs'
import EmbeddedPostgres from 'embedded-postgres'
import { Pool } from 'pg'
import { chromium } from 'playwright-core'

const ROOT = process.cwd()
const TEST_PG_DIR = path.join(ROOT, '.pgdata-del-e2e')
const TEST_PG_PORT = 5448
const TEST_HTTP_PORT = 3205
const TEST_SMTP_PORT = 2525
const BASE_URL = `http://127.0.0.1:${TEST_HTTP_PORT}`
const DB_URL = `postgresql://postgres:postgres@127.0.0.1:${TEST_PG_PORT}/visittrack`
const AUTH_SECRET = 'deletion-browser-e2e-secret-min-32-chars'
const WEBHOOK_SECRET = 'razorpay-webhook-e2e-secret'

function startMockSmtpServer(port) {
  const receivedBodies = []
  const server = net.createServer((socket) => {
    let inData = false
    let bodyBuf = ''
    let lineBuf = ''
    socket.write('220 localhost ESMTP MockSMTP\r\n')
    socket.on('data', (chunk) => {
      lineBuf += chunk.toString('utf8')
      let idx
      while ((idx = lineBuf.indexOf('\n')) !== -1) {
        const line = lineBuf.slice(0, idx + 1)
        lineBuf = lineBuf.slice(idx + 1)
        const trimmed = line.replace(/\r?\n$/, '')
        if (inData) {
          if (trimmed === '.') {
            inData = false
            receivedBodies.push(bodyBuf)
            bodyBuf = ''
            socket.write('250 2.0.0 OK\r\n')
          } else {
            bodyBuf += line
          }
        } else if (/^EHLO|^HELO/i.test(trimmed)) {
          socket.write('250-localhost\r\n250 AUTH PLAIN LOGIN\r\n')
        } else if (/^AUTH PLAIN/i.test(trimmed)) {
          socket.write('235 2.7.0 Authentication successful\r\n')
        } else if (/^AUTH LOGIN/i.test(trimmed)) {
          socket.write('334 VXNlcm5hbWU6\r\n')
        } else if (/^MAIL FROM|^RCPT TO|^RSET|^NOOP/i.test(trimmed)) {
          socket.write('250 2.1.0 OK\r\n')
        } else if (/^DATA$/i.test(trimmed)) {
          inData = true
          socket.write('354 Start mail input\r\n')
        } else if (/^QUIT$/i.test(trimmed)) {
          socket.write('221 Bye\r\n')
          socket.end()
        } else {
          socket.write('334 UGFzc3dvcmQ6\r\n')
        }
      }
    })
  })
  return new Promise((resolve) => {
    server.listen(port, '127.0.0.1', () => resolve({ server, receivedBodies }))
  })
}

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

async function launchBrowser() {
  for (const channel of ['msedge', 'chrome']) {
    try {
      return await chromium.launch({ channel, headless: true })
    } catch {
      // try next
    }
  }
  throw new Error('Could not launch headless Chromium via msedge or chrome')
}

async function signInViaBrowser(page, email, password) {
  await page.goto(`${BASE_URL}/sign-in`, { waitUntil: 'networkidle' })
  await page.fill('input[name="email"]', email)
  await page.fill('input[name="password"]', password)
  await page.click('button.auth-submit')
  await page.waitForURL((url) => new URL(url).pathname === '/', { timeout: 20_000 })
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
  let browser
  let smtpServer
  const pool = new Pool({ connectionString: DB_URL })

  try {
    const drizzleFiles = fs
      .readdirSync(path.join(ROOT, 'drizzle'))
      .filter((f) => f.endsWith('.sql'))
      .sort()
    for (const f of drizzleFiles) {
      const sqlTxt = fs.readFileSync(path.join(ROOT, 'drizzle', f), 'utf8').replace(/--> statement-breakpoint/g, ';')
      await pool.query(sqlTxt)
    }

    // Seed two completely isolated workspaces: Parent A (+ Team Member A1) and Parent B
    const pwHash = await hash('Pass@12345', 10)
    const [{ id: parentAId }] = (
      await pool.query(
        `INSERT INTO visittrack_users (email, name, password_hash, role, email_verified_at, trial_days_left)
         VALUES ($1, $2, $3, 'FIELD_REP', now(), 60) RETURNING id`,
        ['e2e.parent.a@gmail.com', 'Parent A', pwHash],
      )
    ).rows
    const [{ id: memberA1Id }] = (
      await pool.query(
        `INSERT INTO visittrack_users (email, name, password_hash, role, email_verified_at, team_owner_id, team_role)
         VALUES ($1, $2, $3, 'FIELD_REP', now(), $4, 'FIELD_REP') RETURNING id`,
        ['e2e.member.a1@gmail.com', 'Member A1', pwHash, parentAId],
      )
    ).rows
    const [{ id: parentBId }] = (
      await pool.query(
        `INSERT INTO visittrack_users (email, name, password_hash, role, email_verified_at, trial_days_left)
         VALUES ($1, $2, $3, 'FIELD_REP', now(), 60) RETURNING id`,
        ['e2e.parent.b@gmail.com', 'Parent B', pwHash],
      )
    ).rows

    await pool.query(
      `INSERT INTO visittrack_subscriptions (user_id, status, billing_cycle, expiry_date)
       VALUES ($1, 'TRIAL', 'TRIAL', now() + interval '60 days'),
              ($2, 'ACTIVE', 'TEAM_SEAT', now() + interval '365 days'),
              ($3, 'TRIAL', 'TRIAL', now() + interval '60 days')`,
      [parentAId, memberA1Id, parentBId],
    )
    await pool.query(
      `INSERT INTO visittrack_companies (user_id, tenant_id, created_by_user_id, name, city)
       VALUES ($1, $2, $1, 'A1 Shared Company', 'Surat'),
              ($3, $3, $3, 'Parent B Protected Co', 'Vadodara')`,
      [memberA1Id, parentAId, parentBId],
    )
    // Add an unpaid CREATED Razorpay order for Parent A to test delayed webhook rejection after deletion
    await pool.query(
      `INSERT INTO visittrack_payments (user_id, billing_cycle, amount_inr, discount_inr, final_amount_inr, razorpay_order_id, status)
       VALUES ($1, 'MONTHLY', 499, 0, 499, 'order_e2e_parent_a_late', 'CREATED')`,
      [parentAId],
    )

    const smtp = await startMockSmtpServer(TEST_SMTP_PORT)
    smtpServer = smtp.server

    serverProc = spawn(
      process.execPath,
      [path.join(ROOT, 'node_modules/next/dist/bin/next'), 'start', '-p', String(TEST_HTTP_PORT), '-H', '127.0.0.1'],
      {
        cwd: ROOT,
        env: {
          ...process.env,
          DATABASE_URL: DB_URL,
          AUTH_SECRET,
          RAZORPAY_WEBHOOK_SECRET: WEBHOOK_SECRET,
          SMTP_HOST: '127.0.0.1',
          SMTP_PORT: String(TEST_SMTP_PORT),
          SMTP_SECURE: 'false',
          SMTP_USER: 'test-smtp',
          SMTP_PASS: 'test-smtp-pass',
          SMTP_FROM: 'no-reply@trackzysoft.test',
          NODE_ENV: 'production',
        },
        stdio: 'pipe',
      },
    )
    await waitForUrl(`${BASE_URL}/sign-in`)

    browser = await launchBrowser()

    // Separate browser contexts for Parent B, Member A1, and Parent A
    const ctxB = await browser.newContext()
    const ctxA1 = await browser.newContext()
    const ctxA = await browser.newContext()
    const pageB = await ctxB.newPage()
    const pageA1 = await ctxA1.newPage()
    const pageA = await ctxA.newPage()

    await signInViaBrowser(pageB, 'e2e.parent.b@gmail.com', 'Pass@12345')
    await signInViaBrowser(pageA1, 'e2e.member.a1@gmail.com', 'Pass@12345')
    await signInViaBrowser(pageA, 'e2e.parent.a@gmail.com', 'Pass@12345')

    // Capture Parent A's pre-deletion session cookie for old-JWT replay test
    const cookiesA = await ctxA.cookies()
    const oldCookieHeaderA = cookiesA.map((c) => `${c.name}=${c.value}`).join('; ')

    // 1. Member A1 opens /profile, verifies Team Member warning, confirms modal & deletes account
    await pageA1.goto(`${BASE_URL}/profile`, { waitUntil: 'networkidle' })
    const a1ScopeText = await pageA1.locator('#delete-account').innerText()
    assert.ok(a1ScopeText.includes('Team Member Scope'), 'Team member scope banner must be visible')

    await pageA1.fill('input[name="confirmationText"]', 'DELETE')
    await pageA1.fill('input[name="deletePassword"]', 'Pass@12345')
    await pageA1.click('button:has-text("Review & Delete Account")')
    await pageA1.waitForSelector('div[role="dialog"].delete-confirm-modal')
    await pageA1.click('button:has-text("Permanently Delete Account")')
    await pageA1.waitForURL((url) => url.pathname === '/sign-in' && url.searchParams.get('deleted') === '1', {
      timeout: 20_000,
    })
    assert.ok((await pageA1.locator('.auth-success').innerText()).includes('permanently deleted'))
    console.log('PASS E2E [1] Team Member A1 deleted via Profile UI confirmation dialog -> redirected to /sign-in?deleted=1')

    // Verify Parent A STILL sees A1 Shared Company!
    await pageA.goto(`${BASE_URL}/companies`, { waitUntil: 'networkidle' })
    const parentACompaniesText = await pageA.locator('body').innerText()
    assert.ok(parentACompaniesText.includes('A1 Shared Company'), 'Shared company created by A1 must remain visible to Parent A')
    console.log('PASS E2E [2] Parent A still sees A1 Shared Company after A1 deleted self')

    // 2. Parent A tests wrong password first (must NOT show success or redirect), then deletes workspace
    await pageA.goto(`${BASE_URL}/profile`, { waitUntil: 'networkidle' })
    const parentScopeText = await pageA.locator('#delete-account').innerText()
    assert.ok(parentScopeText.includes('Workspace Owner Warning'), 'Parent workspace warning must be displayed')

    await pageA.fill('input[name="confirmationText"]', 'DELETE')
    await pageA.fill('input[name="deletePassword"]', 'WrongPass@1')
    await pageA.click('button:has-text("Review & Delete Account")')
    await pageA.waitForSelector('div[role="dialog"].delete-confirm-modal')
    await pageA.click('button:has-text("Permanently Delete Account")')
    await pageA.waitForSelector('.danger-card .action-error')
    assert.ok((await pageA.locator('.danger-card .action-error').innerText()).includes('verification failed'))

    await pageA.fill('input[name="deletePassword"]', 'Pass@12345')
    await pageA.click('button:has-text("Review & Delete Account")')
    await pageA.waitForSelector('div[role="dialog"].delete-confirm-modal')
    await pageA.click('button:has-text("Permanently Delete Account")')
    await pageA.waitForURL((url) => url.pathname === '/sign-in' && url.searchParams.get('deleted') === '1', {
      timeout: 20_000,
    })
    console.log('PASS E2E [3] Parent A wrong password blocked safely; valid deletion removed workspace and cleared session')

    // 3. Old JWT cookie replay check -> 401 on protected APIs & browser redirect to /sign-in on /profile
    const staleStatusRes = await fetch(`${BASE_URL}/api/auth/session-status`, {
      headers: { cookie: oldCookieHeaderA },
    })
    assert.equal(staleStatusRes.status, 401, 'Old JWT of deleted user must return HTTP 401')
    const staleReportsRes = await fetch(`${BASE_URL}/api/reports`, {
      headers: { cookie: oldCookieHeaderA },
    })
    assert.equal(staleReportsRes.status, 401, 'Old JWT accessing /api/reports must return HTTP 401')

    const ctxStale = await browser.newContext()
    await ctxStale.addCookies(cookiesA)
    const pageStale = await ctxStale.newPage()
    await pageStale.goto(`${BASE_URL}/profile`, { waitUntil: 'networkidle' })
    assert.equal(new URL(pageStale.url()).pathname, '/sign-in', 'Browser replaying old JWT on /profile must redirect to /sign-in')
    await ctxStale.close()
    console.log('PASS E2E [4] Old JWT token immediately rejected on API & browser navigation after account deletion')

    // 4. Parent B active browser session & protected company check
    const statusB = await pageB.evaluate(async () => {
      const r = await fetch('/api/auth/session-status')
      return r.status
    })
    assert.equal(statusB, 200, 'Parent B active session must stay 200 OK')
    await pageB.goto(`${BASE_URL}/companies`, { waitUntil: 'networkidle' })
    const parentBCompaniesText = await pageB.locator('body').innerText()
    assert.ok(parentBCompaniesText.includes('Parent B Protected Co'), 'Parent B company must remain untouched')
    console.log('PASS E2E [5] Parent B session and protected companies remain 100% active & untouched')

    // 5. Deleted Parent A registers again via /sign-up with the SAME email (completes OTP + signs in -> fresh empty workspace)
    await pageA.goto(`${BASE_URL}/sign-up`, { waitUntil: 'networkidle' })
    await pageA.fill('input[name="name"]', 'Parent A Reborn')
    await pageA.fill('input[name="email"]', 'e2e.parent.a@gmail.com')
    await pageA.fill('input[name="password"]', 'RebornPass@123')
    await pageA.click('button.auth-submit')
    await pageA.waitForSelector('input[inputmode="numeric"]', { timeout: 20_000 })

    // Extract the actual 6-digit OTP code delivered through our local loopback SMTP mock
    const otpMail = smtp.receivedBodies.findLast((body) => body.includes('verification code is'))
    assert.ok(otpMail, 'Verification OTP email must be delivered via SMTP')
    const otpMatch = otpMail.match(/verification code is (\d{6})/)
    assert.ok(otpMatch, '6-digit verification code must appear in delivered email')
    const knownCode = otpMatch[1]

    await pageA.fill('input[inputmode="numeric"]', knownCode)
    await pageA.click('button:has-text("Verify email")')
    await pageA.waitForURL((url) => new URL(url).pathname === '/', { timeout: 20_000 })
    await pageA.goto(`${BASE_URL}/companies`, { waitUntil: 'networkidle' })
    const rebornText = await pageA.locator('body').innerText()
    assert.ok(!rebornText.includes('A1 Shared Company'), 'Re-registered account must NOT see previous deleted companies')
    assert.ok(!rebornText.includes('Parent B Protected Co'), 'Re-registered account must NEVER see Parent B data')
    console.log('PASS E2E [6] Re-registration with same deleted email succeeded via UI OTP and opened a fresh isolated dashboard')

    // 6. Delayed Razorpay webhook arrives for old deleted order AFTER re-registration
    const webhookPayload = JSON.stringify({
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: 'pay_e2e_late_1',
            order_id: 'order_e2e_parent_a_late',
            amount: 49900,
          },
        },
      },
    })
    const webhookSig = createHmac('sha256', WEBHOOK_SECRET).update(webhookPayload).digest('hex')
    const webhookRes = await fetch(`${BASE_URL}/api/payments/webhook`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-razorpay-signature': webhookSig,
      },
      body: webhookPayload,
    })
    assert.equal(webhookRes.status, 200)
    const webhookJson = await webhookRes.json()
    assert.equal(webhookJson.status, 'IGNORED_DELETED_USER')

    const { rows: rebornSubRows } = await pool.query(
      `SELECT s.status FROM visittrack_subscriptions s
       JOIN visittrack_users u ON u.id = s.user_id
       WHERE u.email = 'e2e.parent.a@gmail.com'`,
    )
    assert.equal(rebornSubRows[0]?.status, 'EXPIRED', 'Reborn account must remain EXPIRED and unaffected by old webhook')
    console.log('PASS E2E [7] Delayed Razorpay webhook API rejected upgrade on deleted order and left reborn account untouched')

    console.log('\nALL 7 BROWSER & API ACCOUNT DELETION E2E TESTS PASSED!')
  } finally {
    await browser?.close().catch(() => {})
    smtpServer?.close()
    if (serverProc) serverProc.kill()
    await pool.end().catch(() => {})
    await pg.stop().catch(() => {})
    fs.rmSync(TEST_PG_DIR, { recursive: true, force: true })
  }
}

main().catch((err) => {
  console.error('BROWSER E2E ACCOUNT DELETION FAILURE:', err)
  process.exit(1)
})
