'use client'

import Link from 'next/link'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { markAllNotificationsRead, markNotificationRead } from '@/app/actions/user-pages'
import { DataPagination, showToast } from '@/components/ui-feedback'

type NotifItem = {
  id: string
  title: string
  body: string
  category: string
  linkUrl: string | null
  isRead: boolean
  createdAt: string
}

const icon = (name: string) => (
  <span aria-hidden="true" className="material-symbols-outlined">
    {name}
  </span>
)

export default function NotificationsView({ items }: { items: NotifItem[] }) {
  const router = useRouter()
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(5)
  const unreadCount = items.filter((i) => !i.isRead).length
  const pageCount = Math.max(1, Math.ceil(items.length / pageSize))
  const safePage = Math.min(page, pageCount)
  const pagedItems = items.slice((safePage - 1) * pageSize, safePage * pageSize)

  return (
    <section className="section-card">
      <div className="section-card-head">
        <div>
          <h2>Inbox ({unreadCount} unread)</h2>
          <p>Announcements, reminders, plan alerts, and support updates.</p>
        </div>
        {unreadCount > 0 && (
          <button
            type="button"
            className="notif-mark-all-btn"
            onClick={async () => {
              await markAllNotificationsRead()
              showToast({ type: 'success', title: 'Inbox Cleared', message: 'All notifications marked as read.' })
              router.refresh()
            }}
          >
            {icon('done_all')} Mark all read
          </button>
        )}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
        {pagedItems.map((n) => (
          <div key={n.id} className={`notif-card ${n.isRead ? 'notif-read' : 'notif-unread'}`}>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div className="notif-card-title-row">
                <span className="pro-badge">{n.category}</span>
                <strong style={{ overflowWrap: 'anywhere' }}>{n.title}</strong>
                {!n.isRead && <span className="status-chip status-live">Unread</span>}
              </div>
              <p style={{ margin: '6px 0 0', fontSize: '12px', color: '#405A53', overflowWrap: 'anywhere' }}>{n.body}</p>
              <small style={{ color: '#87948F', fontSize: '10px' }}>{n.createdAt.slice(0, 16).replace('T', ' ')}</small>
            </div>
            <div className="notif-card-actions">
              {n.linkUrl && <Link href={n.linkUrl} className="map-button" style={{ flex: 'none' }}>Open</Link>}
              {!n.isRead && (
                <button
                  type="button"
                  className="map-button"
                  style={{ flex: 'none' }}
                  onClick={async () => {
                    await markNotificationRead(n.id)
                    router.refresh()
                  }}
                >
                  Mark read
                </button>
              )}
            </div>
          </div>
        ))}
        {items.length === 0 && <p className="empty-row">No notifications yet.</p>}
      </div>
      {items.length > 0 && (
        <DataPagination
          totalItems={items.length}
          page={safePage}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
          label="notifications"
        />
      )}
    </section>
  )
}
