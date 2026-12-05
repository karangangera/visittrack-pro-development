export function validateStrongPassword(password: string, minLength = 10): string | null {
  if (typeof password !== 'string' || password.length < minLength || password.length > 128) {
    return `Password must be between ${minLength} and 128 characters.`
  }
  if (!/[a-z]/.test(password)) {
    return 'Password must include at least one lowercase letter.'
  }
  if (!/[A-Z]/.test(password)) {
    return 'Password must include at least one uppercase letter.'
  }
  if (!/[0-9]/.test(password)) {
    return 'Password must include at least one number.'
  }
  if (!/[^A-Za-z0-9]/.test(password)) {
    return 'Password must include at least one special character (e.g. @, #, $, !).'
  }
  return null
}
