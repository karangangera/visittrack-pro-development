import { NextRequest, NextResponse } from 'next/server'
import { eq } from 'drizzle-orm'
import { auth } from '@/auth'
import { db } from '@/lib/db'
import { plans } from '@/lib/db/schema'
import { validateCouponForPlan } from '@/lib/plans'
import { ensurePlatformBootstrapped } from '@/lib/seed-platform'

export async function POST(request: NextRequest) {
  const session = await auth()
  if (!session?.user?.id) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  await ensurePlatformBootstrapped()
  const body = await request.json().catch(() => ({}))
  const code = String(body.code || '').trim()
  const planCode = String(body.planCode || '').trim().toUpperCase()
  const billingCycle = body.billingCycle === 'YEARLY' ? 'YEARLY' : 'MONTHLY'

  const [plan] = await db.select().from(plans).where(eq(plans.code, planCode)).limit(1)
  if (!plan || !plan.isActive || plan.monthlyPriceInr <= 0) {
    return NextResponse.json({ error: 'Select a valid paid plan first.' }, { status: 400 })
  }

  const monthlyNet = Math.max(1, plan.monthlyPriceInr - Math.max(0, plan.monthlyDiscountInr || 0))
  const grossInr = billingCycle === 'YEARLY' ? plan.yearlyPriceInr : monthlyNet
  const result = await validateCouponForPlan(code, plan.code, grossInr)
  if ('error' in result) {
    return NextResponse.json({ error: result.error }, { status: 400 })
  }

  return NextResponse.json({
    ok: true,
    code: result.coupon.code,
    discountType: result.coupon.discountType,
    discountValue: result.coupon.discountValue,
    grossAmountInr: grossInr,
    discountInr: result.discountInr,
    finalAmountInr: result.finalAmountInr,
  })
}
