import { ImapFlow } from 'imapflow'
import { simpleParser } from 'mailparser'

export type InboxMessage = {
  uid: number
  from: string
  subject: string
  receivedAt: string
  preview: string
  unread: boolean
}

export type InboxResult =
  | { status: 'ok'; messages: InboxMessage[] }
  | { status: 'not_configured' }
  | { status: 'error' }

const MESSAGE_LIMIT = 25
const PREVIEW_LENGTH = 240
const GMAIL_IMAP_HOST = 'imap.gmail.com'

function readMailCredentials(): { user: string; pass: string } | null {
  const user = process.env.SMTP_USER
  const pass = process.env.SMTP_PASS
  if (!user || !pass) return null
  return { user, pass }
}

function formatSender(envelope: { from?: { name?: string; address?: string }[] } | undefined): string {
  const sender = envelope?.from?.[0]
  if (!sender) return 'Unknown sender'
  if (sender.name && sender.address) return `${sender.name} <${sender.address}>`
  return sender.address ?? sender.name ?? 'Unknown sender'
}

async function buildPreview(source: Buffer | undefined): Promise<string> {
  if (!source) return ''
  const parsed = await simpleParser(source)
  return (parsed.text ?? '').replace(/\s+/g, ' ').trim().slice(0, PREVIEW_LENGTH)
}

export async function getRecentInbox(): Promise<InboxResult> {
  const credentials = readMailCredentials()
  if (!credentials) return { status: 'not_configured' }

  const client = new ImapFlow({
    host: process.env.IMAP_HOST || GMAIL_IMAP_HOST,
    port: 993,
    secure: true,
    auth: credentials,
    logger: false,
  })

  try {
    await client.connect()
    const lock = await client.getMailboxLock('INBOX')
    try {
      const total = client.mailbox && client.mailbox.exists ? client.mailbox.exists : 0
      if (total === 0) return { status: 'ok', messages: [] }

      const firstSequence = Math.max(1, total - MESSAGE_LIMIT + 1)
      const messages: InboxMessage[] = []

      for await (const message of client.fetch(`${firstSequence}:*`, {
        uid: true,
        envelope: true,
        flags: true,
        internalDate: true,
        source: true,
      })) {
        messages.push({
          uid: message.uid,
          from: formatSender(message.envelope),
          subject: message.envelope?.subject || '(no subject)',
          receivedAt: (message.internalDate ? new Date(message.internalDate) : new Date()).toISOString(),
          preview: await buildPreview(message.source),
          unread: !message.flags?.has('\\Seen'),
        })
      }

      return { status: 'ok', messages: messages.reverse() }
    } finally {
      lock.release()
    }
  } catch (error) {
    console.error('Inbox read failed:', error instanceof Error ? error.message : error)
    return { status: 'error' }
  } finally {
    await client.logout().catch(() => undefined)
  }
}
