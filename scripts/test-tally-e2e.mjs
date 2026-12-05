import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import EmbeddedPostgres from 'embedded-postgres'
import ExcelJS from 'exceljs'
import PDFDocument from 'pdfkit'
import { Pool } from 'pg'

const ROOT = process.cwd()
const TEST_PG_DIR = path.join(ROOT, '.pgdata-e2e')
const TEST_PG_PORT = 5444
const TEST_HTTP_PORT = 3199
const BASE_URL = `http://127.0.0.1:${TEST_HTTP_PORT}`
const DB_URL = `postgresql://postgres:postgres@127.0.0.1:${TEST_PG_PORT}/visittrack`

function waitForUrl(url, timeoutMs = 40_000) {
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

async function signIn(email, password) {
  const jar = new Map()
  const collectCookies = (res) => {
    const raw = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : []
    for (const c of raw) {
      const [kv] = c.split(';')
      const eq = kv.indexOf('=')
      if (eq > 0) jar.set(kv.slice(0, eq).trim(), kv.slice(eq + 1).trim())
    }
  }
  const cookieHeader = () => Array.from(jar.entries()).map(([k, v]) => `${k}=${v}`).join('; ')

  const csrfRes = await fetch(`${BASE_URL}/api/auth/csrf`)
  collectCookies(csrfRes)
  const { csrfToken } = await csrfRes.json()

  const loginRes = await fetch(`${BASE_URL}/api/auth/callback/credentials`, {
    method: 'POST',
    redirect: 'manual',
    headers: {
      'content-type': 'application/x-www-form-urlencoded',
      cookie: cookieHeader(),
    },
    body: new URLSearchParams({
      csrfToken,
      email,
      password,
      callbackUrl: `${BASE_URL}/`,
    }),
  })
  collectCookies(loginRes)
  const ck = cookieHeader()
  assert.ok(ck.includes('session-token'), `Expected session cookie for ${email}`)
  return ck
}

function buildInvoicePdfBuffer() {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 40, size: 'A4' })
    const chunks = []
    doc.on('data', (c) => chunks.push(c))
    doc.on('end', () => resolve(Buffer.concat(chunks)))
    doc.on('error', reject)
    doc.fontSize(14).text('TAX INVOICE', 40, 40)
    doc.fontSize(10)
    doc.text('Sold By: Demo Seller Co', 40, 70)
    doc.text('Billed To: E2E Customer Private Ltd', 40, 95)
    doc.text('GSTIN: 29AABCU9603R1ZM', 40, 110)
    doc.text('Invoice No: E2E-2026-01', 380, 70)
    doc.text('Date: 04-12-2026', 380, 90)
    doc.text('Item', 40, 150)
    doc.text('Qty', 260, 150)
    doc.text('Rate', 340, 150)
    doc.text('Amount', 440, 150)
    doc.text('Industrial Valve', 40, 175)
    doc.text('5', 260, 175)
    doc.text('1000', 340, 175)
    doc.text('5000.00', 440, 175)
    doc.text('Sub Total: 5000.00', 360, 220)
    doc.text('CGST 9%: 450.00', 360, 240)
    doc.text('SGST 9%: 450.00', 360, 260)
    doc.text('Grand Total: 5900.00', 360, 285)
    doc.end()
  })
}

