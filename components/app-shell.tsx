'use client'

import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useCallback, useEffect, useRef, useState } from 'react'
import { markAllNotificationsRead, markNotificationRead } from '@/app/actions/user-pages'
import { TrackzyLogo } from '@/components/trackzy-logo'
import { showToast } from '@/components/ui-feedback'
import { mapHrefToPageKey } from '@/lib/team-permissions'

export type ShellUser = {
  id: string
  name: string
  email: string
  role: string
  isParent?: boolean
  isTeamMember?: boolean
  allowedPages?: string[]
  streakDays: number
  subscriptionStatus: string
  daysRemaining: number
  planCode?: string
  planName?: string
  unreadNotifications?: number
}

type UnreadNotifItem = {
  id: string
  title: string
  body: string
  category: string
  linkUrl: string | null
  createdAt: string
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

const CORE_NAV = [
  { href: '/', label: 'Dashboard', icon: 'space_dashboard' },
  { href: '/companies', label: 'Companies', icon: 'domain' },
  { href: '/reports', label: 'Reports', icon: 'bar_chart' },
  { href: '/convert', label: 'Convert to Excel', icon: 'table_view' },
  { href: '/upgrade', label: 'Upgrade Plan', icon: 'workspace_premium' },
]

const WORKSPACE_NAV = [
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
  { href: '/companies', label: 'Companies', icon: 'domain' },
  { href: '/reports', label: 'Reports', icon: 'bar_chart' },
  { href: '/convert', label: 'Excel', icon: 'table_view' },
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
  const router = useRouter()
  const isDashboard = pathname === '/'

  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [topMenuOpen, setTopMenuOpen] = useState(false)
  const [sideMenuOpen, setSideMenuOpen] = useState(false)
  const [mobileMoreOpen, setMobileMoreOpen] = useState(false)
  const [notifOpen, setNotifOpen] = useState(false)
  const [unreadCount, setUnreadCount] = useState(user.unreadNotifications ?? 0)
  const [unreadItems, setUnreadItems] = useState<UnreadNotifItem[]>([])
  const [notifLoading, setNotifLoading] = useState(false)
  const [notifError, setNotifError] = useState('')
  const [markingAll, setMarkingAll] = useState(false)
  const [loggingOut, setLoggingOut] = useState(false)

  const logoutLockRef = useRef(false)
  const topMenuRef = useRef<HTMLDivElement>(null)
  const sideMenuRef = useRef<HTMLDivElement>(null)
  const notifRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    setUnreadCount(user.unreadNotifications ?? 0)
  }, [user.unreadNotifications])

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem('tz_sidebar_collapsed')
      if (saved === '1') setSidebarCollapsed(true)
    } catch {
      // ignore storage failure
    }
  }, [])

  useEffect(() => {
    setTopMenuOpen(false)
    setSideMenuOpen(false)
    setMobileMoreOpen(false)
    setNotifOpen(false)
  }, [pathname])

  useEffect(() => {
    if (typeof window === 'undefined') return
    if (window.location.search.includes('forbidden=1')) {
      showToast({
        type: 'error',
        title: 'Access Restricted',
        message: 'That page is restricted by your workspace administrator.',
      })
    }
  }, [pathname])

  // Real-time session enforcement for Team Members when Parent updates permissions
  useEffect(() => {
    if (!user.isTeamMember) return
    let active = true
    const checkSession = async () => {
      try {
        const res = await fetch('/api/auth/session-status', { cache: 'no-store', credentials: 'same-origin' })
        if (!active) return
        if (res.status === 401) {
          await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin', cache: 'no-store', redirect: 'manual' }).catch(() => {})
          window.location.replace('/sign-in?sessionExpired=permissions')
        }
      } catch {
        // ignore offline probe
      }
    }
    const timer = window.setInterval(() => void checkSession(), 15000)
    const onFocus = () => void checkSession()
    window.addEventListener('focus', onFocus)
    return () => {
      active = false
      window.clearInterval(timer)
      window.removeEventListener('focus', onFocus)
    }
  }, [user.isTeamMember])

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
    if (!mobileMoreOpen) return
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prevOverflow
    }
  }, [mobileMoreOpen])

  useEffect(() => {
    if (!topMenuOpen && !sideMenuOpen && !notifOpen && !mobileMoreOpen) return
    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      const target = event.target as Node | null
      if (topMenuOpen && topMenuRef.current && target && !topMenuRef.current.contains(target)) {
        setTopMenuOpen(false)
      }
      if (sideMenuOpen && sideMenuRef.current && target && !sideMenuRef.current.contains(target)) {
        setSideMenuOpen(false)
      }
      if (notifOpen && notifRef.current && target && !notifRef.current.contains(target)) {
        setNotifOpen(false)
      }
    }
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setTopMenuOpen(false)
        setSideMenuOpen(false)
        setNotifOpen(false)
        setMobileMoreOpen(false)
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
  }, [topMenuOpen, sideMenuOpen, notifOpen, mobileMoreOpen])

  const fetchUnreadNotifications = useCallback(async () => {
    setNotifLoading(true)
    setNotifError('')
    try {
      const res = await fetch('/api/notifications/unread', { cache: 'no-store' })
      if (!res.ok) {
        setNotifError('Could not load notifications right now.')
        return
      }
      const data = await res.json()
      setUnreadCount(Number(data.unreadCount ?? 0))
      setUnreadItems(Array.isArray(data.items) ? data.items : [])
    } catch {
      setNotifError('Network error while loading notifications.')
    } finally {
      setNotifLoading(false)
    }
  }, [])

  function openNotifPopover() {
    if (!notifOpen) {
      setNotifOpen(true)
      setTopMenuOpen(false)
      void fetchUnreadNotifications()
    }
  }

  function toggleSidebar() {
    setSidebarCollapsed((prev) => {
      const next = !prev
      try {
        window.localStorage.setItem('tz_sidebar_collapsed', next ? '1' : '0')
      } catch {
        // ignore
      }
      return next
    })
  }

  async function handleMarkAllRead() {
    if (markingAll) return
    setMarkingAll(true)
    try {
      await markAllNotificationsRead()
      setUnreadItems([])
      setUnreadCount(0)
      showToast({ type: 'success', title: 'Inbox Cleared', message: 'All notifications marked as read.' })
      router.refresh()
    } catch {
      showToast({ type: 'error', title: 'Failed', message: 'Could not mark notifications as read.' })
    } finally {
      setMarkingAll(false)
    }
  }

  async function handleLogout() {
    if (logoutLockRef.current || loggingOut) return
    logoutLockRef.current = true
    setLoggingOut(true)
    setTopMenuOpen(false)
    setSideMenuOpen(false)
    setMobileMoreOpen(false)
    try {
      await fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin', cache: 'no-store', redirect: 'manual' })
    } catch {
      // fallback redirect
    }
    window.location.replace('/sign-in?loggedOut=1')
  }

  const profileInitials = initials(user.name)
  const isAdmin = user.role === 'SUPER_ADMIN' || user.role === 'SUB_ADMIN'
  const allowedPageSet = Array.isArray(user.allowedPages) ? new Set(user.allowedPages) : null
  const canSeeHref = (href: string) => {
    if (user.isParent !== false && !user.isTeamMember) return true
    if (!allowedPageSet) return true
    const pageKey = mapHrefToPageKey(href)
    if (!pageKey) return true
    return allowedPageSet.has(pageKey)
  }
  const visibleCoreNav = CORE_NAV.filter((item) => canSeeHref(item.href))
  const visibleWorkspaceNav = WORKSPACE_NAV.filter((item) => canSeeHref(item.href))
  const visibleMobileNav = MOBILE_BOTTOM_NAV.filter((item) => canSeeHref(item.href))
  const isMoreActive = visibleWorkspaceNav.some((item) => pathname === item.href) || pathname.startsWith('/notifications')

  return (
    <main className="app-shell">
      <header className="topbar">
        <Link href="/" className="brand" aria-label="TrackzySoft Home">
          <TrackzyLogo variant="wordmark" height={31} responsive />
        </Link>
        <div className="top-actions">
          <div className="notif-popover-wrap" ref={notifRef}>
            <button
              type="button"
              className="notif-icon-btn"
              aria-label="Notifications"
              aria-haspopup="dialog"
              aria-expanded={notifOpen}
              onClick={() => {
                if (notifOpen) setNotifOpen(false)
                else openNotifPopover()
              }}
            >
              {icon('notifications')}
              {unreadCount > 0 && <span className="notif-icon-dot">{unreadCount}</span>}
            </button>
            {notifOpen && (
              <div className="notif-popover" role="dialog" aria-label="Unread notifications">
                <div className="notif-popover-head">
                  <strong>Unread ({unreadCount})</strong>
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      className="notif-mark-all-btn"
                      disabled={markingAll}
                      onClick={handleMarkAllRead}
                    >
                      {icon('done_all')} {markingAll ? 'Clearing…' : 'Mark all read'}
                    </button>
                  )}
                </div>
                <div className="notif-popover-list">
                  {notifError && (
                    <div className="notif-popover-error" role="alert">
                      <span>{notifError}</span>
                      <button type="button" className="notif-popover-retry" onClick={() => void fetchUnreadNotifications()}>
                        Retry
                      </button>
                    </div>
                  )}
                  {notifLoading && unreadItems.length === 0 ? (
                    <p className="notif-popover-empty">Loading notifications…</p>
                  ) : unreadItems.length === 0 && !notifError ? (
                    <p className="notif-popover-empty">You&apos;re all caught up! No unread alerts.</p>
                  ) : (
                    unreadItems.map((item) => (
                      <div key={item.id} className="notif-popover-item">
                        <div className="notif-popover-item-body">
                          <span className="notif-popover-cat">{item.category}</span>
                          <strong>{item.title}</strong>
                          <p>{item.body}</p>
                        </div>
                        <button
                          type="button"
                          className="notif-popover-tick"
                          title="Mark read"
                          aria-label={`Mark "${item.title}" read`}
                          onClick={async () => {
                            await markNotificationRead(item.id)
                            setUnreadItems((cur) => cur.filter((x) => x.id !== item.id))
                            setUnreadCount((c) => Math.max(0, c - 1))
                            if (item.linkUrl) {
                              setNotifOpen(false)
                              router.push(item.linkUrl)
                            }
                          }}
                        >
                          {icon('check')}
                        </button>
                      </div>
                    ))
                  )}
                </div>
                <div className="notif-popover-foot">
                  <Link href="/notifications" className="notif-view-more" onClick={() => setNotifOpen(false)}>
                    View more notifications {icon('arrow_forward')}
                  </Link>
                </div>
              </div>
            )}
          </div>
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
                setSideMenuOpen(false)
                setNotifOpen(false)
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
                  {canSeeHref('/settings') && (
                    <Link role="menuitem" href="/settings" onClick={() => setTopMenuOpen(false)}>
                      {icon('settings')} Settings
                    </Link>
                  )}
                  {canSeeHref('/billing') && (
                    <Link role="menuitem" href="/billing" onClick={() => setTopMenuOpen(false)}>
                      {icon('receipt_long')} Billing &amp; Invoices
                    </Link>
                  )}
                  <Link role="menuitem" href="/profile?tab=password#change-password" onClick={() => setTopMenuOpen(false)}>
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
        <aside className={`sidebar ${sidebarCollapsed ? 'sidebar-collapsed' : ''}`} aria-label="Primary navigation">
          <div className="sidebar-top-control">
            {!sidebarCollapsed && <span className="workspace-label" style={{ marginBottom: 0, padding: 0 }}>MAIN MENU</span>}
            <button
              type="button"
              className="sidebar-collapse-btn"
              aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              title={sidebarCollapsed ? 'Expand navigation' : 'Collapse navigation'}
              onClick={toggleSidebar}
            >
              {icon(sidebarCollapsed ? 'chevron_right' : 'chevron_left')}
            </button>
          </div>
          {visibleCoreNav.map((item) => (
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
          {!sidebarCollapsed && <div className="workspace-label" style={{ marginTop: '14px' }}>WORKSPACE</div>}
          {sidebarCollapsed && <div className="sidebar-divider" />}
          {visibleWorkspaceNav.map((item) => (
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
          {isAdmin && (
            <Link
              href="/admin"
              data-tooltip="Admin Portal"
              aria-label="Admin Portal"
              className={`side-link ${pathname.startsWith('/admin') ? 'side-active' : ''}`}
            >
              {icon('admin_panel_settings')}
              <span className="side-link-text">Admin portal</span>
            </Link>
          )}
          <div className="side-bottom">
            {!sidebarCollapsed && (
              <Link href="/upgrade" className="trial-card">
                <span className="trial-icon">{icon(user.subscriptionStatus === 'TRIAL' ? 'hourglass_top' : 'workspace_premium')}</span>
                <div>
                  <strong>{user.planName || 'Trial'}</strong>
                  <p>{user.daysRemaining} days left</p>
                </div>
                <span className="trial-arrow">{icon('chevron_right')}</span>
                <span className="trial-meter"><span style={{ width: `${Math.min(100, Math.max(8, Math.round((user.daysRemaining / 60) * 100)))}%` }} /></span>
              </Link>
            )}
            <div className="account-row-wrap" ref={sideMenuRef}>
              <div className="account-row">
                <div className="avatar small" title={user.name}>{profileInitials}</div>
                {!sidebarCollapsed && (
                  <>
                    <div className="account-copy">
                      <strong>{user.name}</strong>
                      <span>{user.role === 'SUPER_ADMIN' ? 'Super Admin' : user.role === 'SUB_ADMIN' ? 'Sub Admin' : 'Field rep'}</span>
                    </div>
                    <button
                      type="button"
                      className="account-more-btn"
                      aria-label="Open sidebar account menu"
                      aria-haspopup="menu"
                      aria-expanded={sideMenuOpen}
                      onClick={() => {
                        setSideMenuOpen((prev) => !prev)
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
                  <strong>{user.name}</strong>
                  <span>{user.email}</span>
                  <div className="profile-menu-items">
                    <Link role="menuitem" href="/profile" onClick={() => setSideMenuOpen(false)}>
                      {icon('person')} Profile
                    </Link>
                    <Link role="menuitem" href="/profile?tab=password#change-password" onClick={() => setSideMenuOpen(false)}>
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
          {impersonating && (
            <div className="subscription-notice" role="status" style={{ justifyContent: 'space-between' }}>
              <span>{icon('admin_panel_settings')} Support Impersonation Mode: viewing as {user.name} ({user.email})</span>
              <form action="/api/admin/impersonate/stop" method="POST">
                <button type="submit" className="map-button" style={{ flex: 'none' }}>Exit Impersonation</button>
              </form>
            </div>
          )}
          <div className="mobile-heading">
            <span>{isDashboard && dateLabel ? `TrackzySoft · ${dateLabel}` : title}</span>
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
        {visibleMobileNav.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            className={`mobile-bottom-item ${pathname === item.href ? 'mobile-bottom-active' : ''}`}
          >
            {icon(item.icon)}
            <span>{item.label}</span>
          </Link>
        ))}
        <button
          type="button"
          className={`mobile-bottom-item ${isMoreActive || mobileMoreOpen ? 'mobile-bottom-active' : ''}`}
          aria-expanded={mobileMoreOpen}
          onClick={() => setMobileMoreOpen((v) => !v)}
        >
          {icon('apps')}
          <span>More</span>
        </button>
      </nav>
      {mobileMoreOpen && (
        <div className="mobile-more-backdrop" onClick={() => setMobileMoreOpen(false)}>
          <div
            className="mobile-more-sheet"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label="Workspace and tools menu"
          >
            <div className="mobile-more-sheet-head">
              <strong>Workspace &amp; Tools</strong>
              <button type="button" className="modal-close" aria-label="Close menu" onClick={() => setMobileMoreOpen(false)}>
                {icon('close')}
              </button>
            </div>
            <div className="mobile-more-grid">
              {canSeeHref('/upgrade') && (
                <Link href="/upgrade" className={pathname === '/upgrade' ? 'mobile-more-active' : ''} onClick={() => setMobileMoreOpen(false)}>
                  {icon('workspace_premium')} <span>Upgrade</span>
                </Link>
              )}
              <Link href="/notifications" className={pathname === '/notifications' ? 'mobile-more-active' : ''} onClick={() => setMobileMoreOpen(false)}>
                {icon('notifications')} <span>Notifications{unreadCount > 0 ? ` (${unreadCount})` : ''}</span>
              </Link>
              {visibleWorkspaceNav.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  className={pathname === item.href ? 'mobile-more-active' : ''}
                  onClick={() => setMobileMoreOpen(false)}
                >
                  {icon(item.icon)} <span>{item.label}</span>
                </Link>
              ))}
              {isAdmin && (
                <Link href="/admin" className={pathname.startsWith('/admin') ? 'mobile-more-active' : ''} onClick={() => setMobileMoreOpen(false)}>
                  {icon('admin_panel_settings')} <span>Admin portal</span>
                </Link>
              )}
              <Link href="/profile?tab=password#change-password" onClick={() => setMobileMoreOpen(false)}>
                {icon('key')} <span>Change Password</span>
              </Link>
            </div>
            <div className="mobile-more-footer">
              <button type="button" className="mobile-more-logout" disabled={loggingOut} onClick={handleLogout}>
                {icon('logout')} {loggingOut ? 'Logging out…' : 'Logout'}
              </button>
            </div>
          </div>
        </div>
      )}
    </main>
  )
}
