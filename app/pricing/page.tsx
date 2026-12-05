import { asc, eq } from 'drizzle-orm'
import { db } from '@/lib/db'
import { features, planFeatures, plans } from '@/lib/db/schema'
import { getSettingString } from '@/lib/plans'
import Link from 'next/link'
import PublicHeader from '@/components/public-header'
import PublicPricing from '@/components/public-pricing'
export const metadata = { title: 'TrackzySoft Plans', alternates: {canonical:'/pricing'} }
export const dynamic = 'force-dynamic'
export default async function PricingPage(){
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

return <main className="landing-shell"><PublicHeader/><PublicPricing plans={planCards}/>{supportEmail && <p className="landing-section">Questions? Contact {supportEmail}</p>}<footer className="landing-footer"><div className="landing-footer-inner"><Link href="/">TrackzySoft</Link><nav aria-label="Explore TrackzySoft" style={{display:'flex',gap:16,flexWrap:'wrap'}}><Link href="/">Home</Link><Link href="/visit-management">Services</Link><Link href="/excel-converter">Excel Converter</Link><Link href="/pricing">Plans</Link><Link href="/about">About</Link><Link href="/features">Features</Link></nav></div></footer></main>
}
