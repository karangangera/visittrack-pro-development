'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { TrackzyLogo } from '@/components/trackzy-logo'

export type ShellUser = {
  id: string
  name: string
  email: string
  role: string
  streakDays: number
  subscriptionStatus: string
  daysRemaining: number
  planCode?: string
  planName?: string
  unreadNotifications?: number
}

const icon = (name: string, extra = '') => (
  <span aria-hidden="true" className={`material-symbols-outlined ${extra}`}>
    {name}
  </span>
)

const initials = (name: string) =>
  name
    .split(/\s+/)
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()

const TOP_NAV_PRIMARY = [
  { href: '/', label: 'Dashboard', icon: 'space_dashboard' },
  { href: '/companies', label: 'Companies', icon: 'domain' },
  { href: '/reports', label: 'Reports', icon: 'bar_chart' },
  { href: '/convert', label: 'Convert to Excel', icon: 'table_view' },
  { href: '/upgrade', label: 'Upgrade', icon: 'workspace_premium' },
]

const MORE_WORKSPACE_NAV = [
  { href: '/follow-ups', label: 'Follow-ups', icon: 'event_note' },
  { href: '/performance', label: 'Performance', icon: 'trending_up' },
  { href: '/usage', label: 'Usage & Quotas', icon: 'data_usage' },
  { href: '/team', label: 'Team', icon: 'groups' },
  { href: '/billing', label: 'Billing & Invoices', icon: 'receipt_long' },
  { href: '/support', label: 'Help & Support', icon: 'help' },
  { href: '/settings', label: 'Settings', icon: 'settings' },
  { href: '/profile', label: 'Profile', icon: 'person' },
]

const MOBILE_BOTTOM_NAV = [
  { href: '/', label: 'Dashboard', icon: 'space_dashboard' },
  { href: '/reports', label: 'Reports', icon: 'bar_chart' },
  { href: '/convert', label: 'Excel', icon: 'table_view' },
  { href: '/follow-ups', label: 'Tasks', icon: 'event_note' },
  { href: '/profile', label: 'Profile', icon: 'person' },
]

