import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { auth, googleSignInEnabled } from '@/auth'
import { AuthForm } from '@/components/auth-form'
import { TrackzyLogo } from '@/components/trackzy-logo'
import { AUTH_MESSAGES, authErrorForCode } from '@/lib/auth/messages'

export const metadata: Metadata = { title: 'Sign in', alternates: { canonical: '/sign-in' }, robots: { index: false, follow: true } }

export const dynamic = 'force-dynamic'

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ reset?: string; loggedOut?: string; deleted?: string; error?: string; reason?: string; sessionExpired?: string; verified?: string }>
}) {
  const session = await auth()
  if (session?.user) redirect('/')
  const sp = await searchParams
  const googleError = authErrorForCode(sp.error)
  const permissionsUpdated = sp.sessionExpired === 'permissions' || sp.reason === 'session_expired'
  return (
    <main className="auth-shell">
      <section className="auth-card">
        <Link href="/" className="auth-brand" aria-label="TrackzySoft">
          <TrackzyLogo variant="wordmark" height={36} />
        </Link>
        <span className="auth-eyebrow">FIELD OPERATIONS, SIMPLIFIED</span>
        <h1>Welcome back</h1>
        <p className="auth-intro">Sign in to see your field schedule and keep every visit accounted for.</p>
        {sp.reset === '1' && <p className="auth-success" role="status">Your password has been updated. Sign in with your new password.</p>}
        {sp.loggedOut === '1' && <p className="auth-success" role="status">You have been signed out securely.</p>}
        {sp.deleted === '1' && <p className="auth-success" role="status">Your account has been permanently deleted and your session has been closed. You can create a new account anytime.</p>}
        {permissionsUpdated && (
          <p className="auth-error" role="status">
            Your workspace permissions were updated by your team owner, or your session expired. Please sign in again.
          </p>
        )}
        {sp.verified === '1' && <p className="auth-success" role="status">{AUTH_MESSAGES.verifiedSignIn}</p>}
        {googleError && <p className="auth-error" role="alert">{googleError}</p>}
        <AuthForm mode="sign-in" googleEnabled={googleSignInEnabled()} />
        <p className="auth-switch">
          New to TrackzySoft? <Link href="/sign-up">Create a free account</Link>
        </p>
        <div className="auth-identity-row">
          <TrackzyLogo variant="badge" height={34} />
          <div>
            <strong>TrackzySoft Field Suite</strong>
            <span>Secure, private workspace · 60-day free trial</span>
          </div>
        </div>
      </section>
    </main>
  )
}
