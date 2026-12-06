import { NextRequest, NextResponse } from 'next/server'
import { eq } from 'drizzle-orm'
import { auth } from '@/auth'
import { db } from '@/lib/db'
import { payments, plans, users } from '@/lib/db/schema'
import { generateInvoicePdfBuffer } from '@/lib/invoice'

export const dynamic = 'force-dynamic'

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const session = await auth()
  if (!session?.user?.id) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id } = await context.params
  const [payment] = await db.select().from(payments).where(eq(payments.id, id)).limit(1)
  if (!payment || payment.status !== 'PAID') {
    return NextResponse.json({ error: 'Paid invoice not found.' }, { status: 404 })
  }

  const isOwner = payment.userId === session.user.id
  const isAdmin = session.user.role === 'SUPER_ADMIN' || session.user.role === 'SUB_ADMIN'
  if (!isOwner && !isAdmin) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const [[customer], [plan]] = await Promise.all([
    payment.userId ? db.select().from(users).where(eq(users.id, payment.userId)).limit(1) : Promise.resolve([]),
    payment.planId ? db.select().from(plans).where(eq(plans.id, payment.planId)).limit(1) : Promise.resolve([]),
  ])

  const pdfBuffer = await generateInvoicePdfBuffer({
    invoiceNumber: payment.invoiceNumber || `INV-${payment.id.slice(0, 8).toUpperCase()}`,
    issuedAt: payment.paidAt ?? payment.createdAt,
    customerName: customer?.name ?? payment.retainedPayerLabel ?? 'TrackzySoft User',
    customerEmail: customer?.email ?? '',
    customerCompany: customer?.companyName,
    customerAddress: [customer?.addressLine1, customer?.city, customer?.state, customer?.country].filter(Boolean).join(', '),
    planName: plan?.name ?? 'Subscription',
    billingCycle: payment.billingCycle,
    grossAmountInr: payment.amountInr,
    discountInr: payment.discountInr,
    finalAmountInr: payment.finalAmountInr,
    razorpayPaymentId: payment.razorpayPaymentId,
    razorpayOrderId: payment.razorpayOrderId,
  })

  return new NextResponse(new Uint8Array(pdfBuffer), {
    status: 200,
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${payment.invoiceNumber || 'invoice'}.pdf"`,
      'Cache-Control': 'no-store',
    },
  })
}
