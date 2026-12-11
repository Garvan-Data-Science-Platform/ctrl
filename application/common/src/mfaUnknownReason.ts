import type { OIDCAuditMeta } from '../types/oidc'

// Why an OIDC login shows MFA unknown, from what its audit row recorded. Undefined for MFA signal.
export function mfaUnknownReason(oidc: OIDCAuditMeta): string | undefined {
  if (oidc.mfaSignal) return undefined
  if (oidc.claimsError) return oidc.claimsError
  if (!oidc.claims) return 'The login failed before the ID token was read'

  const { acr, amr = [] } = oidc.claims
  const malformed = (oidc.malformedClaims ?? []).filter(
    (claim) => claim === 'acr' || claim === 'amr',
  )
  const parts = malformed.map((claim) => `${claim} arrived in an unexpected format`)

  const received: string[] = []
  if (acr !== undefined) received.push(`acr ${acr}`)
  if (amr.length > 0) received.push(`amr ${amr.join(', ')}`)
  if (received.length > 0) parts.push(`Not recognised as MFA: ${received.join(', ')}`)
  else if (malformed.length === 0) parts.push('No acr or amr sent')

  for (const [claim, status] of Object.entries(oidc.customMfaClaims ?? {})) {
    if (status === 'not-sent') parts.push(`${claim} not sent`)
    if (status === 'not-matched') parts.push(`${claim} sent, not one of the listed values`)
    if (status === 'malformed') parts.push(`${claim} sent in an unexpected format`)
  }
  return parts.join('. ')
}
