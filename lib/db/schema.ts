import { sql } from 'drizzle-orm'
import { boolean, date, integer, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid, index } from 'drizzle-orm/pg-core'

export const roleEnum = pgEnum('visittrack_role', ['FIELD_REP', 'SUPER_ADMIN'])
export const priorityEnum = pgEnum('visittrack_priority', ['HIGH', 'MEDIUM', 'LOW'])
export const visitStatusEnum = pgEnum('visittrack_visit_status', ['IN_PROGRESS', 'COMPLETED'])
export const subscriptionStatusEnum = pgEnum('visittrack_subscription_status', ['TRIAL', 'ACTIVE', 'EXPIRED', 'SUSPENDED'])

export const users = pgTable('visittrack_users', {
  id: uuid('id').defaultRandom().primaryKey(),
  email: text('email').notNull().unique(),
  name: text('name').notNull(),
  phone: text('phone'),
  passwordHash: text('password_hash').notNull(),
  role: roleEnum('role').notNull().default('FIELD_REP'),
  internalNote: text('internal_note'),
  streakDays: integer('streak_days').notNull().default(0),
  dailyTarget: integer('daily_target').notNull().default(4),
  trialDaysLeft: integer('trial_days_left').notNull().default(60),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

export const companies = pgTable('visittrack_companies', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  name: text('name').notNull(),
  contactPerson: text('contact_person'),
  phone: text('phone'),
  address: text('address').notNull().default(''),
  city: text('city').notNull().default(''),
  priority: priorityEnum('priority').notNull().default('MEDIUM'),
  isArchived: boolean('is_archived').notNull().default(false),
  notes: text('notes'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [index('visittrack_companies_owner_created').on(table.userId, table.createdAt)])

export const punchRecords = pgTable('visittrack_punch_records', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  companyId: uuid('company_id').notNull().references(() => companies.id, { onDelete: 'cascade' }),
  dateIst: date('date_ist').notNull(),
  punchIn: timestamp('punch_in', { withTimezone: true }).notNull().defaultNow(),
  punchOut: timestamp('punch_out', { withTimezone: true }),
  isOnBreak: boolean('is_on_break').notNull().default(false),
  breakStart: timestamp('break_start', { withTimezone: true }),
  breakSeconds: integer('break_seconds').notNull().default(0),
  durationMinutes: integer('duration_minutes').notNull().default(0),
  durationSeconds: integer('duration_seconds').notNull().default(0),
  status: visitStatusEnum('status').notNull().default('IN_PROGRESS'),
  workNote: text('work_note'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index('visittrack_punch_owner_date').on(table.userId, table.dateIst),
  uniqueIndex('visittrack_one_active_visit_per_user').on(table.userId).where(sql`status = 'IN_PROGRESS' AND punch_out IS NULL`),
])

export const subscriptions = pgTable('visittrack_subscriptions', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').notNull().unique().references(() => users.id, { onDelete: 'cascade' }),
  status: subscriptionStatusEnum('status').notNull().default('TRIAL'),
  trialStart: timestamp('trial_start', { withTimezone: true }).notNull().defaultNow(),
  expiryDate: timestamp('expiry_date', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

export const subscriptionLogs = pgTable('visittrack_subscription_logs', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  action: text('action').notNull(),
  oldExpiry: timestamp('old_expiry', { withTimezone: true }),
  newExpiry: timestamp('new_expiry', { withTimezone: true }),
  adminEmail: text('admin_email').notNull(),
  notes: text('notes'),
  changedAt: timestamp('changed_at', { withTimezone: true }).notNull().defaultNow(),
})
