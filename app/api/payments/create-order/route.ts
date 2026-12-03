import { NextRequest, NextResponse } from 'next/server'
import { eq } from 'drizzle-orm'
import { auth } from '@/auth'
import { db } from '@/lib/db'
import { errorLogs, payments, plans, users } from '@/lib/db/schema'
import { validateCouponForPlan } from '@/lib/plans'
import { createRazorpayClient, getRazorpayCredentials } from '@/lib/razorpay'
import { ensurePlatformBootstrapped } from '@/lib/seed-platform'

export async function POST(request: NextRequest) {
  const session = await auth()
  if (!session?.user?.id) return NextResponse.json({ error: 'Please sign in to continue.' }, { status: 401 })

  await ensurePlatformBootstrapped()
  const [user] = await db
    .select({ id: users.id, name: users.name, email: users.email, phone: users.phone, isActive: users.isActive, deletedAt: users.deletedAt })
    .from(users)
    .where(eq(users.id, session.user.id))
    .limit(1)
  if (!user || !user.isActive || user.deletedAt !== null) {
    return NextResponse.json({ error: 'Account inactive.' }, { status: 403 })
  }

  const body = await request.json().catch(() => ({}))
  const planCode = String(body.planCode || '').trim().toUpperCase()
  const billingCycle = body.billingCycle === 'YEARLY' ? 'YEARLY' : 'MONTHLY'
  const couponCode = typeof body.couponCode === 'string' ? body.couponCode.trim() : ''

  const [plan] = await db.select().from(plans).where(eq(plans.code, planCode)).limit(1)
  if (!plan || !plan.isActive || plan.monthlyPriceInr <= 0) {
    return NextResponse.json({ error: 'Selected plan is not available for checkout.' }, { status: 400 })
  }

  const monthlyNet = Math.max(1, plan.monthlyPriceInr - Math.max(0, plan.monthlyDiscountInr || 0))
  const grossAmountInr = billingCycle === 'YEARLY' ? plan.yearlyPriceInr : monthlyNet
  let discountInr = 0
  let finalAmountInr = grossAmountInr
  let couponId: string | null = null

  if (couponCode) {
    const couponCheck = await validateCouponForPlan(couponCode, plan.code, grossAmountInr)
    if ('error' in couponCheck) {
      return NextResponse.json({ error: couponCheck.error }, { status: 400 })
    }
    discountInr = couponCheck.discountInr
    finalAmountInr = couponCheck.finalAmountInr
    couponId = couponCheck.coupon.id
  }

  if (finalAmountInr < 1) {
    return NextResponse.json({ error: 'Minimum payable amount for Razorpay checkout is Rs 1.' }, { status: 400 })
  }

  const creds = getRazorpayCredentials()
  if (!creds.isConfigured) {
    return NextResponse.json(
      { error: 'Online payments are temporarily unavailable. Please configure Razorpay credentials.' },
      { status: 503 },
    )
  }

  try {
    const rzp = createRazorpayClient()
    const order = await rzp.orders.create({
      amount: finalAmountInr * 100,
      currency: 'INR',
      receipt: `tz_${Date.now()}_${user.id.slice(0, 6)}`,
      notes: { userId: user.id, planCode: plan.code, billingCycle },
    })

    const [payment] = await db
      .insert(payments)
      .values({
        userId: user.id,
        planId: plan.id,
        couponId,
        billingCycle,
        amountInr: grossAmountInr,
        discountInr,
        finalAmountInr,
        currency: 'INR',
        provider: 'RAZORPAY',
        razorpayOrderId: order.id,
        status: 'CREATED',
      })
      .returning()

    return NextResponse.json({
      ok: true,
      paymentId: payment.id,
      orderId: order.id,
      amountPaise: finalAmountInr * 100,
      currency: 'INR',
      keyId: creds.keyId,
      planName: plan.name,
      prefill: { name: user.name, email: user.email, contact: user.phone || '' },
    })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Razorpay order creation failed'
    await db.insert(errorLogs).values({
      source: 'RAZORPAY_CREATE_ORDER',
      severity: 'ERROR',
      message: message.slice(0, 400),
      contextJson: JSON.stringify({ userId: user.id, planCode: plan.code }),
    })
    return NextResponse.json({ error: message }, { status: 502 })
  }
}
