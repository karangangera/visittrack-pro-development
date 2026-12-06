import { NextRequest, NextResponse } from 'next/server'
import { and, eq } from 'drizzle-orm'
import { auth } from '@/auth'
import { db } from '@/lib/db'
import { errorLogs, payments } from '@/lib/db/schema'
import { fulfillCapturedPayment, recordPaymentFailure } from '@/lib/payments'
import { verifyRazorpaySignature } from '@/lib/razorpay'

export async function POST(request: NextRequest) {
  const session = await auth()
  if (!session?.user?.id) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const body = await request.json().catch(() => ({}))
  const orderId = String(body.razorpay_order_id || '').trim()
  const paymentId = String(body.razorpay_payment_id || '').trim()
  const signature = String(body.razorpay_signature || '').trim()

  if (!orderId || !paymentId || !signature) {
    return NextResponse.json({ error: 'Missing payment verification details.' }, { status: 400 })
  }

  const [ownedPayment] = await db
    .select({ id: payments.id })
    .from(payments)
    .where(and(eq(payments.razorpayOrderId, orderId), eq(payments.userId, session.user.id)))
    .limit(1)

  if (!ownedPayment) {
    return NextResponse.json({ error: 'Payment order not found.' }, { status: 404 })
  }

  const validSig = verifyRazorpaySignature({ orderId, paymentId, signature })
  if (!validSig) {
    await recordPaymentFailure({
      orderId,
      paymentId,
      reason: 'Invalid Razorpay signature',
      actorSource: 'checkout_fail',
    })
    await db.insert(errorLogs).values({
      source: 'RAZORPAY_VERIFY',
      severity: 'WARN',
      message: 'Invalid Razorpay signature rejected; plan not activated',
      contextJson: JSON.stringify({ userId: session.user.id, orderId }),
    })
    return NextResponse.json({ error: 'Payment signature verification failed. Plan was not activated.' }, { status: 400 })
  }

  const result = await fulfillCapturedPayment({
    orderId,
    paymentId,
    signature,
    actorSource: 'checkout_verify',
  })

  if (result.status === 'NOT_FOUND' || result.status === 'IGNORED_DELETED_USER') {
    return NextResponse.json({ error: 'Payment order not found.' }, { status: 404 })
  }
  if (result.status === 'AMOUNT_MISMATCH') {
    return NextResponse.json({ error: 'Payment amount mismatch. Plan was not activated.' }, { status: 400 })
  }

  return NextResponse.json({
    ok: true,
    invoiceNumber: result.invoiceNumber,
    paymentId: result.paymentId,
    alreadyProcessed: result.status === 'ALREADY_PAID',
  })
}
