// Messages for the OIDC login callback pages, shared by both portals

// Fixed text per error code, never the provider's error_description, since anyone can put any
// text in a link to this page. A Map, so a code like "constructor" can't match an object property.
const PROVIDER_ERROR_MESSAGES = new Map([
  ['access_denied', 'The login was cancelled or refused at the provider.'],
  [
    'unmet_authentication_requirements',
    "The provider couldn't complete the multi-factor authentication (MFA) this login asked for.",
  ],
  [
    'invalid_scope',
    "The provider didn't accept the scopes CTRL asked for. An administrator needs to check the provider settings.",
  ],
])

// Shown when the provider sends the browser back with an error instead of a code
export function providerErrorMessage(error: string | null): string {
  const message = error === null ? undefined : PROVIDER_ERROR_MESSAGES.get(error)
  return message ?? "The provider didn't complete the login. Please try again."
}

// The backend's reason for refusing a login, or a general message when it gave none as text
export function loginFailureMessage(details: unknown): string {
  return typeof details === 'string' && details !== '' ? details : 'Login failed. Please try again.'
}
