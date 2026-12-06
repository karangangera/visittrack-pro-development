'use client'

import React, { Suspense, forwardRef, useCallback, useEffect, useRef, useState } from 'react'
import { usePathname, useSearchParams } from 'next/navigation'
import { TrackzyLogo } from '@/components/trackzy-logo'

type ToastItem = {
  id: number
  type: 'success' | 'error' | 'info'
  title: string
  message: string
}

export function showToast(toast: { type: 'success' | 'error' | 'info'; title?: string; message: string }) {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new CustomEvent('trackzy:toast', { detail: toast }))
}

export function setGlobalLoading(active: boolean) {
  if (typeof window === 'undefined') return
  window.dispatchEvent(new CustomEvent('trackzy:loading', { detail: { active } }))
}

export const PasswordInput = forwardRef<
  HTMLInputElement,
  Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type'>
>(function PasswordInput({ className = '', ...props }, ref) {
  const [visible, setVisible] = useState(false)
  return (
    <div className="password-field-wrap">
      <input
        {...props}
        ref={ref}
        type={visible ? 'text' : 'password'}
        className={className ? `${className} password-field-input` : 'password-field-input'}
      />
      <button
        type="button"
        className="password-toggle-btn"
        aria-label={visible ? 'Hide password' : 'Show password'}
        title={visible ? 'Hide password' : 'Show password'}
        tabIndex={-1}
        onClick={() => setVisible((v) => !v)}
      >
        <span aria-hidden="true" className="material-symbols-outlined">
          {visible ? 'visibility_off' : 'visibility'}
        </span>
      </button>
    </div>
  )
})

export function DataPagination({
  totalItems,
  page,
  pageSize,
  onPageChange,
  onPageSizeChange,
  label = 'entries',
}: {
  totalItems: number
  page: number
  pageSize: number
  onPageChange: (nextPage: number) => void
  onPageSizeChange: (nextSize: number) => void
  label?: string
}) {
  const safeSize = [5, 10, 50, 100].includes(pageSize) ? pageSize : 5
  const pageCount = Math.max(1, Math.ceil(totalItems / safeSize))
  const safePage = Math.min(Math.max(1, page), pageCount)
  const start = totalItems === 0 ? 0 : (safePage - 1) * safeSize + 1
  const end = Math.min(totalItems, safePage * safeSize)

  const pageNumbers: number[] = []
  const winStart = Math.max(1, safePage - 2)
  const winEnd = Math.min(pageCount, winStart + 4)
  for (let p = Math.max(1, winEnd - 4); p <= winEnd; p += 1) {
    pageNumbers.push(p)
  }

  return (
    <div className="pagination data-pagination">
      <label>
        Rows per page
        <select
          aria-label={`Rows per page for ${label}`}
          value={safeSize}
          onChange={(e) => {
            onPageSizeChange(Number(e.target.value))
            onPageChange(1)
          }}
        >
          <option value={5}>5</option>
          <option value={10}>10</option>
          <option value={50}>50</option>
          <option value={100}>100</option>
        </select>
      </label>
      <span className="numeric pagination-range">
        {totalItems > 0 ? `Showing ${start}–${end} of ${totalItems} ${label}` : `No ${label}`}
      </span>
      <div className="pagination-controls">
        <button type="button" disabled={safePage <= 1} onClick={() => onPageChange(safePage - 1)}>
          Prev
        </button>
        {pageNumbers.map((num) => (
          <button
            type="button"
            key={num}
            className={num === safePage ? 'page-num-active' : ''}
            onClick={() => onPageChange(num)}
          >
            {num}
          </button>
        ))}
        <button type="button" disabled={safePage >= pageCount} onClick={() => onPageChange(safePage + 1)}>
          Next
        </button>
      </div>
    </div>
  )
}

function GlobalRouteWatcher({ onRouteSettled }: { onRouteSettled: () => void }) {
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const searchKey = searchParams?.toString() ?? ''

  useEffect(() => {
    onRouteSettled()
  }, [pathname, searchKey, onRouteSettled])

  return null
}

