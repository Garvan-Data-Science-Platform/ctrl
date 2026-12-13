import * as jwt from 'jsonwebtoken'
import { REFEDS_MFA, REFEDS_MFA_PHR } from 'common/src/config'
import type { CustomMfaClaimStatus, OIDCAuditClaims, OIDCAuditMeta } from 'common/types/oidc'
import type { OIDCProviderConfig } from '../config'

type MfaSignalValues = NonNullable<OIDCProviderConfig['additionalMfaSignalValues']>
type MfaValue = string | number | boolean

// REFEDS MFA profile in acr (general and phishing-resistant), RFC 8176 mfa in amr
const BUILT_IN_MFA_SIGNAL_VALUES: { acr: readonly string[]; amr: readonly string[] } = {
  acr: [REFEDS_MFA, REFEDS_MFA_PHR],
  amr: ['mfa'],
}

// Shown when requireMfaSignal refuses a login
export const MFA_NOT_CONFIRMED_MESSAGE =
  "This login needs multi-factor authentication (MFA), and CTRL couldn't confirm it from your sign-in."

// What the audit log keeps from an ID token
export type IdTokenAudit =
  | { claimsError: string }
  | (Required<Pick<OIDCAuditMeta, 'claims' | 'mfaSignal'>> &
      Pick<OIDCAuditMeta, 'malformedClaims' | 'customMfaClaims'>)

// Postgres can't store \u0000 or a lone surrogate in jsonb, and a failed insert loses the audit row
const isString = (value: unknown): value is string =>
  typeof value === 'string' && value.isWellFormed() && !value.includes('\u0000')
const isNumber = (value: unknown): value is number => typeof value === 'number'
const isStringArray = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every(isString)
const isMfaValue = (value: unknown): value is MfaValue =>
  ['string', 'number', 'boolean'].includes(typeof value)

// No signature check: the token comes straight from the token endpoint over TLS (OIDC Core 3.1.3.7)
function decodeIdToken(
  idToken: unknown,
  expected: { issuer: string; clientId: string; nowSeconds: number },
): { payload: Record<string, unknown> } | { claimsError: string } {
  if (typeof idToken !== 'string' || idToken === '') {
    return { claimsError: 'No ID token in the token response' }
  }

  let decoded: unknown
  try {
    decoded = jwt.decode(idToken, { json: true })
  } catch {
    // jsonwebtoken throws when the payload isn't JSON, which is just another invalid token here
    return { claimsError: 'ID token is not a valid JWT' }
  }
  if (typeof decoded !== 'object' || decoded === null) {
    return { claimsError: 'ID token is not a valid JWT' }
  }
  const payload = decoded as Record<string, unknown>

  if (typeof payload.iss !== 'string' || payload.iss !== expected.issuer) {
    return { claimsError: 'ID token issuer does not match the provider' }
  }

  const audiences = Array.isArray(payload.aud) ? payload.aud : [payload.aud]
  if (!audiences.includes(expected.clientId)) {
    return { claimsError: 'ID token audience does not include this client' }
  }
  if (audiences.length > 1 && payload.azp !== expected.clientId) {
    return { claimsError: 'ID token azp does not match this client' }
  }

  if (typeof payload.exp !== 'number') {
    return { claimsError: 'ID token has no expiry' }
  }
  if (payload.exp <= expected.nowSeconds) {
    return { claimsError: 'ID token has expired' }
  }

  return { payload }
}

// Keeps the allowlisted claims. A wrong type is dropped and listed, null counts as not sent.
function pickClaims(payload: Record<string, unknown>) {
  const claims: OIDCAuditClaims = {}
  const malformedClaims: (keyof OIDCAuditClaims)[] = []
  const pick = <K extends keyof OIDCAuditClaims>(
    key: K,
    isValid: (value: unknown) => value is NonNullable<OIDCAuditClaims[K]>,
  ) => {
    const value = payload[key]
    if (value === undefined || value === null) return
    if (isValid(value)) claims[key] = value
    else malformedClaims.push(key)
  }
  pick('acr', isString)
  pick('amr', isStringArray)
  pick('auth_time', isNumber)
  pick('idp', isString)
  pick('idp_name', isString)
  return { claims, malformedClaims }
}

// A list matches on any element. Objects can't be compared, so they're malformed.
function customMfaClaimStatus(value: unknown, accepted: readonly MfaValue[]): CustomMfaClaimStatus {
  if (value === undefined || value === null) return 'not-sent'
  const values = Array.isArray(value) ? value : [value]
  if (!values.every(isMfaValue)) return 'malformed'
  return values.some((item) => accepted.includes(item)) ? 'matched' : 'not-matched'
}

// Never throws and never returns a custom claim's value. A bad token fails the login only under
// requireMfaSignal.
export function auditIdToken(
  idToken: unknown,
  expected: { issuer: string; clientId: string; nowSeconds: number },
  additionalValues: MfaSignalValues = {},
): IdTokenAudit {
  const decoded = decodeIdToken(idToken, expected)
  if ('claimsError' in decoded) return decoded
  const { payload } = decoded
  const { claims, malformedClaims } = pickClaims(payload)

  const { acr: extraAcr = [], amr: extraAmr = [], customClaims = {} } = additionalValues
  const acrValues = [...BUILT_IN_MFA_SIGNAL_VALUES.acr, ...extraAcr]
  const amrValues = [...BUILT_IN_MFA_SIGNAL_VALUES.amr, ...extraAmr]
  const acrMatches = claims.acr !== undefined && acrValues.includes(claims.acr)
  const amrMatches = (claims.amr ?? []).some((method) => amrValues.includes(method))

  // Own properties only, so a claim named like toString reads as not sent
  const customMfaClaims: Record<string, CustomMfaClaimStatus> = Object.fromEntries(
    Object.entries(customClaims).map(([claim, accepted]) => [
      claim,
      customMfaClaimStatus(Object.hasOwn(payload, claim) ? payload[claim] : undefined, accepted),
    ]),
  )
  const customMatches = Object.values(customMfaClaims).includes('matched')

  return {
    claims,
    mfaSignal: acrMatches || amrMatches || customMatches,
    ...(malformedClaims.length > 0 ? { malformedClaims } : {}),
    ...(Object.keys(customMfaClaims).length > 0 ? { customMfaClaims } : {}),
  }
}
