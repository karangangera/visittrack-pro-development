import { and, eq, ne, notInArray, sql } from 'drizzle-orm'
import { db } from '@/lib/db'
import {
  coupons,
  errorLogs,
  notifications,
  payments,
  plans,
  subscriptionLogs,
  subscriptions,
  users,
} from '@/lib/db/schema'
import { sendEmail } from '@/lib/email'

export async function fulfillCapturedPayment(input: {
  orderId: string
  paymentId: string
  signature: string
  amountPaise?: number
  actorSource: 'checkout_verify' | 'razorpay_webhook'
}) {
  const [existing] = await db
    .select()
    .from(payments)
    .where(eq(payments.razorpayOrderId, input.orderId))
    .limit(1)

  if (!existing) {
    return { status: 'NOT_FOUND' as const }
  }

  if (existing.status === 'PAID') {
    return {
      status: 'ALREADY_PAID' as const,
      paymentId: existing.id,
      invoiceNumber: existing.invoiceNumber,
      userId: existing.userId,
    }
  }

  if (typeof input.amountPaise === 'number' && input.amountPaise !== existing.finalAmountInr * 100) {
    await db.insert(errorLogs).values({
      source: input.actorSource.toUpperCase(),
      severity: 'ERROR',
      message: `Amount mismatch on order ${input.orderId}: expected ${existing.finalAmountInr * 100} paise, got ${input.amountPaise}`,
      contextJson: JSON.stringify({ orderId: input.orderId, paymentId: input.paymentId }),
    })
    return { status: 'AMOUNT_MISMATCH' as const }
  }

  const now = new Date()
  const durationDays = existing.billingCycle === 'YEARLY' ? 365 : 30
  const invoiceNumber =
    existing.invoiceNumber ||
    `INV-${now.toISOString().slice(0, 7).replace('-', '')}-${existing.id.slice(0, 6).toUpperCase()}`

  const [[user], [plan]] = await Promise.all([
    db.select().from(users).where(eq(users.id, existing.userId)).limit(1),
    existing.planId ? db.select().from(plans).where(eq(plans.id, existing.planId)).limit(1) : Promise.resolve([]),
  ])

  const txResult = await db.transaction(async (tx) => {
    // Conditional atomic claim prevents duplicate activation under concurrent verify + webhook requests
    const [claimed] = await tx
      .update(payments)
      .set({
        status: 'PAID',
        razorpayPaymentId: input.paymentId,
        razorpaySignature: input.signature,
        invoiceNumber,
        failureReason: null,
        paidAt: now,
      })
      .where(and(eq(payments.id, existing.id), ne(payments.status, 'PAID')))
      .returning()

    if (!claimed) {
      return { claimed: false as const }
    }

    if (claimed.couponId) {
      await tx
        .update(coupons)
        .set({ usedCount: sql`${coupons.usedCount} + 1` })
        .where(eq(coupons.id, claimed.couponId))
    }

    const [existingSub] = await tx
      .select()
      .from(subscriptions)
      .where(eq(subscriptions.userId, claimed.userId))
      .limit(1)

    const baseTime =
      existingSub && existingSub.expiryDate > now && existingSub.status === 'ACTIVE'
        ? existingSub.expiryDate.getTime()
        : now.getTime()
    const newExpiry = new Date(baseTime + durationDays * 86_400_000)

    if (existingSub) {
      await tx
        .update(subscriptions)
        .set({
          planId: claimed.planId,
          status: 'ACTIVE',
          billingCycle: claimed.billingCycle,
          autoRenew: false,
          cancelledAt: null,
          expiryDate: newExpiry,
          reminder3dSentAt: null,
          reminder1dSentAt: null,
          updatedAt: now,
        })
        .where(eq(subscriptions.userId, claimed.userId))
    } else {
      await tx.insert(subscriptions).values({
        userId: claimed.userId,
        planId: claimed.planId,
        status: 'ACTIVE',
        billingCycle: claimed.billingCycle,
        autoRenew: false,
        expiryDate: newExpiry,
      })
    }

    await tx.insert(subscriptionLogs).values({
      userId: claimed.userId,
      action: input.actorSource === 'razorpay_webhook' ? 'PLAN_PURCHASED_WEBHOOK' : 'PLAN_PURCHASED',
      oldExpiry: existingSub?.expiryDate ?? null,
      newExpiry,
      adminEmail: user?.email ?? input.actorSource,
      notes: `${plan?.name ?? 'Paid'} (${claimed.billingCycle}) · ${invoiceNumber} · Rs ${claimed.finalAmountInr}`,
    })

    await tx.insert(notifications).values({
      userId: claimed.userId,
      title: `Payment confirmed — ${plan?.name ?? 'Paid'} Plan`,
      body: `Paid Rs ${claimed.finalAmountInr}. Invoice ${invoiceNumber} is ready on your Billing page.`,
      category: 'BILLING',
      linkUrl: '/billing',
    })

    return { claimed: true as const, payment: claimed }
  })

  if (!txResult.claimed) {
    const [latest] = await db.select().from(payments).where(eq(payments.id, existing.id)).limit(1)
    return {
      status: 'ALREADY_PAID' as const,
      paymentId: existing.id,
      invoiceNumber: latest?.invoiceNumber ?? invoiceNumber,
      userId: existing.userId,
    }
  }

  if (user) {
    await sendEmail({
      to: user.email,
      subject: `Payment confirmed — ${plan?.name ?? 'TrackzySoft'} (${invoiceNumber})`,
      templateKey: 'payment_success',
      text: `Hi ${user.name},\n\nYour payment of Rs ${existing.finalAmountInr} for the ${plan?.name ?? 'TrackzySoft'} (${existing.billingCycle}) plan succeeded.\n\nInvoice Number: ${invoiceNumber}\nPayment ID: ${input.paymentId}\n\nYou can download your PDF invoice anytime from the Billing & Invoices page.`,
    })
  }

  return {
    status: 'ACTIVATED' as const,
    paymentId: existing.id,
    invoiceNumber,
    userId: existing.userId,
  }
}

