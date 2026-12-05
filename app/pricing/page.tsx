import { unstable_cache } from 'next/cache'
import type { Metadata } from 'next'
import { asc, eq } from 'drizzle-orm'
import { db } from '@/lib/db'
import { features, planFeatures, plans } from '@/lib/db/schema'
import { getSettingString } from '@/lib/plans'
import PublicHeader from '@/components/public-header'
import PublicFooter from '@/components/public-footer'
import PublicPricing from '@/components/public-pricing'
export const metadata: Metadata = { title:'Pricing & Plans', description:'Compare TrackzySoft subscription plans, features and billing options.', alternates:{canonical:'/pricing'} }
export const dynamic='force-dynamic'
const getPublicPricing = unstable_cache(async () => {
    const [allPlans, allFeatures, allPlanFeatures, supportEmail] = await Promise.all([
      db.select().from(plans).where(eq(plans.isActive, true)).orderBy(asc(plans.sortOrder)),
      db.select().from(features).orderBy(asc(features.sortOrder)),
      db.select().from(planFeatures),
      getSettingString('support_email', ''),
    ])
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

return {planCards,supportEmail}
}, ['public-pricing-v1'], {revalidate:60,tags:['public-pricing']})
export default async function PricingPage(){
const {planCards,supportEmail}=await getPublicPricing()

return <main className="landing-shell public-pricing-page"><PublicHeader/><section className="pricing-intro"><span className="landing-badge">PRICING &amp; PLANS</span><h1>Choose the right plan for your business.</h1><p>Compare subscription features and select monthly or yearly billing.</p></section><PublicPricing plans={planCards}/><section className="landing-section pricing-faq"><h2>Subscription questions</h2>{[['Can I compare plans before registering?','Yes. The pricing and feature comparison is available without signing in.'],['How do I upgrade?','Sign in and open Upgrade to choose a plan and an available payment method.'],['When is my paid plan activated?','Online payments require successful verification. Manual payments require confirmation by our team.']].map(([q,a])=><details key={q}><summary>{q}</summary><p>{a}</p></details>)}</section><PublicFooter supportEmail={supportEmail||undefined}/></main>
}
