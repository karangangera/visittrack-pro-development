import { redirect } from 'next/navigation'
import { auth } from '@/auth'
import VisitTrackApp from '@/components/visittrack-app'
import { getDashboardData } from '@/lib/queries'

export default async function HomePage() {
  const session = await auth()
  if (!session?.user?.id) redirect('/sign-in')
  const initialData = await getDashboardData()
  if (!initialData) redirect('/sign-in?error=inactive')
  return <VisitTrackApp initialData={initialData} />
}
