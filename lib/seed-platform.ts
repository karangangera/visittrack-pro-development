import { hash } from 'bcryptjs'
import { eq, isNull } from 'drizzle-orm'
import { db } from '@/lib/db'
import {
  emailTemplates,
  features,
  planFeatures,
  plans,
  platformSettings,
  subscriptions,
  users,
} from '@/lib/db/schema'

const SEED_PLANS = [
  {
    code: 'TRIAL',
    name: 'Trial',
    description: 'Editable placeholder trial plan — 60 days free evaluation.',
    monthlyPriceInr: 0,
    yearlyPriceInr: 0,
    yearlyDiscountPct: 0,
    trialDays: 60,
    isSystem: true,
    isActive: true,
    isHighlighted: false,
    sortOrder: 1,
  },
  {
    code: 'PLUS',
    name: 'Plus',
    description: 'Editable placeholder price (Rs 299/month) for growing field reps and small teams.',
    monthlyPriceInr: 299,
    yearlyPriceInr: 2990,
    yearlyDiscountPct: 17,
    trialDays: 0,
    isSystem: true,
    isActive: true,
    isHighlighted: false,
    sortOrder: 2,
  },
  {
    code: 'PRO',
    name: 'Pro',
    description: 'Editable placeholder price (Rs 599/month) with full analytics, backup, and branding.',
    monthlyPriceInr: 599,
    yearlyPriceInr: 5990,
    yearlyDiscountPct: 17,
    trialDays: 0,
    isSystem: true,
    isActive: true,
    isHighlighted: true,
    sortOrder: 3,
  },
] as const

const SEED_FEATURES = [
  { key: 'companies_limit', name: 'Companies', valueType: 'LIMIT', category: 'Core', sortOrder: 1, description: 'Maximum active & archived companies' },
  { key: 'visits_per_month', name: 'Visits / month', valueType: 'LIMIT', category: 'Core', sortOrder: 2, description: 'Monthly punch-in visits quota' },
  { key: 'team_members_limit', name: 'Team members (manager sees team punch-ins)', valueType: 'LIMIT', category: 'Team', sortOrder: 3, description: 'Team seats allowed under manager' },
  { key: 'report_history_days', name: 'Report history', valueType: 'LIMIT', category: 'Reports', sortOrder: 4, description: 'Days of visit history visible in reports' },
  { key: 'excel_export', name: 'Excel export', valueType: 'TIER', category: 'Reports', sortOrder: 5, description: 'Excel (.xlsx) export access' },
  { key: 'doc_to_excel_per_month', name: 'Document to Excel conversions / month', valueType: 'LIMIT', category: 'Tools', sortOrder: 6, description: 'Monthly Convert-to-Excel quota (Plus & Pro)' },
  { key: 'visit_attachments', name: 'Visit notes and photo attachments', valueType: 'BOOLEAN', category: 'Visits', sortOrder: 7, description: 'Detailed visit notes and photo upload' },
  { key: 'follow_up_reminders', name: 'Follow-up reminders (email / in-app)', valueType: 'BOOLEAN', category: 'Workflow', sortOrder: 8, description: 'Scheduled follow-up tasks and reminders' },
  { key: 'advanced_reports', name: 'Advanced reports (performance, attendance, break analysis)', valueType: 'TIER', category: 'Reports', sortOrder: 9, description: 'Performance & break analytics tier' },
  { key: 'data_backup_export', name: 'Data backup / full export', valueType: 'BOOLEAN', category: 'Data', sortOrder: 10, description: 'Full account backup Excel export' },
  { key: 'custom_branding_exports', name: 'Custom branding on exports (logo, company name)', valueType: 'BOOLEAN', category: 'Branding', sortOrder: 11, description: 'Company branding on Excel exports & invoices' },
  { key: 'priority_support', name: 'Priority support', valueType: 'BOOLEAN', category: 'Support', sortOrder: 12, description: 'Priority handling in support inbox' },
] as const

type MatrixCell = { enabled: boolean; limitValue: number | null; tierValue: string | null; displayValue: string }

