'use client'

import { useEffect, useRef, useState, type ReactNode } from 'react'
import { signOutAction } from '@/app/actions/auth'
import { LogoutButton } from '@/components/logout-button'

type AccountMenuProps = {
  name: string
  roleLabel: string
  planLabel: string
  placement: 'below' | 'above'
  triggerClassName: string
  triggerLabel: string
  onNavigate: (section: string) => void
  children: ReactNode
}

export function AccountMenu({ name, roleLabel, planLabel, placement, triggerClassName, triggerLabel, onNavigate, children }: AccountMenuProps) {
  const [open, setOpen] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const closeOnOutsidePointer = (event: PointerEvent) => {
      if (!wrapRef.current?.contains(event.target as Node)) setOpen(false)
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', closeOnOutsidePointer)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeOnOutsidePointer)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [open])

  function navigate(section: string) {
    setOpen(false)
    onNavigate(section)
  }

  return <div className="account-menu" ref={wrapRef}>
    <button type="button" className={triggerClassName} aria-label={triggerLabel} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((value) => !value)}>{children}</button>
    {open && <div className={`account-menu-panel account-menu-${placement}`} role="menu" aria-label="Account menu">
      <div className="account-menu-identity"><strong>{name}</strong><span>{roleLabel}</span><p>{planLabel}</p></div>
      <button type="button" role="menuitem" className="menu-item" onClick={() => navigate('Profile')}><span className="material-symbols-outlined" aria-hidden="true">person</span>Profile</button>
      <button type="button" role="menuitem" className="menu-item" onClick={() => navigate('Profile')}><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="4" y="11" width="16" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>Change password</button>
      <form action={signOutAction}><LogoutButton /></form>
    </div>}
  </div>
}
