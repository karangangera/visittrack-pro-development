import fs from 'node:fs'
import path from 'node:path'
import nodemailer from 'nodemailer'
import { getAppBaseUrl } from '@/lib/app-url'
import { db } from '@/lib/db'
import { emailLogs } from '@/lib/db/schema'

const LOGO_CID = 'trackzy-logo@trackzy'
let cachedLogoBuffer: Buffer | null | undefined

function getTrackzyEmailLogoBuffer(): Buffer | null {
  if (cachedLogoBuffer !== undefined) return cachedLogoBuffer
  try {
    const filePath = path.join(process.cwd(), 'public', 'favicon-128x128.png')
    cachedLogoBuffer = fs.readFileSync(filePath)
  } catch {
    cachedLogoBuffer = null
  }
  return cachedLogoBuffer
}

export type SendEmailInput = {
  to: string
  subject: string
  text: string
  html?: string
  templateKey?: string
  metadata?: Record<string, unknown>
  logPreview?: string
  credentials?: {
    email: string
    password: string
    note?: string
  }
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
  credentials,
}: {
  subject: string
  text: string
  credentials?: { email: string; password: string; note?: string }
}): string {
  const appUrl = getAppBaseUrl()
  const supportUrl = `${appUrl}/support`
  const signInUrl = `${appUrl}/sign-in`

  const credentialsBlock = credentials
    ? `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="margin:18px 0 8px;background-color:#FAF8F3;border:1px solid #DED8CC;border-radius:12px;">
        <tr>
          <td style="padding:16px 18px;">
            <p style="margin:0 0 10px;font-size:11px;font-weight:700;letter-spacing:0.8px;text-transform:uppercase;color:#0B4F4A;">YOUR ACCOUNT LOGIN CREDENTIALS</p>
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0">
              <tr>
                <td style="padding:4px 0;font-size:13px;color:#52645F;width:96px;font-weight:600;">Email ID:</td>
                <td style="padding:4px 0;font-size:13px;color:#10302C;font-weight:700;">${escapeHtml(credentials.email)}</td>
              </tr>
              <tr>
                <td style="padding:4px 0;font-size:13px;color:#52645F;width:96px;font-weight:600;">Password:</td>
                <td style="padding:4px 0;font-size:13px;color:#10302C;font-family:'DM Mono',Consolas,monospace;font-weight:700;">${escapeHtml(credentials.password)}</td>
              </tr>
            </table>
            ${credentials.note ? `<p style="margin:10px 0 0;font-size:12px;color:#5F6F6B;line-height:1.5;">${escapeHtml(credentials.note)}</p>` : ''}
            <p style="margin:14px 0 0;">
              <a href="${signInUrl}" style="display:inline-block;background-color:#0B4F4A;color:#FFFFFF;font-size:13px;font-weight:700;text-decoration:none;padding:9px 16px;border-radius:8px;">Sign In to TrackzySoft</a>
            </p>
          </td>
        </tr>
      </table>`
    : ''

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
                          <img src="cid:${LOGO_CID}" alt="TrackzySoft" width="32" height="32" style="display:block;margin:2px auto;width:32px;height:32px;border-radius:8px;border:0;outline:none;" />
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
              ${credentialsBlock}
            </td>
          </tr>
          <tr>
            <td style="background-color:#FAF8F3;border-top:1px solid #EDE6D8;padding:18px 28px;">
              <p style="margin:0 0 6px;font-size:12px;color:#52645F;">
                Need help or have questions? <a href="${supportUrl}" style="color:#0B514B;font-weight:700;text-decoration:underline;">Visit TrackzySoft Support</a>.
              </p>
              <p style="margin:0;font-size:11px;color:#85918B;">
                TrackzySoft · Field Operations &amp; Visit Management Platform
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
  const rawPass = process.env.SMTP_PASS?.trim()
  const pass = host?.toLowerCase() === 'smtp.gmail.com' ? rawPass?.replace(/\s/g, '') : rawPass
  const from = process.env.SMTP_FROM?.trim() || (user ? `TrackzySoft <${user}>` : 'TrackzySoft <no-reply@trackzysoft.local>')
  const replyTo = process.env.SMTP_REPLY_TO?.trim() || undefined

  const fullText = input.credentials
    ? `${input.text}\n\nEmail ID: ${input.credentials.email}\nPassword: ${input.credentials.password}${input.credentials.note ? `\n${input.credentials.note}` : ''}`
    : input.text

  const safePreviewText = input.credentials
    ? `${input.text}\nEmail ID: ${input.credentials.email}\nPassword: [sent in email]`.slice(0, 500)
    : input.text.slice(0, 500)

  const normalizedTo = input.to.trim().toLowerCase()
  const isSyntheticTestRecipient =
    normalizedTo.endsWith('@example.com') ||
    normalizedTo.endsWith('.local') ||
    normalizedTo.endsWith('@visittrack.com')

  if (input.templateKey === 'email_verification' && process.env.NODE_ENV === 'production' && (!host || !user || !pass || isSyntheticTestRecipient)) {
    console.warn('[email-verification] SMTP unavailable', { hostConfigured: Boolean(host), userConfigured: Boolean(user), passwordConfigured: Boolean(pass), unsupportedRecipient: isSyntheticTestRecipient })
    await db.insert(emailLogs).values({
      toEmail: input.to,
      subject: input.subject,
      templateKey: input.templateKey,
      status: 'FAILED',
      errorMessage: 'SMTP configuration missing or recipient unsupported',
    })
    return { status: 'FAILED', error: 'Email delivery unavailable' }
  }

  if (!host || isSyntheticTestRecipient) {
    await db.insert(emailLogs).values({
      toEmail: input.to,
      subject: input.subject,
      templateKey: input.templateKey ?? null,
      status: 'QUEUED_DEV',
      metadataJson: JSON.stringify({
        previewText: input.logPreview ?? safePreviewText,
        hasCredentialsBlock: Boolean(input.credentials),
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
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
    })

    const html =
      input.html ??
      renderTrackzyEmailHtml({
        subject: input.subject,
        text: input.text,
        credentials: input.credentials,
      })

    const logoBuffer = getTrackzyEmailLogoBuffer()
    const delivery = await transporter.sendMail({
      from,
      replyTo,
      to: input.to,
      subject: input.subject,
      text: fullText,
      html,
      attachments: logoBuffer
        ? [
            {
              filename: 'trackzy-logo.png',
              content: logoBuffer,
              cid: LOGO_CID,
              contentDisposition: 'inline',
            },
          ]
        : undefined,
    })

    if (!delivery.accepted?.length || delivery.rejected?.length) throw new Error('SMTP recipient not accepted')

    await db.insert(emailLogs).values({
      toEmail: input.to,
      subject: input.subject,
      templateKey: input.templateKey ?? null,
      status: 'SENT',
      metadataJson: input.metadata ? JSON.stringify(input.metadata) : null,
    })
    return { status: 'SENT' }
  } catch (err) {
    const smtpError = err as { code?: string; responseCode?: number }
    const safeCode = typeof smtpError?.code === 'string' && /^[A-Z0-9_]{1,32}$/.test(smtpError.code) ? smtpError.code : 'UNKNOWN'
    const responseCode = typeof smtpError?.responseCode === 'number' ? smtpError.responseCode : undefined
    if (input.templateKey === 'email_verification') console.warn('[email-verification] SMTP failed', { code: safeCode, responseCode })
    const message = input.templateKey === 'email_verification' ? `SMTP delivery failed: ${safeCode}${responseCode ? ` (${responseCode})` : ''}` : err instanceof Error ? err.message : 'SMTP send failed'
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
