import { asc, eq } from 'drizzle-orm'
import { redirect } from 'next/navigation'
import { auth } from '@/auth'
import LandingPage from '@/components/landing-page'
import VisitTrackApp from '@/components/visittrack-app'
import { getImpersonatedUserId } from '@/lib/admin-rbac'
import { db } from '@/lib/db'
import { features, planFeatures, plans } from '@/lib/db/schema'
import { getSettingString } from '@/lib/plans'
import { getDashboardData } from '@/lib/queries'
import type { Metadata } from 'next'
import { getSiteUrl } from '@/lib/site-url'
import { getWorkspaceActor, requirePageAccess } from '@/lib/tenant-auth'

export const dynamic = 'force-dynamic'
export const revalidate = 0

export const metadata: Metadata = { alternates: { canonical: '/' } }

const websiteStructuredData = {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    '@id': `${getSiteUrl()}/#website`,
    name: 'TrackzySoft',
    alternateName: 'Trackzy',
    publisher: { '@id': `${getSiteUrl()}/#organization` },
    url: `${getSiteUrl()}/`,
    description: 'TrackzySoft is a smart field operations and visit management platform that helps businesses manage companies, track field visits, monitor working hours, and analyze team performance.',
    inLanguage: 'en-IN',
  }

export default async function HomePage() {
  const session = await auth()
  if (!session?.user?.id) {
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
    const offers = planCards.flatMap((plan) => {
      if (plan.monthlyPriceInr === 0) {
        return [{ '@type': 'Offer', name: `${plan.name} – ${plan.trialDays}-day free trial`, price: 0, priceCurrency: 'INR', url: `${getSiteUrl()}/#pricing` }]
      }
      const monthlyPrice = plan.monthlyDiscountInr > 0
        ? Math.max(1, plan.monthlyPriceInr - plan.monthlyDiscountInr)
        : plan.monthlyPriceInr
      return [
        { '@type': 'Offer', name: `${plan.name} – monthly`, price: monthlyPrice, priceCurrency: 'INR', url: `${getSiteUrl()}/#pricing` },
        { '@type': 'Offer', name: `${plan.name} – yearly`, price: plan.yearlyPriceInr, priceCurrency: 'INR', url: `${getSiteUrl()}/#pricing` },
      ]
    })
    const softwareStructuredData = {
    '@context': 'https://schema.org',
    '@type': 'SoftwareApplication',
    '@id': `${getSiteUrl()}/#software`,
    publisher: { '@id': `${getSiteUrl()}/#organization` },
    name: 'TrackzySoft',
    url: getSiteUrl(),
    description: 'TrackzySoft is a smart field operations and visit management platform that helps businesses manage companies, track field visits, monitor working hours, and analyze team performance.',
    applicationCategory: 'BusinessApplication',
    operatingSystem: 'Web',
    browserRequirements: 'Requires a modern web browser and internet connection.',
    offers,
    featureList: [
      'Field visit tracking and management',
      'Live punch-in and punch-out timers',
      'Client and company directory',
      'Follow-up reminders and field team reporting',
      'PDF, image, and document to Excel conversion',
    ],
  }
    return (
      <>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify([websiteStructuredData, softwareStructuredData]).replace(/</g, '\\u003c') }} />
        <LandingPage plans={planCards} supportEmail={supportEmail || undefined} />
      </>
    )
  }

  if (session.user.role === 'SUPER_ADMIN' || session.user.role === 'SUB_ADMIN') {
    const impId = await getImpersonatedUserId()
    if (!impId) redirect('/admin')
  }
  const actor = await getWorkspaceActor()
  if (actor && !actor.isParent && !actor.pages.has('dashboard')) {
    const fallbackOrder = ['upgrade', 'billing', 'usage', 'team', 'companies', 'reports', 'follow_ups', 'convert', 'performance', 'support', 'settings'] as const
    const nextPage = fallbackOrder.find((k) => actor.pages.has(k))
    if (nextPage) redirect(`/${nextPage === 'follow_ups' ? 'follow-ups' : nextPage}`)
    redirect('/profile')
  }
  await requirePageAccess('dashboard')
  const initialData = await getDashboardData()
  if (!initialData) redirect('/sign-in?error=inactive')
  return <VisitTrackApp initialData={initialData} />
}
