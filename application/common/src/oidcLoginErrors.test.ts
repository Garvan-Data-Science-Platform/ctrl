import { loginFailureMessage, providerErrorMessage } from './oidcLoginErrors'

const GENERAL_PROVIDER_ERROR = "The provider didn't complete the login. Please try again."

describe('providerErrorMessage()', () => {
  it.each([
    ['access_denied', 'The login was cancelled or refused at the provider.'],
    [
      'unmet_authentication_requirements',
      "The provider couldn't complete the multi-factor authentication (MFA) this login asked for.",
    ],
    [
      'invalid_scope',
      "The provider didn't accept the scopes CTRL asked for. An administrator needs to check the provider settings.",
    ],
  ])('Explains %s', (error, message) => {
    expect(providerErrorMessage(error)).toBe(message)
  })

  it.each([
    ['an unknown code', 'server_error'],
    ['no code', null],
    ['an empty code', ''],
    ['an Object.prototype member', 'constructor'],
  ])('Gives the general message for %s', (_case, error) => {
    expect(providerErrorMessage(error)).toBe(GENERAL_PROVIDER_ERROR)
  })
})

describe('loginFailureMessage()', () => {
  it("Shows the backend's reason", () => {
    expect(loginFailureMessage('This email is not registered with CTRL.')).toBe(
      'This email is not registered with CTRL.',
    )
  })

  it.each([
    ['empty', ''],
    ['an object, like a validation error', { code: { message: 'Invalid value provided' } }],
    ['missing', undefined],
  ])('Gives the general message when the reason is %s', (_case, details) => {
    expect(loginFailureMessage(details)).toBe('Login failed. Please try again.')
  })
})
