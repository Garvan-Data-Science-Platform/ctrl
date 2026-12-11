/// <reference types="cypress" />

const { TestUsers } = require('../../../common/testing/constants')

beforeEach(() => {
  cy.task('reset')
})

describe('Login', () => {
  it('Can log in', () => {
    cy.visit('/')
    cy.get('[data-cy="login-email"]').type(TestUsers.PARTICIPANT_UNANSWERED.email)
    cy.get('[data-cy="login-password"]').type(TestUsers.PARTICIPANT_UNANSWERED.password)
    cy.contains('Log In').click()
    cy.contains('Welcome').should('exist')
  })

  it('Gets correct message if password is incorrect', () => {
    cy.visit('/')
    cy.get('[data-cy="login-email"]').type(TestUsers.PARTICIPANT_UNANSWERED.email)
    cy.get('[data-cy="login-password"]').type('passwordwrong')
    cy.contains('Log In').click()
    cy.contains('Invalid credentials').should('exist')
  })

  describe('OIDC authorize URL scope', () => {
    // The provider is served from this origin so the redirect to it can be intercepted
    const setupWithProvider = (provider) => ({
      isSetup: true,
      oidc: [
        {
          name: 'aaf',
          host: `${Cypress.config('baseUrl')}/fake-idp`,
          clientId: 'test-client',
          icon: 'https://aaf.edu.au/wp-content/uploads/AAF_LGO_small-website.png',
          displayInAdminPortal: true,
          displayInUserPortal: true,
          authorizeUrlParams: '',
          ...provider,
        },
      ],
    })

    const authorizeScope = () => {
      // Matched by path, because a glob can't cross the slashes in the redirect_uri query
      cy.intercept(
        { pathname: '/fake-idp/authorize' },
        {
          statusCode: 200,
          headers: { 'content-type': 'text/html' },
          body: '<html><body>Provider login</body></html>',
        },
      ).as('authorize')
      cy.visit('/')
      cy.get('[data-cy="oidc-img"]').click()
      return cy
        .wait('@authorize')
        .then((interception) => new URL(interception.request.url).searchParams.get('scope'))
    }

    it('Asks for the scope that /auth/setup sends', () => {
      cy.intercept(
        '*/setup',
        setupWithProvider({ scope: 'openid email profile org.cilogon.userinfo' }),
      )
      authorizeScope().should('eq', 'openid email profile org.cilogon.userinfo')
    })

    it('Falls back to the base scopes when /auth/setup sends none', () => {
      cy.intercept('*/setup', setupWithProvider({}))
      authorizeScope().should('eq', 'openid email profile')
    })
  })

  it('Logs in through OIDC and uses the returned token', () => {
    cy.intercept('**/auth/login/oidc', { token: 'dummy_token', id: 1, role: 'Participant' })
    // The dashboard's first request carries the saved token
    cy.intercept('**/studies/list').as('studiesReq')
    cy.visit('/login/callback?code=123&state=aaf')
    cy.wait('@studiesReq').then((interception) => {
      expect(interception.request.headers['authorization']).to.equal('Bearer dummy_token')
    })
  })

  describe('OIDC callback errors', () => {
    it('Shows why the backend refused the login, without going back to the login page', () => {
      cy.intercept('**/auth/login/oidc', {
        statusCode: 401,
        body: {
          message: 'Incorrect Permissions',
          details: 'This email is not registered with CTRL.',
        },
      })
      cy.visit('/login/callback?code=123&state=aaf')
      cy.contains('Error: This email is not registered with CTRL.').should('exist')
      cy.location('pathname').should('eq', '/login/callback')
    })

    it("Shows fixed text for the provider's error and doesn't post the login", () => {
      cy.intercept('**/auth/login/oidc', cy.spy().as('oidcLogin'))
      cy.visit(
        '/login/callback?error=access_denied&error_description=Call%20this%20number&state=aaf',
      )
      cy.contains('Error: The login was cancelled or refused at the provider.').should('exist')
      cy.contains('Call this number').should('not.exist')
      cy.get('@oidcLogin').should('not.have.been.called')
    })

    it('Shows a general message when the backend gives no reason as text', () => {
      cy.intercept('**/auth/login/oidc', {
        statusCode: 422,
        body: { message: 'Validation Failed', details: { code: { message: 'Invalid value' } } },
      })
      cy.visit('/login/callback?code=123&state=aaf')
      cy.contains('Error: Login failed. Please try again.').should('exist')
    })
  })
})
