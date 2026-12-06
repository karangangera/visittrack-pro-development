import { sql } from 'drizzle-orm'
import { boolean, date, integer, pgEnum, pgTable, text, timestamp, uniqueIndex, uuid, index } from 'drizzle-orm/pg-core'

export const roleEnum = pgEnum('visittrack_role', ['FIELD_REP', 'SUB_ADMIN', 'SUPER_ADMIN'])
export const priorityEnum = pgEnum('visittrack_priority', ['HIGH', 'MEDIUM', 'LOW'])
export const visitStatusEnum = pgEnum('visittrack_visit_status', ['IN_PROGRESS', 'COMPLETED'])
export const subscriptionStatusEnum = pgEnum('visittrack_subscription_status', ['TRIAL', 'ACTIVE', 'EXPIRED', 'SUSPENDED'])

export const users = pgTable('visittrack_users', {
  id: uuid('id').defaultRandom().primaryKey(),
  email: text('email').notNull().unique(),
  name: text('name').notNull(),
  phone: text('phone'),
  alternatePhone: text('alternate_phone'),
  avatarDataUrl: text('avatar_data_url'),
  dateOfBirth: date('date_of_birth'),
  gender: text('gender'),
  addressLine1: text('address_line_1'),
  addressLine2: text('address_line_2'),
  country: text('country'),
  state: text('state'),
  city: text('city'),
  pincode: text('pincode'),
  companyName: text('company_name'),
  designation: text('designation'),
  bio: text('bio'),
  passwordHash: text('password_hash').notNull(),
  emailVerifiedAt: timestamp('email_verified_at', { withTimezone: true }),
  googleSub: text('google_sub').unique(),
  mustChangePassword: boolean('must_change_password').notNull().default(false),
  role: roleEnum('role').notNull().default('FIELD_REP'),
  permissionsJson: text('permissions_json'),
  teamOwnerId: uuid('team_owner_id'),
  teamRole: text('team_role').notNull().default('FIELD_REP'),
  teamPermissionsJson: text('team_permissions_json'),
  teamPermissionVersion: integer('team_permission_version').notNull().default(1),
  preferredLanguage: text('preferred_language').notNull().default('en'),
  preferredTheme: text('preferred_theme').notNull().default('light'),
  notifyEmailReminders: boolean('notify_email_reminders').notNull().default(true),
  notifyInApp: boolean('notify_in_app').notNull().default(true),
  notifyBillingAlerts: boolean('notify_billing_alerts').notNull().default(true),
  brandLogoDataUrl: text('brand_logo_data_url'),
  internalNote: text('internal_note'),
  streakDays: integer('streak_days').notNull().default(0),
  dailyTarget: integer('daily_target').notNull().default(4),
  trialDaysLeft: integer('trial_days_left').notNull().default(60),
  isActive: boolean('is_active').notNull().default(true),
  lastLoginAt: timestamp('last_login_at', { withTimezone: true }),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
  deletedReason: text('deleted_reason'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

export const companies = pgTable('visittrack_companies', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  tenantId: uuid('tenant_id').references(() => users.id, { onDelete: 'cascade' }),
  createdByUserId: uuid('created_by_user_id'),
  updatedByUserId: uuid('updated_by_user_id'),
  name: text('name').notNull(),
  contactPerson: text('contact_person'),
  phone: text('phone'),
  address: text('address').notNull().default(''),
  city: text('city').notNull().default(''),
  priority: priorityEnum('priority').notNull().default('MEDIUM'),
  isArchived: boolean('is_archived').notNull().default(false),
  deletedAt: timestamp('deleted_at', { withTimezone: true }),
  deletedByUserId: uuid('deleted_by_user_id'),
  notes: text('notes'),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index('visittrack_companies_owner_created').on(table.userId, table.createdAt),
  index('visittrack_companies_owner_archive_priority').on(table.userId, table.isArchived, table.priority),
  index('visittrack_companies_owner_deleted').on(table.userId, table.deletedAt),
  index('visittrack_companies_tenant_deleted').on(table.tenantId, table.deletedAt, table.createdAt),
  index('visittrack_companies_tenant_archive_priority').on(table.tenantId, table.deletedAt, table.isArchived, table.priority),
])

export const punchRecords = pgTable('visittrack_punch_records', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  tenantId: uuid('tenant_id').references(() => users.id, { onDelete: 'cascade' }),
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
  approvalStatus: text('approval_status').notNull().default('PENDING'), // PENDING | APPROVED | REJECTED
  approvedByUserId: uuid('approved_by_user_id'),
  approvedAt: timestamp('approved_at', { withTimezone: true }),
  workNote: text('work_note'),
  detailedNotes: text('detailed_notes'),
  attachmentDataUrl: text('attachment_data_url'),
  attachmentName: text('attachment_name'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index('visittrack_punch_owner_date').on(table.userId, table.dateIst),
  index('visittrack_punch_tenant_date').on(table.tenantId, table.dateIst),
  index('visittrack_punch_owner_punch_in').on(table.userId, table.punchIn),
  index('visittrack_punch_owner_company_punch_in').on(table.userId, table.companyId, table.punchIn),
  index('visittrack_punch_status_date').on(table.status, table.dateIst),
  uniqueIndex('visittrack_one_active_visit_per_user').on(table.userId).where(sql`status = 'IN_PROGRESS' AND punch_out IS NULL`),
])

export const plans = pgTable('visittrack_plans', {
  id: uuid('id').defaultRandom().primaryKey(),
  code: text('code').notNull().unique(),
  name: text('name').notNull(),
  description: text('description'),
  monthlyPriceInr: integer('monthly_price_inr').notNull().default(0),
  monthlyDiscountInr: integer('monthly_discount_inr').notNull().default(0),
  yearlyPriceInr: integer('yearly_price_inr').notNull().default(0),
  yearlyDiscountPct: integer('yearly_discount_pct').notNull().default(17),
  trialDays: integer('trial_days').notNull().default(60),
  isSystem: boolean('is_system').notNull().default(false),
  isActive: boolean('is_active').notNull().default(true),
  isHighlighted: boolean('is_highlighted').notNull().default(false),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

export const features = pgTable('visittrack_features', {
  id: uuid('id').defaultRandom().primaryKey(),
  key: text('key').notNull().unique(),
  name: text('name').notNull(),
  description: text('description'),
  valueType: text('value_type').notNull().default('BOOLEAN'), // BOOLEAN | LIMIT | TIER
  category: text('category').notNull().default('Core'),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

export const planFeatures = pgTable('visittrack_plan_features', {
  id: uuid('id').defaultRandom().primaryKey(),
  planId: uuid('plan_id').notNull().references(() => plans.id, { onDelete: 'cascade' }),
  featureId: uuid('feature_id').notNull().references(() => features.id, { onDelete: 'cascade' }),
  enabled: boolean('enabled').notNull().default(false),
  limitValue: integer('limit_value'), // null means unlimited when enabled=true on LIMIT
  tierValue: text('tier_value'),
  displayValue: text('display_value').notNull().default('No'),
}, (table) => [
  uniqueIndex('visittrack_plan_feature_unique').on(table.planId, table.featureId),
])

export const subscriptions = pgTable('visittrack_subscriptions', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').notNull().unique().references(() => users.id, { onDelete: 'cascade' }),
  planId: uuid('plan_id').references(() => plans.id, { onDelete: 'set null' }),
  status: subscriptionStatusEnum('status').notNull().default('TRIAL'),
  billingCycle: text('billing_cycle').notNull().default('TRIAL'),
  autoRenew: boolean('auto_renew').notNull().default(true),
  cancelledAt: timestamp('cancelled_at', { withTimezone: true }),
  trialStart: timestamp('trial_start', { withTimezone: true }).notNull().defaultNow(),
  expiryDate: timestamp('expiry_date', { withTimezone: true }).notNull(),
  reminder3dSentAt: timestamp('reminder_3d_sent_at', { withTimezone: true }),
  reminder1dSentAt: timestamp('reminder_1d_sent_at', { withTimezone: true }),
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

export const coupons = pgTable('visittrack_coupons', {
  id: uuid('id').defaultRandom().primaryKey(),
  code: text('code').notNull().unique(),
  description: text('description'),
  discountType: text('discount_type').notNull().default('PERCENT'), // PERCENT | FLAT
  discountValue: integer('discount_value').notNull(),
  validFrom: timestamp('valid_from', { withTimezone: true }),
  validUntil: timestamp('valid_until', { withTimezone: true }),
  usageLimit: integer('usage_limit'),
  usedCount: integer('used_count').notNull().default(0),
  applicablePlanCodes: text('applicable_plan_codes').notNull().default('["PLUS","PRO"]'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

export const payments = pgTable('visittrack_payments', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
  deletedAccountRef: text('deleted_account_ref'),
  retainedPayerLabel: text('retained_payer_label'),
  planId: uuid('plan_id').references(() => plans.id, { onDelete: 'set null' }),
  couponId: uuid('coupon_id').references(() => coupons.id, { onDelete: 'set null' }),
  billingCycle: text('billing_cycle').notNull().default('MONTHLY'),
  amountInr: integer('amount_inr').notNull(),
  discountInr: integer('discount_inr').notNull().default(0),
  finalAmountInr: integer('final_amount_inr').notNull(),
  currency: text('currency').notNull().default('INR'),
  provider: text('provider').notNull().default('RAZORPAY'),
  razorpayOrderId: text('razorpay_order_id'),
  razorpayPaymentId: text('razorpay_payment_id'),
  razorpaySignature: text('razorpay_signature'),
  status: text('status').notNull().default('CREATED'), // CREATED | PAID | FAILED | CANCELLED | REFUNDED
  invoiceNumber: text('invoice_number').unique(),
  failureReason: text('failure_reason'),
  paidAt: timestamp('paid_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index('visittrack_payments_user').on(table.userId, table.createdAt),
  index('visittrack_payments_status').on(table.status, table.createdAt),
])

export const conversionLogs = pgTable('visittrack_conversion_logs', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  fileType: text('file_type').notNull(),
  fileSizeBytes: integer('file_size_bytes').notNull(),
  status: text('status').notNull(), // SUCCESS | FAILED
  sheetCount: integer('sheet_count').notNull().default(0),
  errorReason: text('error_reason'),
  durationMs: integer('duration_ms').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index('visittrack_conversion_user_created').on(table.userId, table.createdAt),
])

export const followUps = pgTable('visittrack_follow_ups', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  tenantId: uuid('tenant_id').references(() => users.id, { onDelete: 'cascade' }),
  companyId: uuid('company_id').notNull().references(() => companies.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  notes: text('notes'),
  dueAt: timestamp('due_at', { withTimezone: true }).notNull(),
  status: text('status').notNull().default('PENDING'), // PENDING | COMPLETED | CANCELLED
  reminderSentAt: timestamp('reminder_sent_at', { withTimezone: true }),
  completedAt: timestamp('completed_at', { withTimezone: true }),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index('visittrack_followups_user_due').on(table.userId, table.status, table.dueAt),
  index('visittrack_followups_tenant_due').on(table.tenantId, table.status, table.dueAt),
])

export const notifications = pgTable('visittrack_notifications', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  body: text('body').notNull(),
  category: text('category').notNull().default('SYSTEM'), // ANNOUNCEMENT | REMINDER | BILLING | SYSTEM | SUPPORT
  linkUrl: text('link_url'),
  isRead: boolean('is_read').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index('visittrack_notifications_user_read').on(table.userId, table.isRead, table.createdAt),
])

export const announcements = pgTable('visittrack_announcements', {
  id: uuid('id').defaultRandom().primaryKey(),
  title: text('title').notNull(),
  body: text('body').notNull(),
  targetPlanCode: text('target_plan_code'),
  sendEmail: boolean('send_email').notNull().default(false),
  createdByEmail: text('created_by_email').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

export const emailTemplates = pgTable('visittrack_email_templates', {
  id: uuid('id').defaultRandom().primaryKey(),
  key: text('key').notNull().unique(),
  name: text('name').notNull(),
  subject: text('subject').notNull(),
  bodyText: text('body_text').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

export const supportTickets = pgTable('visittrack_support_tickets', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  subject: text('subject').notNull(),
  category: text('category').notNull().default('GENERAL'),
  priority: text('priority').notNull().default('NORMAL'),
  status: text('status').notNull().default('OPEN'), // OPEN | IN_PROGRESS | RESOLVED | CLOSED
  message: text('message').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index('visittrack_tickets_user').on(table.userId, table.createdAt),
])

export const supportReplies = pgTable('visittrack_support_replies', {
  id: uuid('id').defaultRandom().primaryKey(),
  ticketId: uuid('ticket_id').notNull().references(() => supportTickets.id, { onDelete: 'cascade' }),
  authorId: uuid('author_id').references(() => users.id, { onDelete: 'set null' }),
  authorRole: text('author_role').notNull(),
  authorName: text('author_name').notNull(),
  message: text('message').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

export const teamInvites = pgTable('visittrack_team_invites', {
  id: uuid('id').defaultRandom().primaryKey(),
  ownerId: uuid('owner_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  email: text('email').notNull(),
  name: text('name').notNull(),
  tokenHash: text('token_hash').notNull(),
  status: text('status').notNull().default('PENDING'), // PENDING | ACCEPTED | REVOKED
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  acceptedAt: timestamp('accepted_at', { withTimezone: true }),
}, (table) => [
  index('visittrack_team_invites_owner').on(table.ownerId, table.status),
])

export const auditLogs = pgTable('visittrack_audit_logs', {
  id: uuid('id').defaultRandom().primaryKey(),
  actorId: uuid('actor_id').references(() => users.id, { onDelete: 'set null' }),
  actorEmail: text('actor_email').notNull(),
  actorRole: text('actor_role').notNull(),
  action: text('action').notNull(),
  targetType: text('target_type'),
  targetId: text('target_id'),
  detailsJson: text('details_json'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index('visittrack_audit_created').on(table.createdAt),
])

export const errorLogs = pgTable('visittrack_error_logs', {
  id: uuid('id').defaultRandom().primaryKey(),
  source: text('source').notNull(),
  severity: text('severity').notNull().default('ERROR'),
  message: text('message').notNull(),
  contextJson: text('context_json'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index('visittrack_error_created').on(table.createdAt),
])

export const platformSettings = pgTable('visittrack_platform_settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})

export const loginHistory = pgTable('visittrack_login_history', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  ipAddress: text('ip_address'),
  userAgent: text('user_agent'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index('visittrack_login_history_user').on(table.userId, table.createdAt),
])

export const passwordResets = pgTable('visittrack_password_resets', {
  id: uuid('id').defaultRandom().primaryKey(),
  userId: uuid('user_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  tokenHash: text('token_hash').notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  usedAt: timestamp('used_at', { withTimezone: true }),
  requestIp: text('request_ip'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index('visittrack_password_resets_token').on(table.tokenHash),
  index('visittrack_password_resets_user').on(table.userId, table.createdAt),
])

export const rateLimits = pgTable('visittrack_rate_limits', {
  key: text('key').primaryKey(),
  count: integer('count').notNull().default(0),
  resetAt: timestamp('reset_at', { withTimezone: true }).notNull(),
})

export const pendingRegistrations = pgTable('visittrack_pending_registrations', {
  id: uuid('id').defaultRandom().primaryKey(),
  email: text('email').notNull().unique(),
  name: text('name').notNull(),
  phone: text('phone').notNull().default(''),
  passwordHash: text('password_hash').notNull(),
  flowTokenHash: text('flow_token_hash').notNull(),
  lastCodeSentAt: timestamp('last_code_sent_at', { withTimezone: true }).notNull().defaultNow(),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index('visittrack_pending_flow_token').on(table.flowTokenHash),
])

export const emailVerificationCodes = pgTable('visittrack_email_verification_codes', {
  id: uuid('id').defaultRandom().primaryKey(),
  pendingRegistrationId: uuid('pending_registration_id').notNull().references(() => pendingRegistrations.id, { onDelete: 'cascade' }),
  codeHash: text('code_hash').notNull(),
  status: text('status').notNull().default('ACTIVE'), // ACTIVE | CONSUMED | SUPERSEDED | EXPIRED | LOCKED
  attempts: integer('attempts').notNull().default(0),
  expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index('visittrack_verification_codes_pending').on(table.pendingRegistrationId, table.createdAt),
])

export const emailLogs = pgTable('visittrack_email_logs', {
  id: uuid('id').defaultRandom().primaryKey(),
  toEmail: text('to_email').notNull(),
  subject: text('subject').notNull(),
  templateKey: text('template_key'),
  status: text('status').notNull(),
  errorMessage: text('error_message'),
  metadataJson: text('metadata_json'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index('visittrack_email_logs_created').on(table.createdAt),
])

export const workspaceAuditLogs = pgTable('visittrack_workspace_audit_logs', {
  id: uuid('id').defaultRandom().primaryKey(),
  tenantId: uuid('tenant_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  actorId: uuid('actor_id').references(() => users.id, { onDelete: 'set null' }),
  actorName: text('actor_name').notNull(),
  actorEmail: text('actor_email').notNull(),
  action: text('action').notNull(),
  entityType: text('entity_type').notNull(),
  entityId: text('entity_id'),
  detailsJson: text('details_json'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index('visittrack_workspace_audit_tenant_created').on(table.tenantId, table.createdAt),
])

export const tallyLedgerMappings = pgTable('visittrack_tally_ledger_mappings', {
  id: uuid('id').defaultRandom().primaryKey(),
  tenantId: uuid('tenant_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  mappingKind: text('mapping_kind').notNull(), // PARTY | TAX | SALES | PURCHASE | EXPENSE | BANK | STOCK_ITEM | UNIT | VOUCHER_RULE
  sourceKey: text('source_key').notNull(), // normalized party/narration/tax/item token
  sourceDisplay: text('source_display').notNull(),
  targetLedgerName: text('target_ledger_name').notNull(),
  tallyGroupName: text('tally_group_name'),
  voucherTypeHint: text('voucher_type_hint'),
  gstin: text('gstin'),
  hsnSac: text('hsn_sac'),
  confirmCount: integer('confirm_count').notNull().default(1),
  lastUsedAt: timestamp('last_used_at', { withTimezone: true }).notNull().defaultNow(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex('visittrack_tally_mapping_tenant_kind_key').on(table.tenantId, table.mappingKind, table.sourceKey),
  index('visittrack_tally_mapping_tenant_used').on(table.tenantId, table.lastUsedAt),
])

export const tallyCorrectionLogs = pgTable('visittrack_tally_correction_logs', {
  id: uuid('id').defaultRandom().primaryKey(),
  tenantId: uuid('tenant_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  userId: uuid('user_id').references(() => users.id, { onDelete: 'set null' }),
  documentCategory: text('document_category').notNull(),
  correctedCategory: text('corrected_category'),
  layoutSignature: text('layout_signature').notNull(),
  fieldCorrectionsJson: text('field_corrections_json').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  index('visittrack_tally_corrections_tenant').on(table.tenantId, table.createdAt),
])

export const tallyVoucherFingerprints = pgTable('visittrack_tally_voucher_fingerprints', {
  id: uuid('id').defaultRandom().primaryKey(),
  tenantId: uuid('tenant_id').notNull().references(() => users.id, { onDelete: 'cascade' }),
  fingerprintHash: text('fingerprint_hash').notNull(),
  voucherType: text('voucher_type').notNull(),
  partyName: text('party_name').notNull(),
  voucherNumber: text('voucher_number').notNull(),
  voucherDate: text('voucher_date').notNull(),
  grandTotal: text('grand_total').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
}, (table) => [
  uniqueIndex('visittrack_tally_fp_tenant_hash').on(table.tenantId, table.fingerprintHash),
  index('visittrack_tally_fp_tenant_created').on(table.tenantId, table.createdAt),
])

export const trialEligibility = pgTable('visittrack_trial_eligibility', {
  id: uuid('id').defaultRandom().primaryKey(),
  emailHash: text('email_hash').notNull().unique(),
  googleSubHash: text('google_sub_hash').unique(),
  trialConsumedAt: timestamp('trial_consumed_at', { withTimezone: true }),
  deletionCount: integer('deletion_count').notNull().default(0),
  lastDeletedAt: timestamp('last_deleted_at', { withTimezone: true }),
  lastDeletedScope: text('last_deleted_scope'), // 'PARENT' | 'TEAM_MEMBER'
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
})