export function GlobalUiProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([])
  const [loading, setLoading] = useState(false)
  const nextIdRef = useRef(1)
  const recentToastRef = useRef<{ key: string; at: number }>({ key: '', at: 0 })
  const loadingTimeoutRef = useRef<number | null>(null)

  const addToast = useCallback((detail: { type?: 'success' | 'error' | 'info'; title?: string; message?: string }) => {
    const msg = String(detail?.message || '').trim()
    if (!msg) return
    const type = detail.type ?? 'info'
    const key = `${type}:${msg}`
    const now = Date.now()
    if (recentToastRef.current.key === key && now - recentToastRef.current.at < 1800) return
    recentToastRef.current = { key, at: now }

    const id = nextIdRef.current++
    const title = detail.title || (type === 'success' ? 'Success' : type === 'error' ? 'Error' : 'Notice')
    setToasts((cur) => [...cur.slice(-3), { id, type, title, message: msg }])
    window.setTimeout(() => {
      setToasts((cur) => cur.filter((t) => t.id !== id))
    }, 4600)
  }, [])

  const stopLoading = useCallback(() => {
    if (loadingTimeoutRef.current) {
      window.clearTimeout(loadingTimeoutRef.current)
      loadingTimeoutRef.current = null
    }
    setLoading(false)
  }, [])

  useEffect(() => {
    const onToast = (e: Event) => {
      const ce = e as CustomEvent<{ type?: 'success' | 'error' | 'info'; title?: string; message?: string }>
      addToast(ce.detail)
    }
    const onLoading = (e: Event) => {
      const ce = e as CustomEvent<{ active?: boolean }>
      if (ce.detail?.active) {
        setLoading(true)
      } else {
        stopLoading()
      }
    }
    window.addEventListener('trackzy:toast', onToast)
    window.addEventListener('trackzy:loading', onLoading)
    return () => {
      window.removeEventListener('trackzy:toast', onToast)
      window.removeEventListener('trackzy:loading', onLoading)
    }
  }, [addToast, stopLoading])

  // Bridge inline .auth-success / .action-error / .auth-error banners to top-right SweetAlert toast stack
  useEffect(() => {
    const inspectNode = (el: Element) => {
      if (!(el instanceof HTMLElement)) return
      const isSuccess = el.classList.contains('auth-success')
      const isError = el.classList.contains('action-error') || el.classList.contains('auth-error')
      if (!isSuccess && !isError) return
      if (el.dataset.swalShown === '1') return
      el.dataset.swalShown = '1'
      const clone = el.cloneNode(true) as HTMLElement
      clone.querySelectorAll('.material-symbols-outlined, [aria-hidden="true"]').forEach((node) => node.remove())
      const text = (clone.textContent || '').replace(/\s+/g, ' ').trim()
      if (text.length >= 3) {
        addToast({
          type: isSuccess ? 'success' : 'error',
          title: isSuccess ? 'Completed' : 'Action Notice',
          message: text,
        })
      }
    }

    const observer = new MutationObserver((mutations) => {
      for (const m of mutations) {
        m.addedNodes.forEach((node) => {
          if (node instanceof Element) {
            inspectNode(node)
            node.querySelectorAll('.auth-success, .action-error, .auth-error').forEach(inspectNode)
          }
        })
      }
    })
    observer.observe(document.body, { childList: true, subtree: true })
    return () => observer.disconnect()
  }, [addToast])

  // Global full-page loader on internal route clicks
  useEffect(() => {
    const onDocClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
        return
      }
      const target = event.target as HTMLElement | null
      const anchor = target?.closest('a')
      if (!anchor) return
      if (anchor.hasAttribute('download') || anchor.target === '_blank') return
      const rawHref = anchor.getAttribute('href')
      if (!rawHref || rawHref.startsWith('#') || rawHref.startsWith('mailto:') || rawHref.startsWith('tel:')) return
      try {
        const dest = new URL(anchor.href, window.location.href)
        if (dest.origin !== window.location.origin) return
        if (dest.pathname.startsWith('/api/')) return
        // Public marketing navigation should keep the current page visible.
        if (anchor.closest('.landing-shell') || ['/about', '/features', '/pricing', '/visit-management', '/excel-converter'].includes(dest.pathname.replace(/\/$/, ''))) {
          stopLoading()
          return
        }
        if (dest.pathname === window.location.pathname && dest.search === window.location.search) return
        setLoading(true)
        if (loadingTimeoutRef.current) window.clearTimeout(loadingTimeoutRef.current)
        loadingTimeoutRef.current = window.setTimeout(() => setLoading(false), 8000)
      } catch {
        // ignore invalid href
      }
    }
    document.addEventListener('click', onDocClick, true)
    return () => document.removeEventListener('click', onDocClick, true)
  }, [stopLoading])

  return (
    <>
      <Suspense fallback={null}>
        <GlobalRouteWatcher onRouteSettled={stopLoading} />
      </Suspense>
      {children}

      {loading && (
        <div className="global-full-loader" role="status" aria-live="polite" aria-label="Loading page">
          <div className="route-loading-bar" />
          <div className="global-loader-box">
            <div className="global-loader-orbit">
              <TrackzyLogo variant="symbol" height={28} />
              <span className="global-loader-ring" aria-hidden="true" />
            </div>
            <strong>TrackzySoft</strong>
            <span>Loading workspace…</span>
          </div>
        </div>
      )}

      {toasts.length > 0 && (
        <div className="swal-toast-stack" role="region" aria-label="Notifications and alerts">
          {toasts.map((t) => (
            <div key={t.id} className={`swal-toast swal-toast-${t.type}`} role="alert">
              <div className="swal-toast-icon">
                <span aria-hidden="true" className="material-symbols-outlined">
                  {t.type === 'success' ? 'check_circle' : t.type === 'error' ? 'error' : 'info'}
                </span>
              </div>
              <div className="swal-toast-body">
                <strong>{t.title}</strong>
                <p>{t.message}</p>
              </div>
              <button
                type="button"
                className="swal-toast-close"
                aria-label="Close alert"
                onClick={() => setToasts((cur) => cur.filter((x) => x.id !== t.id))}
              >
                <span aria-hidden="true" className="material-symbols-outlined">close</span>
              </button>
              <span className="swal-toast-progress" />
            </div>
          ))}
        </div>
      )}
    </>
  )
}
