import Link from 'next/link'
import { TrackzyLogo } from '@/components/trackzy-logo'
import styles from './public-marketing.module.css'

const features = [
  ['timer','Visit & time tracking','Record punch-in, punch-out and break durations to keep field activity organized.'],
  ['domain','Company directory','Organize clients by priority and access company details and map navigation.'],
  ['photo_camera','Visit documentation','Capture visit photos and notes to maintain a useful record of field activity.'],
  ['event_note','Follow-up reminders','Plan upcoming client follow-ups and keep important tasks visible.'],
  ['bar_chart','Reports & analytics','Review visit history, team activity and date-based reports with Excel exports.'],
  ['table_view','Document to Excel','Convert supported PDFs, invoices, bank statements and images into Excel files.'],
  ['groups','Team management','Coordinate team members and manage access to workspace features.'],
  ['payments','Flexible subscriptions','Choose monthly or yearly plans and use available payment options.'],
]

export default function PublicMarketing({ kind }: { kind: 'about' | 'features' }) {
  const about = kind === 'about'
  return (
    <main className="landing-shell">
      <header className="landing-header"><div className="landing-header-inner">
        <Link href="/" className="brand" aria-label="TrackzySoft Home"><TrackzyLogo variant="wordmark" height={32} /></Link>
        <nav className={styles.nav} aria-label="Main navigation">
          <Link href="/">Home</Link><Link href="/about" aria-current={about ? 'page' : undefined}>About</Link><Link href="/features" aria-current={!about ? 'page' : undefined}>Features</Link>
        </nav>
        <Link href="/sign-in" className="primary-button">Sign in</Link>
      </div></header>
      <section className={styles.hero}>
        <div className={styles.heroInner}>
          <div><span className={styles.eyebrow}>{about ? 'ABOUT TRACKZYSOFT' : 'EXPLORE THE PLATFORM'}</span>
          <h1>{about ? 'Simplify field operations. Focus on your business.' : 'Everything your field team needs, in one workspace.'}</h1>
          <p>{about ? 'TrackzySoft brings field visits, client management, team reporting and document conversion together so businesses can spend less time on scattered records.' : 'From the first client visit to the final report, discover tools that help your team stay organized and work with clearer information.'}</p>
          <div className={styles.actions}><Link href="/sign-up" className="primary-button">Get started</Link><Link href={about ? '/features' : '/about'} className={styles.secondary}>{about ? 'Explore features' : 'About us'}</Link></div></div>
          <div className={styles.preview}><span className={styles.eyebrow}>ONE CONNECTED WORKSPACE</span>{[['01','Capture','Visits, time and client notes'],['02','Organize','Companies, teams and follow-ups'],['03','Review','Reports and Excel documents']].map(([n,t,d])=><div className={styles.step} key={n}><span>{n}</span><div><strong>{t}</strong><p>{d}</p></div></div>)}</div>
        </div>
      </section>
      {about ? <section className={styles.section}><span className={styles.eyebrow}>OUR PURPOSE</span><h2>Built for everyday business operations</h2><p className={styles.intro}>Our goal is to make field work easier to record, manage and review, while reducing repetitive document handling.</p><div className={styles.grid}>{[['Field professionals','Keep visit records, working hours and follow-ups together.'],['Business managers','Review team activity and make informed operational decisions.'],['Office & accounts teams','Turn supported business documents into usable Excel files.']].map(([t,d])=><article className={styles.card} key={t}><h3>{t}</h3><p>{d}</p></article>)}</div></section> : <section className={styles.section}><span className={styles.eyebrow}>PRODUCT CAPABILITIES</span><h2>Tools that work together</h2><p className={styles.intro}>Explore the core capabilities of TrackzySoft. Availability may depend on your subscription and permissions.</p><div className={styles.grid}>{features.map(([i,t,d])=><article className={styles.card} key={t}><span className={styles.icon}><span className="material-symbols-outlined" aria-hidden="true">{i}</span></span><h3>{t}</h3><p>{d}</p></article>)}</div></section>}
      <section className={styles.section}><div className={styles.cta}><div><h2>Ready to simplify your workflow?</h2><p>Explore TrackzySoft and find the tools that fit your business.</p></div><Link href="/sign-up" className="primary-button">Create an account</Link></div></section>
      <footer className={styles.footer}><TrackzyLogo variant="wordmark" height={28}/><nav aria-label="Explore TrackzySoft"><Link href="/">Home</Link><Link href="/about">About</Link><Link href="/features">Features</Link><Link href="/visit-management">Visit management</Link><Link href="/excel-converter">Excel converter</Link></nav></footer>
    </main>
  )
}
