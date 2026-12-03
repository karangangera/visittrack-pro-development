import { redirect } from 'next/navigation'
import { auth } from '@/auth'
import VisitTrackApp from '@/components/visittrack-app'
import { getImpersonatedUserId } from '@/lib/admin-rbac'
import { getDashboardData } from '@/lib/queries'

export const dynamic = 'force-dynamic'
export const revalidate = 0

export default async function HomePage() {
  const session = await auth()
  if (!session?.user?.id) redirect('/sign-in')
  if (session.user.role === 'SUPER_ADMIN' || session.user.role === 'SUB_ADMIN') {
    const impId = await getImpersonatedUserId()
    if (!impId) redirect('/admin')
  }
  const initialData = await getDashboardData()
  if (!initialData) redirect('/sign-in?error=inactive')
  return <VisitTrackApp initialData={initialData} />
}