const SEED_MATRIX: Record<string, Record<string, MatrixCell>> = {
  TRIAL: {
    companies_limit: { enabled: true, limitValue: 10, tierValue: null, displayValue: '10' },
    visits_per_month: { enabled: true, limitValue: 50, tierValue: null, displayValue: '50' },
    team_members_limit: { enabled: false, limitValue: 0, tierValue: null, displayValue: '0' },
    report_history_days: { enabled: true, limitValue: 7, tierValue: null, displayValue: '7 days' },
    excel_export: { enabled: true, limitValue: null, tierValue: 'LIMITED', displayValue: 'Limited' },
    doc_to_excel_per_month: { enabled: false, limitValue: 0, tierValue: null, displayValue: 'Locked (Plus/Pro)' },
    visit_attachments: { enabled: false, limitValue: null, tierValue: 'NO', displayValue: 'No' },
    follow_up_reminders: { enabled: false, limitValue: null, tierValue: 'NO', displayValue: 'No' },
    advanced_reports: { enabled: false, limitValue: null, tierValue: 'NO', displayValue: 'No' },
    data_backup_export: { enabled: false, limitValue: null, tierValue: 'NO', displayValue: 'No' },
    custom_branding_exports: { enabled: false, limitValue: null, tierValue: 'NO', displayValue: 'No' },
    priority_support: { enabled: false, limitValue: null, tierValue: 'NO', displayValue: 'No' },
  },
  PLUS: {
    companies_limit: { enabled: true, limitValue: 100, tierValue: null, displayValue: '100' },
    visits_per_month: { enabled: true, limitValue: 1000, tierValue: null, displayValue: '1,000' },
    team_members_limit: { enabled: true, limitValue: 3, tierValue: null, displayValue: '3' },
    report_history_days: { enabled: true, limitValue: 90, tierValue: null, displayValue: '90 days' },
    excel_export: { enabled: true, limitValue: null, tierValue: 'YES', displayValue: 'Yes' },
    doc_to_excel_per_month: { enabled: true, limitValue: 25, tierValue: null, displayValue: '25' },
    visit_attachments: { enabled: true, limitValue: null, tierValue: 'YES', displayValue: 'Yes' },
    follow_up_reminders: { enabled: true, limitValue: null, tierValue: 'YES', displayValue: 'Yes' },
    advanced_reports: { enabled: true, limitValue: null, tierValue: 'BASIC', displayValue: 'Basic' },
    data_backup_export: { enabled: false, limitValue: null, tierValue: 'NO', displayValue: 'No' },
    custom_branding_exports: { enabled: false, limitValue: null, tierValue: 'NO', displayValue: 'No' },
    priority_support: { enabled: false, limitValue: null, tierValue: 'NO', displayValue: 'No' },
  },
  PRO: {
    companies_limit: { enabled: true, limitValue: null, tierValue: null, displayValue: 'Unlimited' },
    visits_per_month: { enabled: true, limitValue: null, tierValue: null, displayValue: 'Unlimited' },
    team_members_limit: { enabled: true, limitValue: 15, tierValue: null, displayValue: '15' },
    report_history_days: { enabled: true, limitValue: null, tierValue: null, displayValue: 'Unlimited' },
    excel_export: { enabled: true, limitValue: null, tierValue: 'YES', displayValue: 'Yes' },
    doc_to_excel_per_month: { enabled: true, limitValue: 300, tierValue: null, displayValue: '300' },
    visit_attachments: { enabled: true, limitValue: null, tierValue: 'YES', displayValue: 'Yes' },
    follow_up_reminders: { enabled: true, limitValue: null, tierValue: 'YES', displayValue: 'Yes' },
    advanced_reports: { enabled: true, limitValue: null, tierValue: 'FULL', displayValue: 'Full' },
    data_backup_export: { enabled: true, limitValue: null, tierValue: 'YES', displayValue: 'Yes' },
    custom_branding_exports: { enabled: true, limitValue: null, tierValue: 'YES', displayValue: 'Yes' },
    priority_support: { enabled: true, limitValue: null, tierValue: 'YES', displayValue: 'Yes' },
  },
}

const SEED_TEMPLATES = [
  { key: 'welcome', name: 'Welcome Email', subject: 'Welcome to TrackzySoft', bodyText: 'Hi {{name}},\n\nWelcome to TrackzySoft! Your free trial is ready.' },
  { key: 'password_reset', name: 'Password Reset', subject: 'Reset your TrackzySoft password', bodyText: 'Hi {{name}},\n\nUse this link to reset your password: {{resetUrl}}' },
  { key: 'password_changed', name: 'Password Changed', subject: 'Your TrackzySoft password was changed', bodyText: 'Hi {{name}},\n\nYour password was changed successfully.' },
  { key: 'trial_ending', name: 'Trial / Plan Ending Soon', subject: 'Your TrackzySoft plan expires in {{days}} day(s)', bodyText: 'Hi {{name}},\n\nYour plan expires in {{days}} day(s). Upgrade to keep uninterrupted access.' },
  { key: 'payment_success', name: 'Payment Success', subject: 'Payment confirmed — {{planName}}', bodyText: 'Hi {{name}},\n\nThank you! Payment of Rs {{amount}} for {{planName}} is confirmed. Invoice: {{invoiceNumber}}.' },
  { key: 'payment_failure', name: 'Payment Failure', subject: 'Payment failed — TrackzySoft', bodyText: 'Hi {{name}},\n\nYour payment attempt could not be completed. Please retry from Billing.' },
  { key: 'invoice', name: 'Invoice Ready', subject: 'Invoice {{invoiceNumber}} from TrackzySoft', bodyText: 'Hi {{name}},\n\nYour invoice {{invoiceNumber}} for Rs {{amount}} is ready to download.' },
]

