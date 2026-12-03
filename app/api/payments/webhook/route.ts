import { NextRequest, NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { errorLogs } from '@/lib/db/schema'
import { fulfillCapturedPayment, recordPaymentFailure } from '@/lib/payments'
import { getRazorpayWebhookSecret, verifyRazorpayWebhookSignature } from '@/lib/razorpay'

type RazorpayWebhookPayload = {
  event?: string
  payload?: {
    payment?: {
      entity?: {
        id?: string
        order_id?: string
        amount?: number
        error_description?: string
        error_reason?: string
      }
    }
    order?: {
      entity?: {
        id?: string
        amount?: number
      }
    }
  }
}

export async function POST(request: NextRequest) {
  const webhookSecret = getRazorpayWebhookSecret()
  if (!webhookSecret) {
    return NextResponse.json({ error: 'Webhook secret not configured.' }, { status: 503 })
  }

  const rawBody = await request.text()
  const signature = request.headers.get('x-razorpay-signature')?.trim() || ''

  if (!verifyRazorpayWebhookSignature({ rawBody, signature, secret: webhookSecret })) {
    await db.insert(errorLogs).values({
      source: 'RAZORPAY_WEBHOOK',
      severity: 'WARN',
      message: 'Rejected webhook request with invalid x-razorpay-signature',
    })
    return NextResponse.json({ error: 'Invalid webhook signature.' }, { status: 401 })
  }

  let body: RazorpayWebhookPayload
  try {
    body = JSON.parse(rawBody) as RazorpayWebhookPayload
  } catch {
    return NextResponse.json({ error: 'Malformed webhook JSON payload.' }, { status: 400 })
  }

  const event = String(body.event || '')
  const paymentEntity = body.payload?.payment?.entity
  const orderEntity = body.payload?.order?.entity
  const orderId = String(paymentEntity?.order_id || orderEntity?.id || '').trim()
  const paymentId = String(paymentEntity?.id || '').trim()
  const amountPaise =
    typeof paymentEntity?.amount === 'number'
      ? paymentEntity.amount
      : typeof orderEntity?.amount === 'number'
        ? orderEntity.amount
        : undefined

  if (!orderId) {
    return NextResponse.json({ ok: true, ignored: true, reason: 'No order_id in payload' })
  }

  if (event === 'payment.captured' || event === 'order.paid') {
    if (!paymentId) {
      return NextResponse.json({ error: 'Missing payment ID in capture event.' }, { status: 400 })
    }
    const res = await fulfillCapturedPayment({
      orderId,
      paymentId,
      signature: `webhook:${signature.slice(0, 32)}`,
      amountPaise,
      actorSource: 'razorpay_webhook',
    })
    return NextResponse.json({ ok: true, event, status: res.status })
  }

  if (event === 'payment.failed') {
    const reason =
      paymentEntity?.error_description ||
      paymentEntity?.error_reason ||
      'Payment failed at Razorpay gateway'
    const res = await recordPaymentFailure({
      orderId,
      paymentId: paymentId || undefined,
      reason,
      cancelled: false,
      actorSource: 'razorpay_webhook',
    })
    return NextResponse.json({ ok: true, event, status: res.status })
  }

  return NextResponse.json({ ok: true, ignored: true, event })
}
