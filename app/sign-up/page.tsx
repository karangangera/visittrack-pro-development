import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { auth, googleSignInEnabled } from '@/auth'
import { AuthForm } from '@/components/auth-form'
import { TrackzyLogo } from '@/components/trackzy-logo'
import { authErrorForCode } from '@/lib/auth/messages'

export const metadata: Metadata = { title: 'Create an account', alternates: { canonical: '/sign-up' }, robots: { index: false, follow: true } }

export const dynamic = 'force-dynamic'

export default async function SignUpPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>
}) {
  const session = await auth()
  if (session?.user) redirect('/')
  const { error } = await searchParams
  const googleError = authErrorForCode(error)
  return (
    <main className="auth-shell">
      <section className="auth-card">
        <Link href="/" className="auth-brand" aria-label="TrackzySoft">
          <TrackzyLogo variant="wordmark" height={36} />
        </Link>
        <span className="auth-eyebrow">YOUR FIELD DAY, UNDER CONTROL</span>
        <h1>Start your free trial</h1>
        <p className="auth-intro">Create a secure account and get 60 days to organize your field work.</p>
        {googleError && <p className="auth-error" role="alert">{googleError}</p>}
        <AuthForm mode="sign-up" googleEnabled={googleSignInEnabled()} />
        <p className="auth-switch">
          Already have an account? <Link href="/sign-in">Sign in</Link>
        </p>
        <div className="auth-identity-row">
          <TrackzyLogo variant="badge" height={34} />
          <div>
            <strong>TrackzySoft Field Suite</strong>
            <span>Free to start · no payment details required</span>
          </div>
        </div>
      </section>
    </main>
  )
}
