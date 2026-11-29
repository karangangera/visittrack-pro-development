import { redirect } from 'next/navigation'
import { auth } from '@/auth'
import AdminPortal from '@/components/admin-portal'
import { getAdminData } from '@/lib/admin-queries'

export default async function AdminPage() {
  const session = await auth()
  if (!session?.user?.id) redirect('/sign-in')
  if (session.user.role !== 'SUPER_ADMIN') redirect('/')
  const data = await getAdminData()
  if (!data) redirect('/')
  return <AdminPortal initialData={data} />
}
