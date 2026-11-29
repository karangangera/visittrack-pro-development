import Link from 'next/link'
import { redirect } from 'next/navigation'
import { auth } from '@/auth'
import { AuthForm } from '@/components/auth-form'

export default async function SignInPage() {
  const session = await auth()
  if (session?.user) redirect('/')
  return <main className="auth-shell"><section className="auth-card"><Link href="/sign-in" className="auth-brand"><span className="brand-mark"><span className="material-symbols-outlined" aria-hidden="true">pin_drop</span></span><span>VisitTrack</span><span className="pro-badge">PRO</span></Link><span className="auth-eyebrow">FIELD OPERATIONS, SIMPLIFIED</span><h1>Welcome back</h1><p className="auth-intro">Sign in to see your field schedule and keep every visit accounted for.</p><AuthForm mode="sign-in" /><p className="auth-switch">New to VisitTrack? <Link href="/sign-up">Create a free account</Link></p><div className="auth-footnote"><span className="material-symbols-outlined" aria-hidden="true">verified_user</span> Secure, private workspace · 60-day free trial</div></section></main>
}
