import nodemailer from 'nodemailer'
import { db } from '@/lib/db'
import { emailLogs } from '@/lib/db/schema'

export type SendEmailInput = {
  to: string
  subject: string
  text: string
  html?: string
  templateKey?: string
  metadata?: Record<string, unknown>
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function formatMessageHtml(text: string): string {
  const escaped = escapeHtml(text)
  const linked = escaped.replace(
    /(https?:\/\/[^\s<]+)/g,
    '<a href="$1" style="color:#0B514B;font-weight:700;text-decoration:underline;word-break:break-all;">$1</a>',
  )
  return linked
    .split(/\n{2,}/)
    .map(
      (para) =>
        `<p style="margin:0 0 14px;color:#1F3A35;font-size:14px;line-height:1.65;">${para.replace(/\n/g, '<br/>')}</p>`,
    )
    .join('')
}

export function renderTrackzyEmailHtml({
  subject,
  text,
}: {
  subject: string
  text: string
}): string {
  const appUrl = (process.env.NEXT_PUBLIC_APP_URL || process.env.AUTH_URL || 'http://localhost:3000').replace(/\/$/, '')
  const supportUrl = `${appUrl}/support`

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background-color:#FAF7F0;font-family:Inter,-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,sans-serif;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#FAF7F0;padding:28px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:580px;background-color:#FFFFFF;border:1px solid #EDE6D8;border-radius:16px;overflow:hidden;box-shadow:0 6px 24px rgba(11,81,75,0.08);">
          <tr>
            <td style="background-color:#073B36;padding:22px 28px;border-bottom:4px solid #F6B932;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
                <tr>
                  <td style="vertical-align:middle;">
                    <table role="presentation" cellspacing="0" cellpadding="0">
                      <tr>
                        <td style="width:36px;height:36px;background-color:#0B514B;border-radius:10px;text-align:center;vertical-align:middle;border:1px solid #1E6B64;">
                          <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="24" height="24" style="display:inline-block;vertical-align:middle;">
                            <path d="M256 42c-105 0-190 83-190 186 0 133 190 242 190 242s190-109 190-242C446 125 361 42 256 42Z" fill="#DFF1ED"/>
                            <path d="M143 174h226l-28 39H171l-28-39Z" fill="#FFFFFF"/>
                            <path d="M213 208h48l-32 158h-49l33-158Z" fill="#FFFFFF"/>
                            <circle cx="334" cy="253" r="35" fill="#F6B932"/>
                          </svg>
                        </td>
                        <td style="padding-left:12px;vertical-align:middle;">
                          <span style="font-size:21px;font-weight:800;letter-spacing:-0.6px;color:#FFFFFF;">Track</span><span style="font-size:21px;font-weight:800;letter-spacing:-0.6px;color:#73BFAF;">zy</span>
                        </td>
                      </tr>
                    </table>
                  </td>
                  <td align="right" style="vertical-align:middle;">
                    <span style="display:inline-block;background-color:#0B514B;color:#DFF1ED;font-size:10px;font-weight:700;letter-spacing:0.8px;padding:5px 10px;border-radius:99px;border:1px solid #1E6B64;">FIELD OPERATIONS</span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td style="padding:28px;">
              <h1 style="margin:0 0 16px;font-size:19px;font-weight:700;color:#073B36;letter-spacing:-0.3px;">${escapeHtml(subject)}</h1>
              ${formatMessageHtml(text)}
            </td>
          </tr>
          <tr>
            <td style="background-color:#FAF8F3;border-top:1px solid #EDE6D8;padding:18px 28px;">
              <p style="margin:0 0 6px;font-size:12px;color:#52645F;">
                Need help or have questions? <a href="${supportUrl}" style="color:#0B514B;font-weight:700;text-decoration:underline;">Visit Trackzy Support</a>.
              </p>
              <p style="margin:0;font-size:11px;color:#85918B;">
                Trackzy · Field Operations &amp; Visit Management Platform
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`
}

export async function sendEmail(input: SendEmailInput): Promise<{ status: 'SENT' | 'QUEUED_DEV' | 'FAILED'; error?: string }> {
  const host = process.env.SMTP_HOST?.trim()
  const port = Number(process.env.SMTP_PORT || 587)
  const secure = process.env.SMTP_SECURE === 'true' || port === 465
  const user = process.env.SMTP_USER?.trim()
  const pass = process.env.SMTP_PASS?.trim()
  const from = process.env.SMTP_FROM?.trim() || (user ? `Trackzy <${user}>` : 'Trackzy <no-reply@trackzy.local>')
  const replyTo = process.env.SMTP_REPLY_TO?.trim() || undefined

  const normalizedTo = input.to.trim().toLowerCase()
  const isSyntheticTestRecipient =
    normalizedTo.endsWith('@example.com') ||
    normalizedTo.endsWith('.local') ||
    normalizedTo.endsWith('@visittrack.com')

  if (!host || isSyntheticTestRecipient) {
    await db.insert(emailLogs).values({
      toEmail: input.to,
      subject: input.subject,
      templateKey: input.templateKey ?? null,
      status: 'QUEUED_DEV',
      metadataJson: JSON.stringify({
        previewText: input.text.slice(0, 500),
        ...(input.metadata ?? {}),
      }),
    })
    return { status: 'QUEUED_DEV' }
  }

  try {
    const transporter = nodemailer.createTransport({
      host,
      port,
      secure,
      auth: user && pass ? { user, pass } : undefined,
    })

    const html = input.html ?? renderTrackzyEmailHtml({ subject: input.subject, text: input.text })

    await transporter.sendMail({
      from,
      replyTo,
      to: input.to,
      subject: input.subject,
      text: input.text,
      html,
    })

    await db.insert(emailLogs).values({
      toEmail: input.to,
      subject: input.subject,
      templateKey: input.templateKey ?? null,
      status: 'SENT',
      metadataJson: input.metadata ? JSON.stringify(input.metadata) : null,
    })
    return { status: 'SENT' }
  } catch (err) {
    const message = err instanceof Error ? err.message : 'SMTP send failed'
    await db.insert(emailLogs).values({
      toEmail: input.to,
      subject: input.subject,
      templateKey: input.templateKey ?? null,
      status: 'FAILED',
      errorMessage: message.slice(0, 500),
      metadataJson: input.metadata ? JSON.stringify(input.metadata) : null,
    })
    return { status: 'FAILED', error: message }
  }
}
