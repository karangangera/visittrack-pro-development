import { asc, eq } from 'drizzle-orm'
import { redirect } from 'next/navigation'
import AppShell from '@/components/app-shell'
import UpgradeView from '@/components/upgrade-view'
import { db } from '@/lib/db'
import { features, planFeatures, plans } from '@/lib/db/schema'
import { getDashboardData } from '@/lib/queries'
import { getRazorpayCredentials } from '@/lib/razorpay'
import { requirePageAccess } from '@/lib/tenant-auth'

export const dynamic = 'force-dynamic'
export const revalidate = 0

export default async function UpgradePage() {
  await requirePageAccess('upgrade')

  const [dashboard, allPlans, allFeatures, allPlanFeatures] = await Promise.all([
    getDashboardData(),
    db.select().from(plans).where(eq(plans.isActive, true)).orderBy(asc(plans.sortOrder)),
    db.select().from(features).orderBy(asc(features.sortOrder)),
    db.select().from(planFeatures),
  ])
  if (!dashboard) redirect('/sign-in?error=inactive')

  const pfMap = new Map(allPlanFeatures.map((pf) => [`${pf.planId}:${pf.featureId}`, pf]))
  const planCards = allPlans.map((p) => ({
    id: p.id,
    code: p.code,
    name: p.name,
    description: p.description,
    monthlyPriceInr: p.monthlyPriceInr,
    monthlyDiscountInr: p.monthlyDiscountInr ?? 0,
    yearlyPriceInr: p.yearlyPriceInr,
    yearlyDiscountPct: p.yearlyDiscountPct,
    trialDays: p.trialDays,
    isHighlighted: p.isHighlighted,
    features: allFeatures.map((f) => {
      const cell = pfMap.get(`${p.id}:${f.id}`)
      return {
        key: f.key,
        name: f.name,
        displayValue: cell?.displayValue ?? 'No',
        enabled: Boolean(cell?.enabled),
      }
    }),
  }))

  const rzp = getRazorpayCredentials()

  return (
    <AppShell
      user={{
        id: dashboard.user.id,
        name: dashboard.user.name,
        email: dashboard.user.email,
        role: dashboard.user.role,
        isParent: dashboard.user.isParent,
        isTeamMember: dashboard.user.isTeamMember,
        allowedPages: dashboard.user.allowedPages,
        streakDays: dashboard.user.streakDays,
        subscriptionStatus: dashboard.subscription.status,
        daysRemaining: dashboard.subscription.daysRemaining,
        planCode: dashboard.subscription.planCode,
        planName: dashboard.subscription.planName,
        unreadNotifications: dashboard.unreadNotifications,
      }}
      title="Upgrade Plan"
      subtitle="Compare live plan features, apply discount coupons, and upgrade via WhatsApp or Razorpay."
    >
      <UpgradeView
        plans={planCards}
        currentPlanCode={dashboard.subscription.planCode || 'TRIAL'}
        subscriptionStatus={dashboard.subscription.status}
        daysRemaining={dashboard.subscription.daysRemaining}
        razorpayConfigured={rzp.isConfigured && process.env.RAZORPAY_CHECKOUT_ENABLED === 'true'}
        customer={{ name: dashboard.user.name, email: dashboard.user.email }}
        whatsappNumber={process.env.WHATSAPP_PAYMENT_NUMBER || '919409270016'}
      />
    </AppShell>
  )
}
