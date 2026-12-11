import Ajv from 'ajv'
import { TestOIDC } from 'common/testing/constants'
import { CLAIMS_REFUSED_AS_CUSTOM_MFA_CLAIMS, schema } from './config'

const { ACR, CUSTOM_MFA_CLAIM } = TestOIDC

// Only the OIDC part of the schema, so these tests don't depend on the mail settings
const validator = () => new Ajv({ useDefaults: true }).compile(schema.properties.oidc)

const provider = {
  name: 'aaf',
  providerUrl: 'https://cilogon.example.org',
  icon: 'https://example.org/icon.png',
  clientId: 'client-id',
  clientSecret: 'client-secret',
}

// Validates a list with one OIDC provider. Ajv fills in defaults in place, so the provider it
// returns shows what the backend would run with.
const validateProvider = (overrides: Record<string, unknown> = {}) => {
  const oidc = [{ ...provider, ...overrides }]
  const valid = validator()(oidc)
  return { valid, provider: oidc[0] }
}

describe('OIDC config schema', () => {
  // The whole schema, as the backend compiles it at startup. Compiling needs no config values.
  it('compiles the full config schema with the options the backend uses', () => {
    expect(() => new Ajv({ useDefaults: true }).compile(schema)).not.toThrow()
  })

  it('fills in the defaults for a provider with only the required fields', () => {
    const result = validateProvider()

    expect(result.valid).toBe(true)
    expect(result.provider).toEqual({
      ...provider,
      displayInAdminPortal: true,
      displayInUserPortal: true,
      authorizeUrlParams: '',
      requireMfaSignal: false,
    })
  })

  it('accepts additional scopes', () => {
    expect(validateProvider({ additionalScopes: ['org.cilogon.userinfo'] }).valid).toBe(true)
  })

  it('rejects an empty additional scope', () => {
    expect(validateProvider({ additionalScopes: [''] }).valid).toBe(false)
  })

  it('rejects additional scopes given as one string', () => {
    expect(validateProvider({ additionalScopes: 'org.cilogon.userinfo' }).valid).toBe(false)
  })

  it.each([
    ['acr values', { acr: [ACR.CUSTOM_MFA] }],
    ['amr values', { amr: ['two_factor'] }],
    ['a custom claim with a boolean', { customClaims: { [CUSTOM_MFA_CLAIM]: [true] } }],
    ['a custom claim with text and a number', { customClaims: { mfa_level: ['high', 2] } }],
    [
      'all of them',
      {
        acr: [ACR.CUSTOM_MFA],
        amr: ['two_factor'],
        customClaims: { [CUSTOM_MFA_CLAIM]: [true] },
      },
    ],
  ])('accepts additional MFA signal values with %s', (_case, additionalMfaSignalValues) => {
    expect(validateProvider({ additionalMfaSignalValues }).valid).toBe(true)
  })

  it.each([
    ['no values', {}],
    ['an empty list', { acr: [] }],
    ['an empty value', { amr: [''] }],
    ['a number in acr', { acr: [2] }],
    ['a boolean in amr', { amr: [true] }],
    ['an unknown key', { acrValues: [ACR.CUSTOM_MFA] }],
    ["OIDC's acr_values request name", { acr_values: [ACR.CUSTOM_MFA] }],
    ['a custom claim outside customClaims', { [CUSTOM_MFA_CLAIM]: [true] }],
    ['no custom claims', { customClaims: {} }],
    ['custom claims that are not an object', { customClaims: [CUSTOM_MFA_CLAIM] }],
    ['an object value', { customClaims: { [CUSTOM_MFA_CLAIM]: [{ done: true }] } }],
    ['a nested list', { customClaims: { [CUSTOM_MFA_CLAIM]: [['mfa']] } }],
    ['a value that is not a list', { customClaims: { [CUSTOM_MFA_CLAIM]: true } }],
    ['an empty list of values', { customClaims: { [CUSTOM_MFA_CLAIM]: [] } }],
    ['an empty text value', { customClaims: { [CUSTOM_MFA_CLAIM]: [''] } }],
    ['an empty claim name', { customClaims: { '': ['mfa'] } }],
  ])('rejects additional MFA signal values with %s', (_case, additionalMfaSignalValues) => {
    expect(validateProvider({ additionalMfaSignalValues }).valid).toBe(false)
  })

  // Hard-coded, so these stay refused even if CLAIMS_REFUSED_AS_CUSTOM_MFA_CLAIMS is edited
  it.each(['acr', 'amr', 'iss', 'sub'])('always rejects %s as a custom MFA claim', (claim) => {
    expect(
      validateProvider({ additionalMfaSignalValues: { customClaims: { [claim]: [true] } } }).valid,
    ).toBe(false)
  })

  it.each(CLAIMS_REFUSED_AS_CUSTOM_MFA_CLAIMS)('rejects %s as a custom MFA claim', (claim) => {
    expect(
      validateProvider({ additionalMfaSignalValues: { customClaims: { [claim]: [true] } } }).valid,
    ).toBe(false)
  })

  it('rejects additional MFA signal values that are not an object', () => {
    expect(validateProvider({ additionalMfaSignalValues: [ACR.CUSTOM_MFA] }).valid).toBe(false)
  })

  it('accepts requiring the MFA signal', () => {
    expect(validateProvider({ requireMfaSignal: true }).valid).toBe(true)
  })

  it('rejects a requireMfaSignal that is not a boolean', () => {
    expect(validateProvider({ requireMfaSignal: 'yes' }).valid).toBe(false)
  })

  // An older backend applies the same rule, which is why it won't start with settings it doesn't know
  it('rejects an unknown key in a provider', () => {
    expect(validateProvider({ unknownSetting: true }).valid).toBe(false)
  })
})
