import { Pool } from 'pg'
import { hash } from 'bcryptjs'

if (process.env.NODE_ENV === 'production') throw new Error('The demo seed is disabled in production.')
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required.')

const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 })
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date())
const demos = [
  { email: 'karangangera53@gmail.com', name: 'Karan Gangera (Super Admin)', password: 'Sadmin@1234', role: 'SUPER_ADMIN', mustChangePassword: true },
  { email: 'superadmin@visittrack.com', name: 'Samira Admin', password: 'Admin@123', role: 'SUPER_ADMIN', mustChangePassword: false },
  { email: 'rahul.sharma@visittrack.com', name: 'Rahul Sharma', password: 'Rep@123', role: 'FIELD_REP', mustChangePassword: false },
]
const demoCompanies = [
  { name: 'Tata Consultancy Services', contact: 'Ananya Sharma', phone: '+91 98765 43210', address: 'Nirmal Building, Nariman Point', city: 'Mumbai, Maharashtra', priority: 'HIGH' },
  { name: 'Reliance Industries', contact: 'Rohan Mehta', phone: '+91 98200 11342', address: 'Maker Chambers IV, Nariman Point', city: 'Mumbai, Maharashtra', priority: 'HIGH' },
  { name: 'Apex Infotech', contact: 'Priya Desai', phone: '+91 97654 88721', address: 'Baner Road', city: 'Pune, Maharashtra', priority: 'MEDIUM' },
  { name: 'Infosys Limited', contact: 'Karan Kulkarni', phone: '+91 98900 22114', address: 'Hinjawadi Phase 2', city: 'Pune, Maharashtra', priority: 'MEDIUM' },
  { name: 'Mahindra Logistics', contact: 'Ishita Rao', phone: '+91 98190 14322', address: 'Mahindra Towers, Worli', city: 'Mumbai, Maharashtra', priority: 'LOW' },
  { name: 'Blue Dart Express', contact: 'Nikhil Patil', phone: '+91 98191 12001', address: 'Andheri East', city: 'Mumbai, Maharashtra', priority: 'LOW' },
]

try {
  const clients = await Promise.all(demos.map(async (demo) => {
    const passwordHash = await hash(demo.password, 12)
    const { rows } = await pool.query(
      `INSERT INTO visittrack_users (email, name, password_hash, role, must_change_password, email_verified_at, daily_target, streak_days, trial_days_left)
       VALUES ($1, $2, $3, $4::visittrack_role, $5, now(), 4, 5, 60)
       ON CONFLICT (email) DO UPDATE SET name = EXCLUDED.name, password_hash = EXCLUDED.password_hash, role = EXCLUDED.role, is_active = TRUE, email_verified_at = COALESCE(visittrack_users.email_verified_at, now()), updated_at = now()
       RETURNING id, email`,
      [demo.email, demo.name, passwordHash, demo.role, Boolean(demo.mustChangePassword)],
    )
    const user = rows[0]
    await pool.query(
      `INSERT INTO visittrack_subscriptions (user_id, status, trial_start, expiry_date)
       VALUES ($1, 'TRIAL', now(), now() + interval '60 days')
       ON CONFLICT (user_id) DO NOTHING`, [user.id],
    )
    return { ...demo, user }
  }))

  const rep = clients.find((item) => item.role === 'FIELD_REP').user
  const companyIds = []
  for (const company of demoCompanies) {
    let result = await pool.query('SELECT id FROM visittrack_companies WHERE user_id = $1 AND name = $2 LIMIT 1', [rep.id, company.name])
    if (!result.rows[0]) result = await pool.query(
      `INSERT INTO visittrack_companies (user_id, tenant_id, name, contact_person, phone, address, city, priority)
       VALUES ($1, $1, $2, $3, $4, $5, $6, $7::visittrack_priority) RETURNING id`,
      [rep.id, company.name, company.contact, company.phone, company.address, company.city, company.priority],
    )
    companyIds.push(result.rows[0].id)
  }

  const records = [
    { companyId: companyIds[0], start: '09:12:08', end: '10:28:41', duration: 4593, breakSeconds: 2135, note: 'Follow-up Scheduled' },
    { companyId: companyIds[2], start: '11:04:16', end: '12:16:02', duration: 4306, breakSeconds: 0, note: 'Contract Proposal Signed' },
  ]
  const existingToday = await pool.query('SELECT id FROM visittrack_punch_records WHERE user_id = $1 AND date_ist = $2 LIMIT 1', [rep.id, today])
  if (!existingToday.rows.length) {
    for (const record of records) {
      await pool.query(
        `INSERT INTO visittrack_punch_records (user_id, tenant_id, company_id, date_ist, punch_in, punch_out, duration_seconds, duration_minutes, break_seconds, status, work_note)
         VALUES ($1, $1, $2, $3, ($3::date + $4::time) AT TIME ZONE 'Asia/Kolkata', ($3::date + $5::time) AT TIME ZONE 'Asia/Kolkata', $6, $7, $8, 'COMPLETED', $9)`,
        [rep.id, record.companyId, today, record.start, record.end, record.duration, Math.round(record.duration / 60), record.breakSeconds, record.note],
      )
    }
  } else {
    for (const record of records) {
      await pool.query(
        `UPDATE visittrack_punch_records SET break_seconds = $4
         WHERE user_id = $1 AND company_id = $2 AND date_ist = $3
           AND punch_in = ($3::date + $5::time) AT TIME ZONE 'Asia/Kolkata'`,
        [rep.id, record.companyId, today, record.breakSeconds, record.start],
      )
    }
  }
  console.log('TrackzySoft development seed is ready.')
  console.log('Demo sign-in: superadmin@visittrack.com / Admin@123')
  console.log('Demo sign-in: rahul.sharma@visittrack.com / Rep@123')
} finally {
  await pool.end()
}
