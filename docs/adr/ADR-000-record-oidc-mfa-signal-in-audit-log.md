# ADR-000: Record the OIDC MFA signal in the audit log

## Status

Proposed

## Date

2026-12-11

## Context

### Background

Garvan's security policy, as quoted in [#705](https://github.com/Garvan-Data-Science-Platform/ctrl/issues/705), accepts Garvan's own identity provider as meeting the policy.
For logins from an external identity provider, it requires an MFA signal.
The issue asks CTRL to request MFA, check the signal that comes back, and warn when it's missing.

Garvan's deployment has two OIDC providers for admin logins:
- Auth0, Garvan's own, which sends staff through Garvan's Okta.
- AAF, which runs a CILogon service for logins from Australian research institutions and from social providers such as Google.

Other organisations deploy CTRL with their own providers, or with password login only.

Test logins through AAF ([#705 update comment](https://github.com/Garvan-Data-Science-Platform/ctrl/issues/705#issuecomment-6934020709)) showed:
- A Garvan login returns `acr` `https://refeds.org/profile/mfa`, the REFEDS value for MFA.
- A Google login returns no `acr`. AAF says social providers don't signal MFA ([AAF CILogon Q&A](https://support.aaf.edu.au/support/solutions/articles/19000136535-aaf-cilogon-capability-q-a)).
- No login returned `amr`, the claim that names the MFA method. The [REFEDS MFA Profile 2.0](https://refeds.org/profile/mfa) leaves it out of scope.
- Asking for MFA with `acr_values` changed nothing. CILogon doesn't pass the request on to institutions ([CILogon FAQ](https://www.cilogon.org/faq)).

### Current State

`loginOIDC` only reads the access token and ignores the ID token, so CTRL never sees the MFA signal.
A login's audit row also has no user ID, because the audit middleware takes it from the login token, which a login request doesn't have yet.

## Options considered

### Block logins without an MFA signal

CTRL would refuse every OIDC login that doesn't carry an MFA value.

### Warn the user at login

CTRL would show the user a warning when their login has no MFA signal.

### Record the MFA signal in the audit log, with blocking as an option

CTRL would record the MFA result of every OIDC login in its audit row, for every provider.
Blocking logins without a signal would be a setting each provider can turn on, off by default.

## Decision

We will record the MFA signal of every OIDC login in the audit log, for every provider.
A login without a recognised MFA value shows as "MFA unknown", with the reason.
Blocking is a per-provider setting, `requireMfaSignal`, off by default, and we won't turn it on anywhere for now.

We will still send `acr_values=https://refeds.org/profile/mfa` on AAF, even though CILogon ignores it.

## Rationale

Blocking now would lock out social logins, and any institution that does MFA but doesn't signal it yet, until their identity provider is changed. That could take months.
Warning the user doesn't help, because a user can't change what their institution sends.
Admins see the MFA result in the audit log instead.
Recording the signal gives security the evidence the policy asks for without changing who can log in, and shows how each institution behaves before anything depends on it.
Keeping blocking as a per-provider setting lets a deployment turn it on later without a code change.

## Consequences

Each OIDC login row now shows the provider, the user, the institution (AAF only) and "MFA signal" or "MFA unknown".
Password and OTP login rows also get the user ID, which links the two rows of a participant login ([#859](https://github.com/Garvan-Data-Science-Platform/ctrl/issues/859)) and resolves [#852](https://github.com/Garvan-Data-Science-Platform/ctrl/issues/852).

The row keeps only the MFA and institution claims, never the email, because the audit `meta` column isn't encrypted.

CTRL can only say whether a signal arrived, not whether MFA actually happened or which method was used, apart from labelling the phishing-resistant REFEDS value.
It trusts the institution's identity provider for this, the same way it already trusts it for who the user is.

Auth0 logins will show as "MFA unknown" until Auth0 is set up to send an MFA value.
`additionalMfaSignalValues` lets a provider's own value or custom claim count as MFA, so that will be a config change, not a code change.

`requireMfaSignal` only covers logins through the provider it's set on, and not password or OTP logins.
The age of the MFA isn't checked, so an MFA done hours earlier still counts.

CTRL doesn't check the ID token's signature. It relies on the token coming straight from the provider over https, which [OIDC Core](https://openid.net/specs/openid-connect-core-1_0.html#IDTokenValidation) allows (section 3.1.3.7), so every `providerUrl` must be https.
Before anyone turns blocking on, CTRL should enforce https and check signatures.
