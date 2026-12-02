'use client'

import { useFormStatus } from 'react-dom'

export function LogoutButton() {
  const { pending } = useFormStatus()
  return <button type="submit" role="menuitem" className="menu-item menu-item-danger" disabled={pending} aria-busy={pending}>
    <span className="material-symbols-outlined" aria-hidden="true">logout</span>
    {pending ? 'Signing out…' : 'Log out'}
  </button>
}
