const { TestUsers, TestOIDC } = require('../../../common/testing/constants')
const { MFA_LABELS } = require('../../../common/src/mfaLabels')
const { MFA_UNKNOWN_REASONS } = require('../../../common/src/mfaUnknownReason')

// Hovers the info icon on the OIDC row containing the text, and returns its tooltip
const openMfaDetails = (rowText) => {
  // Note: realHover aims a real mouse at screen coordinates, and the grid's auto-height rows move
  //       as they scroll in, so it can land on the wrong row. Send the hover to the icon instead.
  cy.contains('[data-cy="oidc-login-details"]', rowText)
    .find('[data-cy="mfa-details-button"]')
    .trigger('mouseover', { scrollBehavior: 'center' })
  return cy.get('[data-cy="mfa-details"]').should('be.visible')
}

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
        cy.get('[data-cy="mfa-signal"]').should('have.text', MFA_LABELS.signal.label)
        cy.get('[data-cy="phishing-resistant"]').should('not.exist')
        // Nothing to add to a plain MFA signal, so no info icon
        cy.get('[data-cy="mfa-details-button"]').should('not.exist')
      })

    cy.contains('[data-cy="oidc-login-details"]', INSTITUTIONS.PHISHING_RESISTANT.idp_name).within(
      () => {
        cy.get('[data-cy="mfa-signal"]').should('exist')
        cy.get('[data-cy="phishing-resistant"]').should(
          'have.text',
          MFA_LABELS.phishingResistant.label,
        )
      },
    )
    cy.get('[data-cy="phishing-resistant"]').should('have.length', 1)

    cy.contains('[data-cy="oidc-login-details"]', INSTITUTIONS.WITHOUT_MFA.idp_name)
      .should('contain.text', PROVIDER.name)
      .find('[data-cy="mfa-unknown"]')
      .should('have.text', MFA_LABELS.unknown.label)
      .and('have.class', 'MuiChip-colorWarning')

    // CTRL can't tell skipped MFA from MFA the provider didn't report, so no row claims there was none
    cy.contains('No MFA').should('not.exist')
  })

  it('should explain an unknown MFA result and its reason from the info icon', () => {
    cy.login(TestUsers.ORG_ADMIN.email)
    cy.visit('/audit-logs')

    // Note: every reason is covered in common/src/mfaUnknownReason.test.ts, so this checks one
    openMfaDetails(TestOIDC.INSTITUTIONS.WITHOUT_MFA.idp_name).within(() => {
      cy.get('[data-cy="mfa-unknown-reason"]').should('have.text', MFA_UNKNOWN_REASONS.NOT_COUNTED)
      cy.get('[data-cy="mfa-reason-detail"]').should(
        'have.text',
        `acr: ${TestOIDC.ACR.PASSWORD_ONLY}`,
      )
    })
  })

  it('should explain phishing-resistant MFA from the info icon', () => {
    cy.login(TestUsers.ORG_ADMIN.email)
    cy.visit('/audit-logs')

    openMfaDetails(TestOIDC.INSTITUTIONS.PHISHING_RESISTANT.idp_name).within(() => {
      cy.contains(MFA_LABELS.phishingResistant.meaning)
      cy.get('[data-cy="mfa-unknown-reason"]').should('not.exist')
    })
  })

  it('should show a login refused for not carrying the MFA signal as blocked', () => {
    cy.login(TestUsers.ORG_ADMIN.email)
    cy.visit('/audit-logs')

    cy.get('[data-cy="login-blocked"]').should('have.length', 1)
    cy.contains('[data-cy="oidc-login-details"]', MFA_LABELS.blocked.label)
      .should('contain.text', TestOIDC.PROVIDER.name)
      .within(() => {
        cy.get('[data-cy="mfa-unknown"]').should('exist')
        cy.get('[data-cy="login-blocked"]').should('have.class', 'MuiChip-colorError')
      })
    openMfaDetails(MFA_LABELS.blocked.label).should('contain.text', MFA_LABELS.blocked.meaning)
  })

  it('should wrap a long acr value inside its tooltip', () => {
    cy.login(TestUsers.ORG_ADMIN.email)
    cy.visit('/audit-logs')

    // The SAML password value has no spaces or hyphens to break at
    openMfaDetails(TestOIDC.INSTITUTIONS.WITHOUT_MFA.idp_name)
    cy.contains('[data-cy="mfa-reason-detail"]', TestOIDC.ACR.PASSWORD_ONLY).then(($detail) => {
      const detail = $detail[0].getBoundingClientRect()
      const tooltip = $detail[0].closest('[role="tooltip"]').getBoundingClientRect()
      expect(detail.right).to.be.at.most(tooltip.right)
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
