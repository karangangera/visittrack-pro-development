import Link from 'next/link'
import { redirect } from 'next/navigation'
import { auth } from '@/auth'
import { AuthForm } from '@/components/auth-form'
import { TrackzyLogo } from '@/components/trackzy-logo'

export const dynamic = 'force-dynamic'

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ reset?: string; loggedOut?: string; deleted?: string; error?: string; reason?: string; sessionExpired?: string }>
}) {
  const session = await auth()
  if (session?.user) redirect('/')
  const sp = await searchParams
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
        {sp.deleted === '1' && <p className="auth-error" role="status">Your account has been deactivated and can no longer sign in.</p>}
        {permissionsUpdated && (
          <p className="auth-error" role="status">
            Your workspace permissions were updated by your team owner, or your session expired. Please sign in again.
          </p>
        )}
        <AuthForm mode="sign-in" />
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
