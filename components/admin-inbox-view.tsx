import type { InboxResult } from '@/lib/inbox'

type AdminInboxViewProps = {
  inbox: InboxResult
}

const STATUS_MESSAGES = {
  not_configured: 'Mail is not configured. Add the SMTP settings to the project variables to read the inbox.',
  error: 'The mailbox could not be read right now. Check the mail settings and try again.',
} as const

function formatReceivedAt(isoDate: string): string {
  return new Date(isoDate).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })
}

export default function AdminInboxView({ inbox }: AdminInboxViewProps) {
  if (inbox.status !== 'ok') {
    return (
      <section className="rounded-lg border border-border bg-card p-6">
        <p className="text-sm text-muted-foreground">{STATUS_MESSAGES[inbox.status]}</p>
      </section>
    )
  }

  if (inbox.messages.length === 0) {
    return (
      <section className="rounded-lg border border-border bg-card p-6">
        <p className="text-sm text-muted-foreground">No messages in the inbox.</p>
      </section>
    )
  }

  return (
    <section aria-label="Recent messages" className="rounded-lg border border-border bg-card">
      <ul className="divide-y divide-border">
        {inbox.messages.map((message) => (
          <li key={message.uid} className="flex flex-col gap-2 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-medium text-foreground">{message.from}</p>
              <div className="flex items-center gap-2">
                {message.unread ? (
                  <span className="rounded-full bg-primary px-2 py-0.5 text-xs font-medium text-primary-foreground">
                    Unread
                  </span>
                ) : null}
                <time dateTime={message.receivedAt} className="text-xs text-muted-foreground">
                  {formatReceivedAt(message.receivedAt)}
                </time>
              </div>
            </div>
            <h2 className="text-base font-semibold text-foreground">{message.subject}</h2>
            {message.preview ? (
              <p className="text-sm leading-relaxed text-muted-foreground">{message.preview}</p>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  )
}
