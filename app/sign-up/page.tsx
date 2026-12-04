import Link from 'next/link'
import { redirect } from 'next/navigation'
import { auth } from '@/auth'
import { AuthForm } from '@/components/auth-form'
import { TrackzyLogo } from '@/components/trackzy-logo'

export default async function SignUpPage() {
  const session = await auth()
  if (session?.user) redirect('/')
  return (
    <main className="auth-shell">
      <section className="auth-card">
        <Link href="/" className="auth-brand" aria-label="TrackzySoft">
          <TrackzyLogo variant="wordmark" height={36} />
        </Link>
        <span className="auth-eyebrow">YOUR FIELD DAY, UNDER CONTROL</span>
        <h1>Start your free trial</h1>
        <p className="auth-intro">Create a secure account and get 60 days to organize your field work.</p>
        <AuthForm mode="sign-up" />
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
