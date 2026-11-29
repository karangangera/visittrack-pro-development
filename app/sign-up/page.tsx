import Link from 'next/link'
import { redirect } from 'next/navigation'
import { auth } from '@/auth'
import { AuthForm } from '@/components/auth-form'

export default async function SignUpPage() {
  const session = await auth()
  if (session?.user) redirect('/')
  return <main className="auth-shell"><section className="auth-card"><Link href="/sign-in" className="auth-brand"><span className="brand-mark"><span className="material-symbols-outlined" aria-hidden="true">pin_drop</span></span><span>VisitTrack</span><span className="pro-badge">PRO</span></Link><span className="auth-eyebrow">YOUR FIELD DAY, UNDER CONTROL</span><h1>Start your free trial</h1><p className="auth-intro">Create a secure account and get 60 days to organize your field work.</p><AuthForm mode="sign-up" /><p className="auth-switch">Already have an account? <Link href="/sign-in">Sign in</Link></p><div className="auth-footnote"><span className="material-symbols-outlined" aria-hidden="true">verified_user</span> Free to start · no payment details required</div></section></main>
}
