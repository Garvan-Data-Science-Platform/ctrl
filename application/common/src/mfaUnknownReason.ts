import type { CustomMfaClaimStatus, OIDCAuditMeta } from '../types/oidc'

// Why an OIDC login shows MFA unknown: a plain sentence, and the raw values the provider sent,
// which the audit page's info icon shows on their own lines
export interface MfaUnknownReason {
  summary: string
  details: string[]
}

// The plain sentences, shared with the tests
export const MFA_UNKNOWN_REASONS = {
  TOKEN_NOT_READ: 'The login failed before the ID token was read',
  NOT_COUNTED: "The provider sent a value CTRL doesn't count as MFA",
  UNEXPECTED_FORMAT: 'The provider sent MFA information in an unexpected format',
  NOTHING_SENT: 'The provider sent no MFA information',
} as const

const CUSTOM_CLAIM_DETAILS: Partial<Record<CustomMfaClaimStatus, string>> = {
  'not-sent': 'not sent',
  'not-matched': 'not one of the listed values',
  malformed: 'unexpected format',
}

// From what the login's audit row recorded. Undefined for MFA signal.
export function mfaUnknownReason(oidc: OIDCAuditMeta): MfaUnknownReason | undefined {
  if (oidc.mfaSignal) return undefined
  if (oidc.claimsError) return { summary: oidc.claimsError, details: [] }
  if (!oidc.claims) return { summary: MFA_UNKNOWN_REASONS.TOKEN_NOT_READ, details: [] }

  const { acr, amr = [] } = oidc.claims
  const malformed = (oidc.malformedClaims ?? []).filter(
    (claim) => claim === 'acr' || claim === 'amr',
  )
  const custom = Object.entries(oidc.customMfaClaims ?? {})
  const statuses = custom.map(([, status]) => status)

  const details: string[] = []
  if (acr !== undefined) details.push(`acr: ${acr}`)
  if (amr.length > 0) details.push(`amr: ${amr.join(', ')}`)
  const received = details.length > 0
  details.push(...malformed.map((claim) => `${claim}: unexpected format`))
  for (const [claim, status] of custom) {
    const detail = CUSTOM_CLAIM_DETAILS[status]
    if (detail) details.push(`${claim}: ${detail}`)
  }

  const summary =
    received || statuses.includes('not-matched')
      ? MFA_UNKNOWN_REASONS.NOT_COUNTED
      : malformed.length > 0 || statuses.includes('malformed')
        ? MFA_UNKNOWN_REASONS.UNEXPECTED_FORMAT
        : MFA_UNKNOWN_REASONS.NOTHING_SENT
  return { summary, details }
}
