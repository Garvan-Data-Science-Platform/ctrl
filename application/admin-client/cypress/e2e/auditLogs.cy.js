const { TestUsers, TestOIDC } = require('../../../common/testing/constants')

before(() => {
  cy.task('reset')
  cy.task('seedAuditLogs', 55)
  cy.task('seedOIDCLoginAuditLogs')
})

// Note: I've decided against testing the sorting and pagination as this comes from the library

describe('Audit Logs', () => {
  it('Organisation Admin can view Audit Log', () => {
    cy.login(TestUsers.ORG_ADMIN.email)
    cy.visit('/audit-logs')
    cy.contains('Audit Logs').should('exist')
  })

  it('Study Amin can view Audit Log', () => {
    cy.login(TestUsers.STUDY_ADMIN.email)
    cy.visit('/audit-logs')
    cy.contains('Audit Logs').should('exist')
  })

  it('should show the provider, institution and MFA result for OIDC logins', () => {
    cy.login(TestUsers.ORG_ADMIN.email)
    cy.visit('/audit-logs')

    const { INSTITUTIONS, PROVIDER } = TestOIDC

    cy.contains('[data-cy="oidc-login-details"]', INSTITUTIONS.WITH_MFA.idp_name)
      .should('contain.text', PROVIDER.name)
      .within(() => {
        cy.get('[data-cy="mfa-signal"]').should('contain.text', 'MFA signal')
        cy.get('[data-cy="phishing-resistant"]').should('not.exist')
        cy.get('[data-cy="mfa-unknown-reason"]').should('not.exist')
      })

    cy.contains('[data-cy="oidc-login-details"]', INSTITUTIONS.PHISHING_RESISTANT.idp_name).within(
      () => {
        cy.get('[data-cy="mfa-signal"]').should('exist')
        cy.get('[data-cy="phishing-resistant"]').should('contain.text', 'Phishing-resistant')
      },
    )
    cy.get('[data-cy="phishing-resistant"]').should('have.length', 1)

    cy.contains('[data-cy="oidc-login-details"]', INSTITUTIONS.WITHOUT_MFA.idp_name)
      .should('contain.text', PROVIDER.name)
      .find('[data-cy="mfa-unknown"]')
      .should('contain.text', 'MFA unknown')
      .and('have.class', 'MuiChip-colorWarning')

    // CTRL can't tell skipped MFA from MFA the provider didn't report, so no row claims there was none
    cy.contains('No MFA').should('not.exist')
  })

  it('should show why each unknown MFA result is unknown', () => {
    cy.login(TestUsers.ORG_ADMIN.email)
    cy.visit('/audit-logs')

    const { ACR, CUSTOM_MFA_CLAIM } = TestOIDC
    const reasons = [
      `Not recognised as MFA: acr ${ACR.PASSWORD_ONLY}`,
      'ID token audience does not include this client',
      `No acr or amr sent. ${CUSTOM_MFA_CLAIM} not sent`,
      'acr arrived in an unexpected format',
    ]
    reasons.forEach((reason) => {
      cy.contains('[data-cy="mfa-unknown-reason"]', reason)
        .parent('[data-cy="oidc-login-details"]')
        .within(() => {
          cy.get('[data-cy="mfa-unknown"]').should('exist')
          cy.get('[data-cy="mfa-signal"]').should('not.exist')
        })
    })
  })

  it('should show a login refused for not carrying the MFA signal as blocked', () => {
    cy.login(TestUsers.ORG_ADMIN.email)
    cy.visit('/audit-logs')

    cy.get('[data-cy="login-blocked"]').should('have.length', 1)
    cy.contains('[data-cy="oidc-login-details"]', 'Login blocked')
      .should('contain.text', TestOIDC.PROVIDER.name)
      .within(() => {
        cy.get('[data-cy="mfa-unknown"]').should('exist')
        cy.get('[data-cy="login-blocked"]').should('have.class', 'MuiChip-colorError')
        cy.get('[data-cy="mfa-unknown-reason"]').should('exist')
      })
  })

  it('should toggle the View Payload cell and display JSON', () => {
    cy.login(TestUsers.STUDY_ADMIN.email)
    cy.visit('/audit-logs')

    // Toggle button to view payload
    cy.get('[data-cy="toggle-payload-view"]').first().should('contain.text', 'View Payload').click()

    // Assert text changes
    cy.get('[data-cy="toggle-payload-view"]').first().should('contain.text', 'Hide Payload')

    // Assert JSON appears
    // Note: this works because the most recent action is the Study Admin
    //       logging in at the start of the test :)
    cy.get('.MuiCollapse-root')
      .should('be.visible')
      .and('contain.text', TestUsers.STUDY_ADMIN.email)

    // Toggle button to hide payload
    cy.get('[data-cy="toggle-payload-view"]').first().should('contain.text', 'Hide Payload').click()

    cy.get('[data-cy="toggle-payload-view"]').first().should('contain.text', 'View Payload')

    cy.get('[data-cy="payload-viewer"]').should('not.exist')
  })

  it('should obscure password fields in JSON payload', () => {
    cy.login(TestUsers.STUDY_ADMIN.email)
    cy.visit('/audit-logs')

    // Toggle button to view payload
    cy.get('[data-cy="toggle-payload-view"]').first().should('contain.text', 'View Payload').click()

    // Ensure password is obscured (double escapes required)
    cy.get('.MuiCollapse-root').should('contain.text', '\\"password\\":\\"***\\"')
  })

  it('should obscure redcapToken fields in JSON payload', () => {
    cy.login(TestUsers.STUDY_ADMIN.email)
    cy.visit('/studies')
    cy.get('[data-cy="advanced-toggle"]').eq(0).click()
    cy.get('[data-cy="redcapToken"] input').eq(0).type('abc123')
    cy.get('[data-cy="settings-apply"]').eq(0).click()

    cy.visit('/audit-logs')

    // Toggle button to view payload
    cy.get('[data-cy="toggle-payload-view"]').first().should('contain.text', 'View Payload').click()

    // Ensure token is obscured (double escapes required)
    cy.get('.MuiCollapse-root').should('contain.text', '\\"redcapToken\\":\\"***\\"')
  })
})
