export const EMAIL_MAX_LENGTH = 254

const LOCAL_PART_PATTERN = /^[a-z0-9!#$%&'*+\/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+\/=?^_`{|}~-]+)*$/
const DOMAIN_LABEL_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/

export function normalizeEmail(value: unknown): string {
  return typeof value === 'string' ? value.normalize('NFKC').trim().toLowerCase() : ''
}

export function isValidEmailFormat(email: string): boolean {
  if (!email || email.length > EMAIL_MAX_LENGTH) return false
  const at = email.lastIndexOf('@')
  if (at < 1) return false
  const localPart = email.slice(0, at)
  const domain = email.slice(at + 1)
  if (localPart.length > 64 || !LOCAL_PART_PATTERN.test(localPart)) return false
  const labels = domain.split('.')
  if (labels.length < 2 || !labels.every((label) => DOMAIN_LABEL_PATTERN.test(label))) return false
  return /[a-z]/.test(labels[labels.length - 1])
}

export function getEmailDomain(email: string): string {
  return email.slice(email.lastIndexOf('@') + 1)
}

export function maskEmail(email: string): string {
  const at = email.lastIndexOf('@')
  if (at < 1) return email
  return `${email.charAt(0)}***${email.slice(at)}`
}
