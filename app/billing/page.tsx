import { desc, eq } from 'drizzle-orm'
import { redirect } from 'next/navigation'
import { auth } from '@/auth'
import AppShell from '@/components/app-shell'
import BillingView from '@/components/billing-view'
import { db } from '@/lib/db'
import { payments, plans, subscriptions } from '@/lib/db/schema'
import { getDashboardData } from '@/lib/queries'

export const dynamic = 'force-dynamic'
export const revalidate = 0

export default async function BillingPage() {
  const session = await auth()
  if (!session?.user?.id) redirect('/sign-in')

  const [dashboard, [sub], paymentRows] = await Promise.all([
    getDashboardData(),
    db.select().from(subscriptions).where(eq(subscriptions.userId, session.user.id)).limit(1),
    db
      .select({
        id: payments.id,
        planName: plans.name,
        billingCycle: payments.billingCycle,
        amountInr: payments.amountInr,
        discountInr: payments.discountInr,
        finalAmountInr: payments.finalAmountInr,
        status: payments.status,
        invoiceNumber: payments.invoiceNumber,
        failureReason: payments.failureReason,
        createdAt: payments.createdAt,
      })
      .from(payments)
      .leftJoin(plans, eq(plans.id, payments.planId))
      .where(eq(payments.userId, session.user.id))
      .orderBy(desc(payments.createdAt)),
  ])
  if (!dashboard) redirect('/sign-in?error=inactive')

  return (
    <AppShell
      user={{
        id: dashboard.user.id,
        name: dashboard.user.name,
        email: dashboard.user.email,
        role: dashboard.user.role,
        streakDays: dashboard.user.streakDays,
        subscriptionStatus: dashboard.subscription.status,
        daysRemaining: dashboard.subscription.daysRemaining,
        planCode: dashboard.subscription.planCode,
        planName: dashboard.subscription.planName,
        unreadNotifications: dashboard.unreadNotifications,
      }}
      title="Billing & Invoices"
      subtitle="View your active plan, renewal dates, payment history, and download PDF invoices."
    >
      <BillingView
        planName={dashboard.subscription.planName || 'Trial'}
        planCode={dashboard.subscription.planCode || 'TRIAL'}
        status={dashboard.subscription.status}
        billingCycle={sub?.billingCycle || 'TRIAL'}
        expiryDate={dashboard.subscription.expiryDate}
        daysRemaining={dashboard.subscription.daysRemaining}
        autoRenew={sub?.autoRenew ?? true}
        payments={paymentRows.map((p) => ({
          ...p,
          planName: p.planName || 'Plan',
          createdAt: p.createdAt.toISOString(),
        }))}
      />
    </AppShell>
  )
}