async function run() {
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
    // Apply schema migrations 0000..0006 cleanly
    const pool = new Pool({ connectionString: DB_URL })
    const drizzleFiles = fs.readdirSync(path.join(ROOT, 'drizzle')).filter((f) => f.endsWith('.sql')).sort()
    for (const f of drizzleFiles) {
      const sqlTxt = fs.readFileSync(path.join(ROOT, 'drizzle', f), 'utf8').replace(/--> statement-breakpoint/g, ';')
      await pool.query(sqlTxt)
    }

    // Seed accounts & upgrade Rahul Sharma to PRO so /convert feature is enabled
    const seedProc = spawn('node', ['scripts/seed.mjs'], {
      cwd: ROOT,
      env: { ...process.env, DATABASE_URL: DB_URL, NODE_ENV: 'development' },
      stdio: 'inherit',
    })
    await new Promise((res, rej) => seedProc.on('exit', (c) => (c === 0 ? res() : rej(new Error(`seed exit ${c}`)))))

    const proRes = await pool.query(`SELECT id FROM visittrack_plans WHERE code = 'PRO' LIMIT 1`)
    if (proRes.rows[0]) {
      await pool.query(
        `UPDATE visittrack_subscriptions SET plan_id = $1, status = 'ACTIVE', expiry_date = now() + interval '30 days'`,
        [proRes.rows[0].id],
      )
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
          AUTH_SECRET: 'e2e-test-auth-secret-32-characters-minimum',
          AUTH_URL: BASE_URL,
          NEXT_PUBLIC_APP_URL: BASE_URL,
          NODE_ENV: 'production',
        },
        stdio: 'pipe',
      },
    )

    // Wait for server and trigger bootstrap via sign-in so plans exist, then set PRO plan for test users
    await waitForUrl(`${BASE_URL}/sign-in`)

    // 1. Authenticate as Tenant A (Rahul Sharma)
    const cookieA = await signIn('rahul.sharma@visittrack.com', 'Rep@123')
    await fetch(`${BASE_URL}/convert`, { headers: { cookie: cookieA } }) // triggers ensurePlatformBootstrapped()

    const pool2 = new Pool({ connectionString: DB_URL })
    const proRes2 = await pool2.query(`SELECT id FROM visittrack_plans WHERE code = 'PRO' LIMIT 1`)
    assert.ok(proRes2.rows[0], 'PRO plan must exist after bootstrap')
    await pool2.query(
      `UPDATE visittrack_subscriptions SET plan_id = $1, status = 'ACTIVE', expiry_date = now() + interval '30 days'`,
      [proRes2.rows[0].id],
    )
    await pool2.end()

    const convertPageRes = await fetch(`${BASE_URL}/convert`, { headers: { cookie: cookieA } })
    assert.equal(convertPageRes.status, 200)
    const html = await convertPageRes.text()
    assert.ok(html.includes('TallyPrime AI Accounting'), '/convert renders TallyPrime AI Accounting UI')
    assert.ok(html.includes('Raw Table Extractor'), '/convert preserves Raw Table Extractor toggle')
    console.log('PASS E2E-1: /convert page renders both TallyPrime AI Engine & Raw Table mode')

    // 2. Analyze Sales Invoice PDF + CSV batch
    const pdfBuf = await buildInvoicePdfBuffer()
    const fd = new FormData()
    fd.append('files', new File([pdfBuf], 'sales-e2e.pdf', { type: 'application/pdf' }))
    fd.append('companyName', 'Demo Seller Co')

    const analyzeRes = await fetch(`${BASE_URL}/api/convert/tally/analyze`, {
      method: 'POST',
      headers: { cookie: cookieA },
      body: fd,
    })
    assert.equal(analyzeRes.status, 200)
    const analysis = await analyzeRes.json()
    assert.equal(analysis.ok, true)
    assert.equal(analysis.documents[0].subType, 'GST_SALES_INVOICE')
    assert.equal(analysis.documents[0].vouchers[0].grandTotal.value, 5900)
    console.log('PASS E2E-2: /api/convert/tally/analyze classified Sales Invoice with GST accurately')

    // 3. Edit party ledger mapping & export to TallyPrime .xlsx
    analysis.documents[0].vouchers[0].partyLedgerName.value = 'E2E Confirmed Tally Party A/c'
    const exportRes = await fetch(`${BASE_URL}/api/convert/tally/export`, {
      method: 'POST',
      headers: { cookie: cookieA, 'content-type': 'application/json' },
      body: JSON.stringify({ documents: analysis.documents, saveLearnedMappings: true }),
    })
    assert.equal(exportRes.status, 200)
    const xlsxBuf = Buffer.from(await exportRes.arrayBuffer())
    const wb = new ExcelJS.Workbook()
    await wb.xlsx.load(xlsxBuf)
    const ws = wb.getWorksheet('Accounting Voucher')
    assert.ok(ws, 'Exported workbook has official Accounting Voucher sheet')
    assert.equal(ws.getRow(1).getCell(1).value, 'Voucher Date')
    assert.equal(ws.getRow(2).getCell(13).value, 'E2E Confirmed Tally Party A/c')
    assert.equal(ws.getRow(2).getCell(14).value, 5900)
    console.log('PASS E2E-3: /api/convert/tally/export built valid TallyPrime .xlsx & persisted mapping')

    // 4. Re-upload SAME invoice -> verify learned ledger mapping applied + history duplicate detected
    const fd2 = new FormData()
    fd2.append('files', new File([pdfBuf], 'sales-e2e-again.pdf', { type: 'application/pdf' }))
    fd2.append('companyName', 'Demo Seller Co')
    const reAnalyzeRes = await fetch(`${BASE_URL}/api/convert/tally/analyze`, {
      method: 'POST',
      headers: { cookie: cookieA },
      body: fd2,
    })
    const reAnalysis = await reAnalyzeRes.json()
    assert.equal(
      reAnalysis.documents[0].vouchers[0].partyLedgerName.value,
      'E2E Confirmed Tally Party A/c',
      'Confirmed workspace mapping reused cleanly',
    )
    assert.ok(
      reAnalysis.documents[0].issues.some((i) => i.code === 'DUPLICATE_INVOICE_IN_HISTORY'),
      'History duplicate flag raised on re-upload',
    )
    console.log('PASS E2E-4: Workspace learning applied confirmed ledger + caught historical duplicate')

    // 5. Tenant isolation check: Tenant B must NOT see Tenant A's mappings
    const cookieB = await signIn('superadmin@visittrack.com', 'Admin@123')
    const mapBRes = await fetch(`${BASE_URL}/api/convert/tally/mappings`, { headers: { cookie: cookieB } })
    const mapB = await mapBRes.json()
    assert.equal(mapB.mappings.length, 0, 'Tenant B must have zero visibility into Tenant A mappings')
    console.log('PASS E2E-5: Strict tenant isolation verified across workspaces')

    // 6. Existing raw /api/convert remains operational
    const rawFd = new FormData()
    rawFd.append('file', new File([Buffer.from('Date,Item,Amount\n2026-12-01,Pen,100')], 'raw.csv', { type: 'text/csv' }))
    rawFd.append('mode', 'download')
    const rawRes = await fetch(`${BASE_URL}/api/convert`, {
      method: 'POST',
      headers: { cookie: cookieA },
      body: rawFd,
    })
    assert.equal(rawRes.status, 200)
    console.log('PASS E2E-6: Existing raw /api/convert remains fully operational')
  } finally {
    if (serverProc) serverProc.kill()
    await pg.stop().catch(() => {})
    fs.rmSync(TEST_PG_DIR, { recursive: true, force: true })
  }
}

run().catch((err) => {
  console.error('E2E FAILURE:', err)
  process.exit(1)
})
