import { TestOIDC } from '../testing/constants'
import type { OIDCAuditMeta } from '../types/oidc'
import { MFA_UNKNOWN_REASONS, mfaUnknownReason } from './mfaUnknownReason'

const { ACR, CUSTOM_MFA_CLAIM, PROVIDER } = TestOIDC
const { NOT_COUNTED, NOTHING_SENT, TOKEN_NOT_READ, UNEXPECTED_FORMAT } = MFA_UNKNOWN_REASONS

// An unknown-MFA row from the test provider with the given fields
const row = (fields: Partial<OIDCAuditMeta>): OIDCAuditMeta => ({
  provider: PROVIDER.name,
  mfaSignal: false,
  ...fields,
})

describe('mfaUnknownReason()', () => {
  it('Gives no reason for an MFA signal', () => {
    expect(mfaUnknownReason(row({ claims: { acr: ACR.REFEDS_MFA }, mfaSignal: true }))).toBe(
      undefined,
    )
  })

  it.each([
    {
      name: 'a rejected token',
      oidc: row({ claimsError: 'ID token has expired' }),
      summary: 'ID token has expired',
      details: [],
    },
    {
      name: 'a login that failed before the token was read',
      oidc: row({}),
      summary: TOKEN_NOT_READ,
      details: [],
    },
    {
      name: 'no acr or amr',
      oidc: row({ claims: {} }),
      summary: NOTHING_SENT,
      details: [],
    },
    {
      name: 'an empty amr',
      oidc: row({ claims: { amr: [] } }),
      summary: NOTHING_SENT,
      details: [],
    },
    {
      name: 'an unrecognised acr',
      oidc: row({ claims: { acr: ACR.PASSWORD_ONLY } }),
      summary: NOT_COUNTED,
      details: [`acr: ${ACR.PASSWORD_ONLY}`],
    },
    {
      name: 'an unrecognised amr',
      oidc: row({ claims: { amr: ['pwd', 'otp'] } }),
      summary: NOT_COUNTED,
      details: ['amr: pwd, otp'],
    },
    {
      name: 'an unrecognised acr and amr',
      oidc: row({ claims: { acr: ACR.PASSWORD_ONLY, amr: ['pwd'] } }),
      summary: NOT_COUNTED,
      details: [`acr: ${ACR.PASSWORD_ONLY}`, 'amr: pwd'],
    },
    {
      name: 'a malformed acr',
      oidc: row({ claims: {}, malformedClaims: ['acr'] }),
      summary: UNEXPECTED_FORMAT,
      details: ['acr: unexpected format'],
    },
    {
      name: 'a malformed amr',
      oidc: row({ claims: {}, malformedClaims: ['amr'] }),
      summary: UNEXPECTED_FORMAT,
      details: ['amr: unexpected format'],
    },
    {
      name: 'a malformed acr and an unrecognised amr',
      oidc: row({ claims: { amr: ['pwd'] }, malformedClaims: ['acr'] }),
      summary: NOT_COUNTED,
      details: ['amr: pwd', 'acr: unexpected format'],
    },
    {
      name: 'a malformed claim other than acr or amr',
      oidc: row({ claims: {}, malformedClaims: ['idp'] }),
      summary: NOTHING_SENT,
      details: [],
    },
    {
      name: 'a custom claim not sent',
      oidc: row({ claims: {}, customMfaClaims: { [CUSTOM_MFA_CLAIM]: 'not-sent' } }),
      summary: NOTHING_SENT,
      details: [`${CUSTOM_MFA_CLAIM}: not sent`],
    },
    {
      name: 'a custom claim with another value',
      oidc: row({ claims: {}, customMfaClaims: { [CUSTOM_MFA_CLAIM]: 'not-matched' } }),
      summary: NOT_COUNTED,
      details: [`${CUSTOM_MFA_CLAIM}: not one of the listed values`],
    },
    {
      name: 'a malformed custom claim',
      oidc: row({ claims: {}, customMfaClaims: { [CUSTOM_MFA_CLAIM]: 'malformed' } }),
      summary: UNEXPECTED_FORMAT,
      details: [`${CUSTOM_MFA_CLAIM}: unexpected format`],
    },
    {
      name: 'a rejected token, ahead of everything else',
      oidc: row({
        claimsError: 'ID token has expired',
        claims: { acr: ACR.PASSWORD_ONLY },
        customMfaClaims: { [CUSTOM_MFA_CLAIM]: 'not-sent' },
      }),
      summary: 'ID token has expired',
      details: [],
    },
  ])('Explains $name', ({ oidc, summary, details }) => {
    expect(mfaUnknownReason(oidc)).toEqual({ summary, details })
  })
})