export default function AppShell({
  user,
  title,
  subtitle,
  eyebrow = 'FIELD OPERATIONS',
  dateLabel,
  impersonating = false,
  children,
}: {
  user: ShellUser
  title: string
  subtitle?: string
  eyebrow?: string
  dateLabel?: string
  impersonating?: boolean
  children: React.ReactNode
}) {
  const pathname = usePathname()
  const isDashboard = pathname === '/'
  const [topMenuOpen, setTopMenuOpen] = useState(false)
  const [moreMenuOpen, setMoreMenuOpen] = useState(false)
  const [loggingOut, setLoggingOut] = useState(false)
  const logoutLockRef = useRef(false)
  const topMenuRef = useRef<HTMLDivElement>(null)
  const moreMenuRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    setTopMenuOpen(false)
    setMoreMenuOpen(false)
  }, [pathname])

  useEffect(() => {
    const match = document.cookie.match(/(?:^|; )vt_theme=(dark|light)/)
    if (match) {
      document.documentElement.classList.toggle('dark', match[1] === 'dark')
    }
  }, [])

  useEffect(() => {
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) window.location.reload()
    }
    window.addEventListener('pageshow', onPageShow)
    return () => window.removeEventListener('pageshow', onPageShow)
  }, [])

  useEffect(() => {
    if (!topMenuOpen && !moreMenuOpen) return
    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node | null
      if (topMenuOpen && topMenuRef.current && target && !topMenuRef.current.contains(target)) {
        setTopMenuOpen(false)
      }
      if (moreMenuOpen && moreMenuRef.current && target && !moreMenuRef.current.contains(target)) {
        setMoreMenuOpen(false)
      }
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setTopMenuOpen(false)
        setMoreMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('touchstart', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('touchstart', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [topMenuOpen, moreMenuOpen])

  async function handleLogout() {
    if (logoutLockRef.current || loggingOut) return
    logoutLockRef.current = true
    setLoggingOut(true)
    setTopMenuOpen(false)
    setMoreMenuOpen(false)
    try {
      await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin', cache: 'no-store', redirect: 'manual' })
    } catch {
      // fallback redirect
    }
    window.location.replace('/sign-in?loggedOut=1')
  }

  const profileInitials = initials(user.name)
  const isAdmin = user.role === 'SUPER_ADMIN' || user.role === 'SUB_ADMIN'
  const isMoreActive = MORE_WORKSPACE_NAV.some((item) => pathname === item.href)

  return (
    <main className="app-shell">
      <header className="topbar">
        <Link href="/" className="brand" aria-label="Trackzy Home">
          <TrackzyLogo variant="wordmark" height={31} responsive />
        </Link>
        <nav className="nav-pills" aria-label="Main navigation">
          {TOP_NAV_PRIMARY.map((item) => (
            <Link key={item.href} href={item.href} className={`nav-item ${pathname === item.href ? 'selected' : ''}`}>
              {icon(item.icon)}
              <span>{item.label}</span>
            </Link>
          ))}
          <div className="nav-more-wrap" ref={moreMenuRef}>
            <button
              type="button"
              className={`nav-item ${isMoreActive ? 'selected' : ''}`}
              aria-haspopup="menu"
              aria-expanded={moreMenuOpen}
              onClick={() => {
                setMoreMenuOpen((prev) => !prev)
                setTopMenuOpen(false)
              }}
            >
              {icon('apps')}
              <span>More</span>
              {icon('expand_more')}
            </button>
            {moreMenuOpen && (
              <div className="nav-more-menu" role="menu" aria-label="Workspace tools">
                {MORE_WORKSPACE_NAV.map((item) => (
                  <Link
                    key={item.href}
                    role="menuitem"
                    href={item.href}
                    className={pathname === item.href ? 'nav-more-active' : ''}
                    onClick={() => setMoreMenuOpen(false)}
                  >
                    {icon(item.icon)}
                    <span>{item.label}</span>
                  </Link>
                ))}
                {isAdmin && (
                  <Link role="menuitem" href="/admin" onClick={() => setMoreMenuOpen(false)}>
                    {icon('admin_panel_settings')}
                    <span>Admin portal</span>
                  </Link>
                )}
              </div>
            )}
          </div>
        </nav>
        <div className="top-actions">
          <Link href="/notifications" className="notif-icon-btn" aria-label="Notifications" title="Notifications">
            {icon('notifications')}
            {(user.unreadNotifications ?? 0) > 0 && (
              <span className="notif-icon-dot">{user.unreadNotifications}</span>
            )}
          </Link>
          <span className="streak-pill" title="Current field streak">
            {icon('local_fire_department')} <strong>{user.streakDays}-day streak</strong>
          </span>
          {isDashboard && dateLabel && (
            <span className="date-chip">
              {icon('calendar_today')}
              <span>{dateLabel}</span>
            </span>
          )}
          <div className="profile-menu-wrap" ref={topMenuRef}>
            <button
              type="button"
              className="avatar"
              aria-label="Open account menu"
              aria-haspopup="menu"
              aria-expanded={topMenuOpen}
              onClick={() => {
                setTopMenuOpen((prev) => !prev)
                setMoreMenuOpen(false)
              }}
            >
              {profileInitials}
            </button>
            {topMenuOpen && (
              <div className="profile-menu" role="menu" aria-label="User menu">
                <strong>{user.name}</strong>
                <span>{user.role === 'SUPER_ADMIN' ? 'Super Admin' : user.role === 'SUB_ADMIN' ? 'Sub Admin' : 'Field Rep'}</span>
                <p>
                  {user.planName ? `${user.planName} · ` : ''}
                  {user.subscriptionStatus === 'TRIAL'
                    ? `Trial: ${user.daysRemaining}d left`
                    : `Plan: ${user.subscriptionStatus.toLowerCase()}`}
                </p>
                <div className="profile-menu-items">
                  <Link role="menuitem" href="/profile" onClick={() => setTopMenuOpen(false)}>
                    {icon('person')} Profile
                  </Link>
                  <Link role="menuitem" href="/settings" onClick={() => setTopMenuOpen(false)}>
                    {icon('settings')} Settings
                  </Link>
                  <Link role="menuitem" href="/billing" onClick={() => setTopMenuOpen(false)}>
                    {icon('receipt_long')} Billing &amp; Invoices
                  </Link>
                  <Link role="menuitem" href="/profile?tab=password" onClick={() => setTopMenuOpen(false)}>
                    {icon('key')} Change Password
                  </Link>
                  {isAdmin && (
                    <Link role="menuitem" href="/admin" onClick={() => setTopMenuOpen(false)}>
                      {icon('admin_panel_settings')} Admin portal
                    </Link>
                  )}
                  <button type="button" role="menuitem" className="logout-action" disabled={loggingOut} onClick={handleLogout}>
                    {icon('logout')} {loggingOut ? 'Logging out…' : 'Logout'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </header>
      <div className="workspace">
        <section className="content">
          {impersonating && (
            <div className="subscription-notice" role="status" style={{ justifyContent: 'space-between' }}>
              <span>{icon('admin_panel_settings')} Support Impersonation Mode: viewing as {user.name} ({user.email})</span>
              <form action="/api/admin/impersonate/stop" method="POST">
                <button type="submit" className="map-button" style={{ flex: 'none' }}>Exit Impersonation</button>
              </form>
            </div>
          )}
          <div className="mobile-heading">
            <span>{isDashboard && dateLabel ? `Trackzy · ${dateLabel}` : title}</span>
            <span className="online-status">
              <i /> Online
            </span>
          </div>
          <div className="page-heading">
            <div>
              <div className="eyebrow">
                {eyebrow}
                {isDashboard && dateLabel ? (
                  <>
                    {' '}
                    <span>·</span> {dateLabel.toUpperCase()}
                  </>
                ) : null}
              </div>
              <h1>{title}</h1>
              {subtitle && <p>{subtitle}</p>}
            </div>
          </div>
          <div className="page-main-body">{children}</div>
          <footer className="page-footer">
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <span className="dark-brand-pill">
                <TrackzyLogo variant="wordmark-dark" height={18} />
              </span>
              <span>Field operations, accounted for.</span>
            </span>
            <span>
              {icon('verified_user')} Secure workspace <span className="footer-dot">·</span> v2.5.0
            </span>
          </footer>
        </section>
      </div>
      <nav className="mobile-bottom-nav" aria-label="Mobile navigation">
        {MOBILE_BOTTOM_NAV.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className={`mobile-bottom-item ${pathname === item.href ? 'mobile-bottom-active' : ''}`}
          >
            {icon(item.icon)}
            <span>{item.label}</span>
          </Link>
        ))}
      </nav>
    </main>
  )
}
