'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { TrackzyLogo } from '@/components/trackzy-logo'

export type AdminShellActor = {
  id: string
  name: string
  email: string
  role: 'SUPER_ADMIN' | 'SUB_ADMIN'
  permissions: string[]
}

const icon = (name: string) => (
  <span aria-hidden="true" className="material-symbols-outlined">
    {name}
  </span>
)

const ADMIN_NAV = [
  { href: '/admin', label: 'Dashboard', icon: 'space_dashboard', perm: 'dashboard.view' },
  { href: '/admin/users', label: 'Users & Deleted', icon: 'groups', perm: 'users.view' },
  { href: '/admin/plans', label: 'Plans & Trial', icon: 'workspace_premium', perm: 'plans.manage' },
  { href: '/admin/coupons', label: 'Coupons', icon: 'confirmation_number', perm: 'coupons.manage' },
  { href: '/admin/payments', label: 'Payments & Invoices', icon: 'payments', perm: 'payments.view' },
  { href: '/admin/usage', label: 'Usage & Excel Monitor', icon: 'data_usage', perm: 'usage.view' },
  { href: '/admin/reports', label: 'Platform Reports', icon: 'bar_chart', perm: 'reports.view' },
  { href: '/admin/communications', label: 'Announcements & Mail', icon: 'campaign', perm: 'announcements.manage' },
  { href: '/admin/support', label: 'Support Inbox', icon: 'support_agent', perm: 'support.manage' },
  { href: '/admin/inbox', label: 'Mail Inbox', icon: 'mail', perm: 'support.manage' },
  { href: '/admin/audit', label: 'Audit & System Health', icon: 'monitor_heart', perm: 'audit.view' },
  { href: '/admin/sub-admins', label: 'Sub-Admins', icon: 'admin_panel_settings', perm: 'subadmins.manage' },
  { href: '/admin/settings', label: 'Settings', icon: 'settings', perm: 'settings.manage' },
  { href: '/admin/profile', label: 'My Profile', icon: 'person', perm: null },
]

