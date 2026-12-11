import { TestOIDC } from '../testing/constants'
import type { OIDCAuditMeta } from '../types/oidc'
import { mfaUnknownReason } from './mfaUnknownReason'

const { ACR, CUSTOM_MFA_CLAIM, PROVIDER } = TestOIDC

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
      reason: 'ID token has expired',
    },
    {
      name: 'a login that failed before the token was read',
      oidc: row({}),
      reason: 'The login failed before the ID token was read',
    },
    {
      name: 'no acr or amr',
      oidc: row({ claims: {} }),
      reason: 'No acr or amr sent',
    },
    {
      name: 'an empty amr',
      oidc: row({ claims: { amr: [] } }),
      reason: 'No acr or amr sent',
    },
    {
      name: 'an unrecognised acr',
      oidc: row({ claims: { acr: ACR.PASSWORD_ONLY } }),
      reason: `Not recognised as MFA: acr ${ACR.PASSWORD_ONLY}`,
    },
    {
      name: 'an unrecognised amr',
      oidc: row({ claims: { amr: ['pwd', 'otp'] } }),
      reason: 'Not recognised as MFA: amr pwd, otp',
    },
    {
      name: 'an unrecognised acr and amr',
      oidc: row({ claims: { acr: ACR.PASSWORD_ONLY, amr: ['pwd'] } }),
      reason: `Not recognised as MFA: acr ${ACR.PASSWORD_ONLY}, amr pwd`,
    },
    {
      name: 'a malformed acr',
      oidc: row({ claims: {}, malformedClaims: ['acr'] }),
      reason: 'acr arrived in an unexpected format',
    },
    {
      name: 'a malformed amr',
      oidc: row({ claims: {}, malformedClaims: ['amr'] }),
      reason: 'amr arrived in an unexpected format',
    },
    {
      name: 'a malformed acr and an unrecognised amr',
      oidc: row({ claims: { amr: ['pwd'] }, malformedClaims: ['acr'] }),
      reason: 'acr arrived in an unexpected format. Not recognised as MFA: amr pwd',
    },
    {
      name: 'a malformed claim other than acr or amr',
      oidc: row({ claims: {}, malformedClaims: ['idp'] }),
      reason: 'No acr or amr sent',
    },
    {
      name: 'a custom claim not sent',
      oidc: row({ claims: {}, customMfaClaims: { [CUSTOM_MFA_CLAIM]: 'not-sent' } }),
      reason: `No acr or amr sent. ${CUSTOM_MFA_CLAIM} not sent`,
    },
    {
      name: 'a custom claim with another value',
      oidc: row({ claims: {}, customMfaClaims: { [CUSTOM_MFA_CLAIM]: 'not-matched' } }),
      reason: `No acr or amr sent. ${CUSTOM_MFA_CLAIM} sent, not one of the listed values`,
    },
    {
      name: 'a malformed custom claim',
      oidc: row({ claims: {}, customMfaClaims: { [CUSTOM_MFA_CLAIM]: 'malformed' } }),
      reason: `No acr or amr sent. ${CUSTOM_MFA_CLAIM} sent in an unexpected format`,
    },
    {
      name: 'a rejected token, ahead of everything else',
      oidc: row({
        claimsError: 'ID token has expired',
        claims: { acr: ACR.PASSWORD_ONLY },
        customMfaClaims: { [CUSTOM_MFA_CLAIM]: 'not-sent' },
      }),
      reason: 'ID token has expired',
    },
  ])('Explains $name', ({ oidc, reason }) => {
    expect(mfaUnknownReason(oidc)).toBe(reason)
  })
})
