export interface OIDCProvider {
  name: string
  host: string
  clientId: string
  icon: string
  displayInAdminPortal: boolean
  displayInUserPortal: boolean
  authorizeUrlParams: string
  scope: string
}

// The ID token claims kept in the audit log. Anything else in the token is dropped.
export interface OIDCAuditClaims {
  acr?: string
  amr?: string[]
  auth_time?: number
  idp?: string
  idp_name?: string
}

export type CustomMfaClaimStatus = 'matched' | 'not-matched' | 'not-sent' | 'malformed'

export interface OIDCAuditMeta {
  provider: string
  claims?: OIDCAuditClaims
  claimsError?: string
  // Kept claims that arrived with the wrong type and were dropped
  malformedClaims?: (keyof OIDCAuditClaims)[]
  // Status of each custom MFA claim in the provider's config, never its value
  customMfaClaims?: Record<string, CustomMfaClaimStatus>
  // True only when the ID token carried a value that counts as MFA for this provider
  mfaSignal: boolean
  // Set when the provider requires an MFA signal and the login was refused for not carrying one
  blockedWithoutMfaSignal?: true
}
