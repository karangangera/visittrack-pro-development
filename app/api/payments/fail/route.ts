import { NextRequest, NextResponse } from 'next/server'
import { and, eq } from 'drizzle-orm'
import { auth } from '@/auth'
import { db } from '@/lib/db'
import { payments } from '@/lib/db/schema'
import { recordPaymentFailure } from '@/lib/payments'

export async function POST(request: NextRequest) {
  const session = await auth()
  if (!session?.user?.id) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json().catch(() => ({}))
  const orderId = String(body.razorpay_order_id || '').trim()
  const paymentId = body.razorpay_payment_id ? String(body.razorpay_payment_id).trim() : undefined
  const cancelled = Boolean(body.cancelled)
  const reason = String(body.reason || (cancelled ? 'Checkout cancelled by user' : 'Payment failed')).slice(0, 250)

  if (!orderId) return NextResponse.json({ ok: true })

  const [ownedPayment] = await db
    .select({ id: payments.id })
    .from(payments)
    .where(and(eq(payments.razorpayOrderId, orderId), eq(payments.userId, session.user.id)))
    .limit(1)

  if (!ownedPayment) return NextResponse.json({ ok: true })

  const res = await recordPaymentFailure({
    orderId,
    paymentId,
    reason,
    cancelled,
    actorSource: 'checkout_fail',
  })

  return NextResponse.json({ ok: true, status: res.status })
}