export default function AdminShell({
  actor,
  title,
  subtitle,
  children,
}: {
  actor: AdminShellActor
  title: string
  subtitle?: string
  children: React.ReactNode
}) {
  const pathname = usePathname()
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [topMenuOpen, setTopMenuOpen] = useState(false)
  const [sideMenuOpen, setSideMenuOpen] = useState(false)
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false)
  const mobileMoreRef = useRef<HTMLDivElement>(null)
  const [loggingOut, setLoggingOut] = useState(false)
  const logoutLockRef = useRef(false)
  const topMenuRef = useRef<HTMLDivElement>(null)
  const sideMenuRef = useRef<HTMLDivElement>(null)

  const canSee = (perm: string | null) =>
    perm === null || actor.role === 'SUPER_ADMIN' || actor.permissions.includes(perm)

  const visibleNav = ADMIN_NAV.filter((item) => canSee(item.perm))

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem('tz_admin_sidebar_collapsed')
      if (saved === '1') setSidebarCollapsed(true)
    } catch {
      // ignore
    }
  }, [])

  useEffect(() => {
    setMobileMoreOpen(false)
    setTopMenuOpen(false)
    setSideMenuOpen(false)
  }, [pathname])

  useEffect(() => {
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) window.location.reload()
    }
    window.addEventListener('pageshow', onPageShow)
    return () => window.removeEventListener('pageshow', onPageShow)
  }, [])

  useEffect(() => {
    if (!topMenuOpen && !sideMenuOpen) return
    const onDown = (e: MouseEvent | TouchEvent) => {
      const node = e.target as Node | null
      if (topMenuOpen && topMenuRef.current && node && !topMenuRef.current.contains(node)) setTopMenuOpen(false)
      if (sideMenuOpen && sideMenuRef.current && node && !sideMenuRef.current.contains(node)) setSideMenuOpen(false)
    }
    const onEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setTopMenuOpen(false)
        setSideMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('touchstart', onDown)
    document.addEventListener('keydown', onEsc)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('touchstart', onDown)
      document.removeEventListener('keydown', onEsc)
    }
  }, [topMenuOpen, sideMenuOpen])

  useEffect(() => {
    if (!mobileMoreOpen) return
    const outside = (e: PointerEvent) => { if (!mobileMoreRef.current?.contains(e.target as Node)) setMobileMoreOpen(false) }
    const escape = (e: KeyboardEvent) => { if (e.key === 'Escape') setMobileMoreOpen(false) }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape) }
  }, [mobileMoreOpen])
  const primaryMobile = visibleNav.filter(item => ['/admin','/admin/users','/admin/payments'].includes(item.href))
  const extraMobile = visibleNav.filter(item => !primaryMobile.includes(item))

  function toggleSidebar() {
    setSidebarCollapsed((prev) => {
      const next = !prev
      try {
        window.localStorage.setItem('tz_admin_sidebar_collapsed', next ? '1' : '0')
      } catch {
        // ignore
      }
      return next
    })
  }

  async function handleLogout() {
    if (logoutLockRef.current || loggingOut) return
    logoutLockRef.current = true
    setLoggingOut(true)
    try {
      await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin', redirect: 'manual' })
    } catch {
      // ignore
    }
    window.location.replace('/sign-in?loggedOut=1')
  }

  const initials = actor.name
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()

  return (
    <main className="app-shell admin-app-shell">
      <header className="topbar">
        <Link href={visibleNav[0]?.href || '/admin/profile'} className="brand" aria-label="TrackzySoft Admin Console">
          <TrackzyLogo variant="wordmark" height={31} responsive />
          <span className="pro-badge">ADMIN</span>
        </Link>
        <div className="admin-top-label">
          {icon('verified_user')} {actor.role === 'SUPER_ADMIN' ? 'SUPER ADMIN PLATFORM' : 'SUB-ADMIN PORTAL'}
        </div>
        <div className="top-actions">
          <div className="profile-menu-wrap" ref={topMenuRef}>
            <button
              type="button"
              className="avatar"
              aria-label="Open admin account menu"
              aria-haspopup="menu"
              aria-expanded={topMenuOpen}
              onClick={() => {
                setTopMenuOpen((v) => !v)
                setSideMenuOpen(false)
              }}
            >
              {initials}
            </button>
            {topMenuOpen && (
              <div className="profile-menu" role="menu">
                <strong>{actor.name}</strong>
                <span>{actor.role === 'SUPER_ADMIN' ? 'Super Admin' : 'Sub-Admin'}</span>
                <p>{actor.email}</p>
                <div className="profile-menu-items">
                  <Link role="menuitem" href="/admin/profile" onClick={() => setTopMenuOpen(false)}>
                    {icon('person')} Profile
                  </Link>
                  <Link role="menuitem" href="/admin/profile?tab=password#change-password" onClick={() => setTopMenuOpen(false)}>
                    {icon('key')} Change Password
                  </Link>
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
        <aside
          className={`sidebar admin-sidebar ${sidebarCollapsed ? 'sidebar-collapsed' : ''}`}
          aria-label="Admin navigation"
        >
          <div className="sidebar-top-control">
            {!sidebarCollapsed && <span className="workspace-label" style={{ marginBottom: 0, padding: 0 }}>PLATFORM MENU</span>}
            <button
              type="button"
              className="sidebar-collapse-btn"
              aria-label={sidebarCollapsed ? 'Expand admin sidebar' : 'Collapse admin sidebar'}
              title={sidebarCollapsed ? 'Expand navigation' : 'Collapse navigation'}
              onClick={toggleSidebar}
            >
              {icon(sidebarCollapsed ? 'chevron_right' : 'chevron_left')}
            </button>
          </div>
          {visibleNav.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              data-tooltip={item.label}
              aria-label={item.label}
              className={`side-link ${pathname === item.href ? 'side-active' : ''}`}
            >
              {icon(item.icon)}
              <span className="side-link-text">{item.label}</span>
            </Link>
          ))}
          <div className="side-bottom">
            <div className="account-row-wrap" ref={sideMenuRef}>
              <div className="account-row">
                <div className="avatar small" title={actor.name}>{initials}</div>
                {!sidebarCollapsed && (
                  <>
                    <div className="account-copy">
                      <strong>{actor.name}</strong>
                      <span>{actor.role === 'SUPER_ADMIN' ? 'Super Admin' : 'Sub-Admin'}</span>
                    </div>
                    <button
                      type="button"
                      className="account-more-btn"
                      aria-label="Open sidebar account menu"
                      aria-haspopup="menu"
                      aria-expanded={sideMenuOpen}
                      onClick={() => {
                        setSideMenuOpen((v) => !v)
                        setTopMenuOpen(false)
                      }}
                    >
                      {icon('more_horiz')}
                    </button>
                  </>
                )}
              </div>
              {sideMenuOpen && (
                <div className="profile-menu sidebar-profile-menu" role="menu">
                  <strong>{actor.name}</strong>
                  <span>{actor.email}</span>
                  <div className="profile-menu-items">
                    <Link role="menuitem" href="/admin/profile" onClick={() => setSideMenuOpen(false)}>
                      {icon('person')} Profile
                    </Link>
                    <Link role="menuitem" href="/admin/profile?tab=password#change-password" onClick={() => setSideMenuOpen(false)}>
                      {icon('key')} Change Password
                    </Link>
                    <button type="button" role="menuitem" className="logout-action" disabled={loggingOut} onClick={handleLogout}>
                      {icon('logout')} {loggingOut ? 'Logging out…' : 'Logout'}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </aside>
        <section className="content">
          <div className="page-heading">
            <div>
              <div className="eyebrow">PLATFORM CONSOLE</div>
              <h1>{title}</h1>
              {subtitle && <p>{subtitle}</p>}
            </div>
            <span className="online-status">
              <i /> System online
            </span>
          </div>
          <div className="page-main-body">{children}</div>
          <footer className="page-footer">
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <span className="dark-brand-pill">
                <TrackzyLogo variant="wordmark-dark" height={18} />
              </span>
              <span>Platform Governance Console</span>
            </span>
            <span>
              {icon('verified_user')} Audit-logged admin session <span className="footer-dot">·</span> v2.5.0
            </span>
          </footer>
        </section>
      </div>
      <nav className="mobile-bottom-nav admin-bottom-nav" aria-label="Mobile admin navigation">
        {primaryMobile.map(item => <Link key={item.href} href={item.href} onClick={() => setMobileMoreOpen(false)} aria-current={pathname === item.href ? 'page' : undefined} className={`mobile-bottom-item ${pathname === item.href ? 'mobile-bottom-active' : ''}`}>{icon(item.icon)}<span>{item.href === '/admin/users' ? 'Users' : item.href === '/admin/payments' ? 'Payments' : 'Dashboard'}</span></Link>)}
        {extraMobile.length > 0 && (
          <div className="admin-mobile-more" ref={mobileMoreRef}>
            <button
              type="button"
              className={`mobile-bottom-item ${extraMobile.some((item) => item.href === pathname) ? 'mobile-bottom-active' : ''}`}
              aria-label="More admin tools"
              aria-expanded={mobileMoreOpen}
              aria-haspopup="menu"
              aria-controls="admin-mobile-more-menu"
              onClick={() => setMobileMoreOpen((v) => !v)}
            >
              {icon('more_horiz')}
              <span>More</span>
            </button>
            {mobileMoreOpen && (
              <div id="admin-mobile-more-menu" className="nav-more-menu" role="menu" aria-label="Additional admin sections">
                {extraMobile.map((item) => (
                  <Link
                    key={item.href}
                    role="menuitem"
                    href={item.href}
                    aria-current={pathname === item.href ? 'page' : undefined}
                    onClick={() => setMobileMoreOpen(false)}
                  >
                    {icon(item.icon)}
                    <span>{item.label}</span>
                  </Link>
                ))}
                <div className="nav-more-divider" role="separator" />
                <button
                  type="button"
                  role="menuitem"
                  className="logout-action"
                  disabled={loggingOut}
                  onClick={handleLogout}
                >
                  {icon('logout')}
                  <span>{loggingOut ? 'Logging out…' : 'Logout'}</span>
                </button>
              </div>
            )}
          </div>
        )}
      </nav>
    </main>
  )
}
