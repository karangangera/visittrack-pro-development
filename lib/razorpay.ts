import { createHmac, timingSafeEqual } from 'node:crypto'
import Razorpay from 'razorpay'

export function getRazorpayCredentials() {
  const keyId = process.env.RAZORPAY_KEY_ID?.trim() || ''
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim() || ''
  return { keyId, keySecret, isConfigured: Boolean(keyId && keySecret) }
}

export function getRazorpayWebhookSecret() {
  return process.env.RAZORPAY_WEBHOOK_SECRET?.trim() || ''
}

export function createRazorpayClient() {
  const { keyId, keySecret, isConfigured } = getRazorpayCredentials()
  if (!isConfigured) {
    throw new Error('Razorpay payment keys are not configured yet.')
  }
  return new Razorpay({ key_id: keyId, key_secret: keySecret })
}

function safeEqualHex(expectedHex: string, actualSignature: string): boolean {
  const a = Buffer.from(expectedHex, 'utf8')
  const b = Buffer.from(actualSignature.trim(), 'utf8')
  if (a.length !== b.length) return false
  return timingSafeEqual(a, b)
}

export function verifyRazorpaySignature(params: {
  orderId: string
  paymentId: string
  signature: string
  secret?: string
}): boolean {
  const secret = params.secret ?? getRazorpayCredentials().keySecret
  if (!secret || !params.orderId || !params.paymentId || !params.signature) return false

  const expected = createHmac('sha256', secret)
    .update(`${params.orderId}|${params.paymentId}`)
    .digest('hex')

  return safeEqualHex(expected, params.signature)
}

export function verifyRazorpayWebhookSignature(params: {
  rawBody: string
  signature: string
  secret?: string
}): boolean {
  const secret = params.secret ?? getRazorpayWebhookSecret()
  if (!secret || !params.rawBody || !params.signature) return false

  const expected = createHmac('sha256', secret).update(params.rawBody, 'utf8').digest('hex')
  return safeEqualHex(expected, params.signature)
}
