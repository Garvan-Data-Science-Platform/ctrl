export type MfaChipName = 'signal' | 'unknown' | 'phishingResistant' | 'blocked'

// Labels for an OIDC login's MFA result on the audit page, shared with the tests. A meaning is
// shown in the row's info icon, so only chips that need more than their label have one.
export const MFA_LABELS: Record<MfaChipName, { label: string; meaning?: string }> = {
  signal: { label: 'MFA signal' },
  unknown: { label: 'MFA unknown' },
  phishingResistant: {
    label: 'Phishing-resistant',
    meaning: 'The provider reported phishing-resistant MFA, such as a security key.',
  },
  blocked: {
    label: 'Login blocked',
    meaning: 'Blocked because CTRL is set to require MFA for this provider.',
  },
}