export async function recordPaymentFailure(input: {
  orderId: string
  paymentId?: string
  reason: string
  cancelled?: boolean
  actorSource: 'checkout_fail' | 'razorpay_webhook'
}) {
  const nextStatus = input.cancelled ? 'CANCELLED' : 'FAILED'
  const cleanReason = input.reason.slice(0, 250) || (input.cancelled ? 'Checkout cancelled by user' : 'Payment failed')

  const [existing] = await db
    .select()
    .from(payments)
    .where(eq(payments.razorpayOrderId, input.orderId))
    .limit(1)

  if (!existing) return { status: 'NOT_FOUND' as const }
  if (existing.status === 'PAID') return { status: 'IGNORED_ALREADY_PAID' as const }

  const [updated] = await db
    .update(payments)
    .set({
      status: nextStatus,
      failureReason: cleanReason,
      ...(input.paymentId ? { razorpayPaymentId: input.paymentId } : {}),
    })
    .where(and(eq(payments.id, existing.id), notInArray(payments.status, ['PAID', 'FAILED'])))
    .returning()

  if (!updated) {
    return { status: 'ALREADY_FAILED' as const }
  }

  if (nextStatus === 'FAILED') {
    const [user] = await db.select().from(users).where(eq(users.id, existing.userId)).limit(1)
    await db.insert(errorLogs).values({
      source: input.actorSource.toUpperCase(),
      severity: 'WARN',
      message: `Payment failed: ${cleanReason}`,
      contextJson: JSON.stringify({ userId: existing.userId, orderId: input.orderId, paymentId: input.paymentId }),
    })
    await db.insert(notifications).values({
      userId: existing.userId,
      title: 'Payment unsuccessful',
      body: `${cleanReason}. Your plan was not changed; you can retry anytime from Billing.`,
      category: 'BILLING',
      linkUrl: '/upgrade',
    })
    if (user) {
      await sendEmail({
        to: user.email,
        subject: 'TrackzySoft payment unsuccessful',
        templateKey: 'payment_failure',
        text: `Hi ${user.name},\n\nYour recent payment attempt did not go through (${cleanReason}).\n\nNo changes were made to your plan. You can retry anytime from the Upgrade page.`,
      })
    }
  }

  return { status: nextStatus }
}