const SEED_SETTINGS: Record<string, string> = {
  default_trial_days: '60',
  max_upload_mb: '10',
  maintenance_mode: 'false',
  app_name: 'TrackzySoft',
  support_email: 'support@trackzysoft.local',
}

let bootPromise: Promise<void> | null = null

export async function ensurePlatformBootstrapped(): Promise<void> {
  if (!bootPromise) {
    bootPromise = runBootstrap().catch((err) => {
      bootPromise = null
      throw err
    })
  }
  return bootPromise
}

async function runBootstrap(): Promise<void> {
  const existingPlans = await db.select().from(plans)
  const planByCode = new Map(existingPlans.map((p) => [p.code, p]))

  for (const p of SEED_PLANS) {
    if (!planByCode.has(p.code)) {
      const [inserted] = await db.insert(plans).values(p).returning()
      planByCode.set(p.code, inserted)
    }
  }

  const existingFeatures = await db.select().from(features)
  const featureByKey = new Map(existingFeatures.map((f) => [f.key, f]))

  for (const f of SEED_FEATURES) {
    if (!featureByKey.has(f.key)) {
      const [inserted] = await db.insert(features).values(f).returning()
      featureByKey.set(f.key, inserted)
    }
  }

  const existingPf = await db.select().from(planFeatures)
  const pfSet = new Set(existingPf.map((row) => `${row.planId}:${row.featureId}`))

  for (const [planCode, featMap] of Object.entries(SEED_MATRIX)) {
    const plan = planByCode.get(planCode)
    if (!plan) continue
    for (const [featKey, cell] of Object.entries(featMap)) {
      const feat = featureByKey.get(featKey)
      if (!feat) continue
      const key = `${plan.id}:${feat.id}`
      if (!pfSet.has(key)) {
        await db.insert(planFeatures).values({
          planId: plan.id,
          featureId: feat.id,
          enabled: cell.enabled,
          limitValue: cell.limitValue,
          tierValue: cell.tierValue,
          displayValue: cell.displayValue,
        })
      }
    }
  }

  // Backfill subscriptions without planId to TRIAL or PLUS
  const trialPlan = planByCode.get('TRIAL')
  if (trialPlan) {
    await db
      .update(subscriptions)
      .set({ planId: trialPlan.id })
      .where(isNull(subscriptions.planId))
  }

  // Seed email templates
  const existingTemplates = await db.select({ key: emailTemplates.key, subject: emailTemplates.subject }).from(emailTemplates)
  const tplMap = new Map(existingTemplates.map((t) => [t.key, t.subject]))
  for (const tpl of SEED_TEMPLATES) {
    if (!tplMap.has(tpl.key)) {
      await db.insert(emailTemplates).values(tpl)
    } else if (tplMap.get(tpl.key)?.includes('VisitTrack PRO')) {
      await db.update(emailTemplates).set({ subject: tpl.subject, bodyText: tpl.bodyText }).where(eq(emailTemplates.key, tpl.key))
    }
  }

  // Seed platform settings
  const existingSettings = await db.select({ key: platformSettings.key, value: platformSettings.value }).from(platformSettings)
  const settingMap = new Map(existingSettings.map((s) => [s.key, s.value]))
  for (const [key, value] of Object.entries(SEED_SETTINGS)) {
    if (!settingMap.has(key)) {
      await db.insert(platformSettings).values({ key, value })
    } else if (
      (key === 'app_name' && settingMap.get(key) === 'VisitTrack PRO') ||
      (key === 'support_email' && settingMap.get(key) === 'support@visittrack.local')
    ) {
      await db.update(platformSettings).set({ value }).where(eq(platformSettings.key, key))
    }
  }

  // Seed Super Admin G1: karangangera53@gmail.com / Sadmin@1234 (mustChangePassword = true)
  const [sa] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, 'karangangera53@gmail.com'))
    .limit(1)
  if (!sa) {
    const passwordHash = await hash('Sadmin@1234', 12)
    const [createdSa] = await db
      .insert(users)
      .values({
        email: 'karangangera53@gmail.com',
        name: 'Karan Gangera (Super Admin)',
        passwordHash,
        mustChangePassword: true,
        emailVerifiedAt: new Date(),
        role: 'SUPER_ADMIN',
        isActive: true,
      })
      .returning({ id: users.id })
    const proPlan = planByCode.get('PRO')
    await db.insert(subscriptions).values({
      userId: createdSa.id,
      planId: proPlan?.id ?? trialPlan?.id ?? null,
      status: 'ACTIVE',
      billingCycle: 'YEARLY',
      expiryDate: new Date(Date.now() + 3650 * 86_400_000),
    })
  }
}
