import { createIdToken, createJwt } from 'common/testing/TestHelpers'
import { TestOIDC } from 'common/testing/constants'
import { auditIdToken } from './oidcAudit'

const { ACR, CUSTOM_MFA_CLAIM, INSTITUTIONS, PROVIDER } = TestOIDC
const NOW = Math.floor(Date.now() / 1000)
const expected = { issuer: PROVIDER.providerUrl, clientId: PROVIDER.clientId, nowSeconds: NOW }

// Audits a valid token from the test provider carrying the given claims
const audit = (
  claims: Record<string, unknown>,
  additionalValues?: Parameters<typeof auditIdToken>[2],
) => auditIdToken(createIdToken(claims), expected, additionalValues)

describe('auditIdToken()', () => {
  describe('Reading the token', () => {
    it('Keeps the allowlisted claims from a valid token', () => {
      const claims = {
        acr: ACR.REFEDS_MFA,
        amr: ['pwd', 'otp'],
        auth_time: NOW - 60,
        ...INSTITUTIONS.WITH_MFA,
      }

      expect(audit(claims)).toStrictEqual({ claims, mfaSignal: true })
    })

    it('Drops claims outside the allowlist', () => {
      const result = audit({
        acr: ACR.REFEDS_MFA,
        sub: 'user-123',
        email: 'someone@example.edu',
        eppn: 'someone@example.edu',
        'https://example.org/upstream': '{"name":"Someone"}',
      })

      expect(result).toStrictEqual({ claims: { acr: ACR.REFEDS_MFA }, mfaSignal: true })
    })

    it('Lists allowlisted claims that have the wrong type', () => {
      const result = audit({
        acr: 1,
        amr: 'mfa',
        auth_time: '1800000000',
        idp: ['https://idp.example.edu'],
      })

      expect(result).toStrictEqual({
        claims: {},
        malformedClaims: ['acr', 'amr', 'auth_time', 'idp'],
        mfaSignal: false,
      })
    })

    it.each([
      ['a list', ['x']],
      ['an object', { value: 'x' }],
      ['a boolean', true],
    ])('Lists an acr that is %s as malformed', (_case, acr) => {
      expect(audit({ acr })).toStrictEqual({
        claims: {},
        malformedClaims: ['acr'],
        mfaSignal: false,
      })
    })

    it.each([
      ['a list containing a number', ['pwd', 1]],
      ['an object', { method: 'mfa' }],
    ])('Lists an amr that is %s as malformed', (_case, amr) => {
      expect(audit({ amr })).toStrictEqual({
        claims: {},
        malformedClaims: ['amr'],
        mfaSignal: false,
      })
    })

    it.each([
      ['acr', { acr: `${ACR.REFEDS_MFA}\u0000` }],
      ['amr', { amr: ['mfa\u0000'] }],
      ['idp_name', { idp_name: 'Example\u0000University' }],
    ])('Lists %s containing a NUL character as malformed', (claim, claims) => {
      expect(audit(claims)).toStrictEqual({
        claims: {},
        malformedClaims: [claim],
        mfaSignal: false,
      })
    })

    it.each([
      ['acr', { acr: 'https://idp.example.edu/\ud800' }],
      ['amr', { amr: ['mfa', '\udc00'] }],
      ['idp_name', { idp_name: 'Example \ud83d University' }],
    ])('Lists %s containing a lone surrogate as malformed', (claim, claims) => {
      expect(audit(claims)).toStrictEqual({
        claims: {},
        malformedClaims: [claim],
        mfaSignal: false,
      })
    })

    it('Treats a null acr as not sent', () => {
      expect(audit({ acr: null })).toStrictEqual({ claims: {}, mfaSignal: false })
    })

    it('Keeps an empty amr', () => {
      expect(audit({ amr: [] })).toStrictEqual({ claims: { amr: [] }, mfaSignal: false })
    })

    it('Accepts several audiences when azp names this client', () => {
      const result = audit({
        aud: ['other-client', PROVIDER.clientId],
        azp: PROVIDER.clientId,
        acr: ACR.REFEDS_MFA,
      })

      expect(result).toStrictEqual({ claims: { acr: ACR.REFEDS_MFA }, mfaSignal: true })
    })

    it.each([
      ['there is no token', undefined, 'No ID token in the token response'],
      ['the token is empty', '', 'No ID token in the token response'],
      ['the token is not a JWT', 'not-a-jwt', 'ID token is not a valid JWT'],
      ['the payload is not JSON', createJwt('not json'), 'ID token is not a valid JWT'],
      [
        'the payload is a JSON string',
        createJwt(JSON.stringify('just a string')),
        'ID token is not a valid JWT',
      ],
      [
        'the issuer is another provider',
        createIdToken({ iss: 'https://other.example.org' }),
        'ID token issuer does not match the provider',
      ],
      [
        'there is no issuer',
        createIdToken({ iss: undefined }),
        'ID token issuer does not match the provider',
      ],
      [
        'the audience is another client',
        createIdToken({ aud: 'other-client' }),
        'ID token audience does not include this client',
      ],
      [
        'there is no audience',
        createIdToken({ aud: undefined }),
        'ID token audience does not include this client',
      ],
      [
        'several audiences have no matching azp',
        createIdToken({ aud: ['other-client', PROVIDER.clientId] }),
        'ID token azp does not match this client',
      ],
      ['the token has expired', createIdToken({ exp: NOW }), 'ID token has expired'],
      ['there is no expiry', createIdToken({ exp: undefined }), 'ID token has no expiry'],
    ])('Returns a reason instead of claims when %s', (_case, token, reason) => {
      expect(auditIdToken(token, expected)).toStrictEqual({ claimsError: reason })
    })

    it.each([
      [null, 'No ID token in the token response'],
      [123, 'No ID token in the token response'],
      [{}, 'No ID token in the token response'],
      ['a.b.c', 'ID token is not a valid JWT'],
      ['...', 'ID token is not a valid JWT'],
      ['%%%.%%%.%%%', 'ID token is not a valid JWT'],
    ])('Returns a reason without throwing for malformed input %p', (input, reason) => {
      expect(auditIdToken(input, expected)).toStrictEqual({ claimsError: reason })
    })
  })

  describe('Built-in MFA values', () => {
    it.each([
      { name: 'the REFEDS MFA acr', claims: { acr: ACR.REFEDS_MFA }, result: true },
      {
        name: 'the REFEDS phishing-resistant MFA acr',
        claims: { acr: ACR.REFEDS_MFA_PHR },
        result: true,
      },
      { name: 'an amr with mfa', claims: { amr: ['pwd', 'mfa'] }, result: true },
      { name: 'a password-only acr', claims: { acr: ACR.PASSWORD_ONLY }, result: false },
      { name: 'the REFEDS SFA acr', claims: { acr: ACR.REFEDS_SFA }, result: false },
      { name: 'an amr without mfa', claims: { amr: ['pwd', 'otp'] }, result: false },
      { name: 'no acr or amr', claims: {}, result: false },
    ])('Gives mfaSignal $result for $name', ({ claims, result }) => {
      expect(audit(claims)).toHaveProperty('mfaSignal', result)
    })

    it.each([
      ['an upper-case MFA in amr', { amr: ['MFA'] }],
      ['REFEDS with a trailing slash', { acr: `${ACR.REFEDS_MFA}/` }],
      ['REFEDS with a trailing space', { acr: `${ACR.REFEDS_MFA} ` }],
      ['REFEDS over http', { acr: ACR.REFEDS_MFA.replace('https:', 'http:') }],
    ])('Only counts exact matches, not %s', (_case, claims) => {
      expect(audit(claims)).toHaveProperty('mfaSignal', false)
    })
  })

  describe('Additional MFA values', () => {
    const additionalValues = { acr: [ACR.CUSTOM_MFA], amr: ['two_factor'] }

    it.each([
      { name: "the provider's acr", claims: { acr: ACR.CUSTOM_MFA } },
      { name: "the provider's amr", claims: { amr: ['pwd', 'two_factor'] } },
      { name: 'the REFEDS MFA acr', claims: { acr: ACR.REFEDS_MFA } },
      { name: 'an amr with mfa', claims: { amr: ['pwd', 'mfa'] } },
    ])('Counts $name, because they add to the built-in values', ({ claims }) => {
      expect(audit(claims, additionalValues)).toHaveProperty('mfaSignal', true)
    })

    it("Doesn't carry one provider's values into the next login", () => {
      expect(audit({ acr: ACR.CUSTOM_MFA }, additionalValues)).toHaveProperty('mfaSignal', true)
      expect(audit({ acr: ACR.CUSTOM_MFA })).toHaveProperty('mfaSignal', false)
    })
  })

  describe('Custom MFA claims', () => {
    const additionalValues = { customClaims: { [CUSTOM_MFA_CLAIM]: [true] } }

    it.each([
      { name: 'a matching boolean', value: true, status: 'matched', mfaSignal: true },
      { name: 'a different boolean', value: false, status: 'not-matched', mfaSignal: false },
      { name: 'the boolean as text', value: 'true', status: 'not-matched', mfaSignal: false },
      {
        name: 'a list holding the value',
        value: [false, true],
        status: 'matched',
        mfaSignal: true,
      },
      { name: 'an empty list', value: [], status: 'not-matched', mfaSignal: false },
      { name: 'an object', value: { done: true }, status: 'malformed', mfaSignal: false },
      {
        name: 'a list holding an object',
        value: [true, { a: 1 }],
        status: 'malformed',
        mfaSignal: false,
      },
      { name: 'null', value: null, status: 'not-sent', mfaSignal: false },
    ])('Records $status for $name, without the value', ({ value, status, mfaSignal }) => {
      expect(audit({ [CUSTOM_MFA_CLAIM]: value }, additionalValues)).toStrictEqual({
        claims: {},
        customMfaClaims: { [CUSTOM_MFA_CLAIM]: status },
        mfaSignal,
      })
    })

    it('Records not-sent when the claim is missing', () => {
      expect(audit({}, additionalValues)).toStrictEqual({
        claims: {},
        customMfaClaims: { [CUSTOM_MFA_CLAIM]: 'not-sent' },
        mfaSignal: false,
      })
    })

    it.each([
      ['text in a list, like a copied amr', ['pwd', 'mfa'], ['mfa']],
      ['a number', 2, [2]],
    ])('Matches %s', (_case, value, accepted) => {
      const result = audit(
        { [CUSTOM_MFA_CLAIM]: value },
        { customClaims: { [CUSTOM_MFA_CLAIM]: accepted } },
      )

      expect(result).toHaveProperty('mfaSignal', true)
    })

    it('Needs only one custom claim to match', () => {
      const result = audit(
        { [CUSTOM_MFA_CLAIM]: true },
        { customClaims: { [CUSTOM_MFA_CLAIM]: [true], mfa_level: [2] } },
      )

      expect(result).toStrictEqual({
        claims: {},
        customMfaClaims: { [CUSTOM_MFA_CLAIM]: 'matched', mfa_level: 'not-sent' },
        mfaSignal: true,
      })
    })

    it('Reads a claim named like an Object.prototype member as not sent', () => {
      expect(audit({}, { customClaims: { toString: ['x'] } })).toStrictEqual({
        claims: {},
        customMfaClaims: { toString: 'not-sent' },
        mfaSignal: false,
      })
    })
  })
})
