export const backendPort: number = 5000
export const defaultAuditLogsPageSize: number = 25
// Scopes every OIDC login asks for. A provider's additionalScopes are added after these.
export const baseOIDCScopes: string[] = ['openid', 'email', 'profile']
// REFEDS MFA Profile acr values: MFA, and phishing-resistant MFA
export const REFEDS_MFA = 'https://refeds.org/profile/mfa'
export const REFEDS_MFA_PHR = 'https://refeds.org/profile/mfa/phr'
