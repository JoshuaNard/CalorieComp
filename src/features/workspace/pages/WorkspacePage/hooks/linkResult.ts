const GOOGLE_ERRORS: Record<string, string> = {
  denied: 'Google authorization was cancelled. You can try again.',
  account_conflict: 'This Google account is already linked. Sign out and sign in with that Google account.',
  scope_denied: 'Google did not grant every required health permission. Try linking again.',
  health_profile: 'Set up Google Health with your Google account, then try linking again.',
}

const OURA_ERRORS: Record<string, string> = {
  denied: 'Oura authorization was cancelled. You can try again.',
  expired: 'Connecting Oura took too long or was started in another browser. Try again.',
}

export type LinkResult = { linked: boolean; error: string }

/** Reads how linking Google Health or Oura went from the address it returned to, or null if it isn't a return. */
export function linkResult(search: string): LinkResult | null {
  const params = new URLSearchParams(search)
  const google = params.get('google_health')
  const oura = params.get('oura')
  if (!google && !oura) return null
  if (google === 'connected' || (!google && oura === 'connected')) return { linked: true, error: '' }
  if (google) return { linked: false, error: GOOGLE_ERRORS[google] ?? 'Could not link Google Health. Check your Google account and try again.' }
  return { linked: false, error: OURA_ERRORS[oura!] ?? 'Could not connect Oura. Try again shortly.' }
}
