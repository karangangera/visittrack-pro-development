export const AUTH_MESSAGES = {
  invalidEmailFormat: 'Please enter a valid email address.',
  invalidEmailDomain: 'Please enter an email address with a valid email domain.',
  invalidName: 'Name must be between 2 and 100 characters.',
  verificationRequired: 'Please verify your email address to continue.',
  invalidCode: 'Invalid verification code.',
  expiredCode: 'Your verification code has expired. Please request a new code.',
  sessionExpired: 'Your verification session has expired. Please sign up again.',
  invalidLogin: 'Invalid email or password.',
  deliveryFailed: 'Unable to send verification email. Please try again later.',
  tooManyAttempts: 'Too many attempts. Please try again later.',
  emailAlreadyRegistered: 'An account with this email already exists. Sign in instead.',
  checkInbox: 'If this address can receive verification emails, we have sent a 6-digit code.',
  codeSent: (maskedEmail: string) => `We sent a 6-digit verification code to ${maskedEmail}.`,
  resendCooldown: (seconds: number) => `Please wait ${seconds} seconds before requesting a new code.`,
  verifiedSignIn: 'Your email is verified. Sign in to continue.',
  googleUnverified: 'Your Google email address is not verified. Verify it with Google and try again.',
  googleAccountExists: 'An account with this email already exists. Sign in with your email and password.',
  googleNoAccount: 'No account exists for this Google account yet. Sign up with Google first.',
  googleFailed: 'Google sign-in could not be completed. Please try again.',
  accountInactive: 'This account can no longer sign in.',
} as const

const GOOGLE_ERROR_CODES: Record<string, string> = {
  google_unverified: AUTH_MESSAGES.googleUnverified,
  google_account_exists: AUTH_MESSAGES.googleAccountExists,
  google_no_account: AUTH_MESSAGES.googleNoAccount,
  google_failed: AUTH_MESSAGES.googleFailed,
  account_inactive: AUTH_MESSAGES.accountInactive,
}

export function authErrorForCode(code: string | undefined): string | null {
  return code ? GOOGLE_ERROR_CODES[code] ?? null : null
}
