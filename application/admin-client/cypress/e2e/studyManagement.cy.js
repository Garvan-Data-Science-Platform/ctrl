/// <reference types="cypress" />

const { TestUsers, TestRedcapToken } = require('../../../common/testing/constants')
const { VALIDATION_MESSAGES } = require('../../../common/src/validation')

beforeEach(() => {
  cy.task('reset')
  cy.login(TestUsers.ORG_ADMIN.email)
})

describe('Study management page', () => {
  it('Can access study management page', () => {
    cy.visit('/users')
    cy.get('[data-cy="manage-studies"]').click()
    cy.url().should('contain', '/studies')
  })

  it('Can create a new study', () => {
    cy.visit('/studies')
    cy.get('[data-cy="new-study-button"]').click()
    cy.get('[data-cy="study-name"] input').type('TEST')
    cy.get('[data-cy="study-create"]').click()
    cy.get('[data-cy="study-create"]').should('not.exist')
    cy.contains('TEST').should('exist')
  })

  it('Can edit study name', () => {
    cy.visit('/studies')
    cy.get('[data-cy="edit-name-field"]').should('not.exist')
    cy.get('[data-cy="edit-name"]').eq(1).click()
    cy.get('[data-cy="edit-name-field"] input').clear().type('NEW NAME')
    cy.contains('Save').click()
    cy.contains('NEW NAME').should('exist')
    cy.reload()
    cy.contains('NEW NAME').should('exist')
  })

  it('Can edit study description', () => {
    cy.visit('/studies')
    cy.get('[data-cy="edit-description-field"]').should('not.exist')
    cy.get('[data-cy="edit-description"]').eq(1).click()
    cy.get('[data-cy="edit-description-field"]').type('STUDY DESCRIPTION')
    cy.contains('Save').click()
    cy.contains('STUDY DESCRIPTION').should('exist')
    cy.reload()
    cy.contains('STUDY DESCRIPTION').should('exist')
  })

  it('Can clear study description', () => {
    cy.visit('/studies')
    cy.get('[data-cy="edit-description-field"]').should('not.exist')
    cy.get('[data-cy="edit-description"]').eq(1).click()
    cy.get('[data-cy="edit-description-field"]').type('New Description')
    cy.contains('Save').click()
    cy.get('[data-cy="edit-description"]').eq(1).click()
    cy.get('[data-cy="edit-description-field"] textarea').first().clear()
    cy.contains('Save').click()
    cy.reload()
    cy.contains('New Description').should('not.exist')
    cy.contains('This description appears on the user portal dashboard').should('not.exist')
  })

  it('Can edit advanced settings', () => {
    cy.visit('/studies')
    cy.get('[data-cy="advanced-toggle"]').eq(1).click()
    cy.get('[data-cy="redcapURL"] input').eq(1).type('abc')
    cy.get('[data-cy="redcapToken"] input').eq(1).type(TestRedcapToken)
    cy.get('[data-cy="settings-apply"]').eq(1).should('be.disabled')
    cy.contains(VALIDATION_MESSAGES.URL_OPTIONAL_INVALID).should('exist')
    cy.get('[data-cy="redcapURL"] input').eq(1).clear().type('https://abc.com')
    cy.get('[data-cy="contactUsEmail"] input').eq(1).clear().type('a')
    cy.get('[data-cy="settings-apply"]').eq(1).should('be.disabled')
    cy.contains(VALIDATION_MESSAGES.EMAIL_INVALID).should('exist')
    cy.get('[data-cy="contactUsEmail"] input').eq(1).clear().type('a@b.com')
    cy.get('[data-cy="settings-apply"]').eq(1).click()
    cy.contains('Updated').should('exist')
  })

  it('Cannot give study same name as existing study', () => {
    cy.visit('/studies')
    cy.get('[data-cy="edit-name-field"]').should('not.exist')
    cy.get('[data-cy="edit-name"]').eq(1).click()
    cy.get('[data-cy="edit-name-field"] input').clear().type('Test Study')
    cy.contains('Save').click()
    cy.contains('Study with that name already exists').should('exist')
  })

  it('Redcap import page does not allow API features if not set up', () => {
    cy.visit('/integrations/redcap/survey/import')
    cy.get('[data-cy="study-dropdown"]').click()
    cy.contains('Study 2').click()
    cy.contains('Redcap API is not set up').should('exist')
    cy.contains('Redcap settings').click()
    cy.contains('Redcap API URL').should('exist')
  })

  it('Can delete a study', () => {
    cy.visit('/studies')
    //Change to last study to test behaviour when last study in list is active and deleted
    cy.get('[data-cy="delete-study"]').should('have.length', 4).eq(2).click()
    cy.get('[data-cy="confirm-delete"]').click()
    cy.get('[data-cy="delete-study"]').should('have.length', 3)
    cy.reload()
    cy.get('[data-cy="delete-study"]').should('have.length', 3)
    cy.contains('Empty Study').should('exist')
    cy.get('[data-cy="delete-study"]').should('have.length', 3).eq(0).click()
    cy.get('[data-cy="confirm-delete"]').click()
    cy.get('[data-cy="delete-study"]').should('have.length', 2).eq(0).click()
    cy.get('[data-cy="confirm-delete"]').click()
    cy.get('[data-cy="delete-study"]').should('have.length', 1).eq(0).should('be.disabled')
  })

  it('Can upload a study logo', () => {
    cy.visit('/studies')
    cy.uploadCommonFile('[data-cy="logo-upload"]', 'valid_logo.png')
    cy.contains('Updated logo').should('exist')
    cy.readFile('../common/testing/fixtures/logo_hashes.json').then((data) => {
      cy.get('[data-cy="logo-preview"]')
        .should('be.visible')
        .and('have.attr', 'src')
        .then((src) => {
          cy.request({ url: src, encoding: 'base64' }).then((response) => {
            cy.task('calculateHash', response.body).then((hash) => {
              expect(hash).to.equal(data.validLogoResizedHash)
            })
          })
        })
    })
  })

  it('Can update a study logo', () => {
    cy.visit('/studies')
    // Upload original logo
    cy.uploadCommonFile('[data-cy="logo-upload"]', 'valid_logo.png')
    cy.contains('Updated logo').should('exist')
    cy.readFile('../common/testing/fixtures/logo_hashes.json').then((data) => {
      cy.get('[data-cy="logo-preview"]')
        .should('be.visible')
        .and('have.attr', 'src')
        .then((src) => {
          cy.request({ url: src, encoding: 'base64' }).then((response) => {
            cy.task('calculateHash', response.body).then((hash) => {
              expect(hash).to.equal(data.validLogoResizedHash)
            })
          })
        })
    })

    // Update logo to another image
    cy.uploadCommonFile('[data-cy="logo-upload"]', 'alternate_logo.png')
    cy.contains('Updated logo').should('exist')
    cy.readFile('../common/testing/fixtures/logo_hashes.json').then((data) => {
      cy.get('[data-cy="logo-preview"]')
        .should('be.visible')
        .and('have.attr', 'src')
        .then((src) => {
          cy.request({ url: src, encoding: 'base64' }).then((response) => {
            cy.task('calculateHash', response.body).then((hash) => {
              expect(hash).to.equal(data.alternateLogoResizedHash)
            })
          })
        })
    })
  })

  it('Invalid logo fails to update', () => {
    cy.visit('/studies')
    cy.uploadCommonFile('[data-cy="logo-upload"]', 'invalid_logo.png')
    cy.contains('Failed').should('exist')
    cy.get('[data-cy="logo-preview"]').should('not.exist')
  })

  it('Can delete a study logo', () => {
    cy.visit('/studies')
    // Upload a logo to delete
    cy.uploadCommonFile('[data-cy="logo-upload"]', 'valid_logo.png')
    cy.contains('Updated logo').should('exist')
    cy.readFile('../common/testing/fixtures/logo_hashes.json').then((data) => {
      cy.get('[data-cy="logo-preview"]')
        .should('be.visible')
        .and('have.attr', 'src')
        .then((src) => {
          cy.request({ url: src, encoding: 'base64' }).then((response) => {
            cy.task('calculateHash', response.body).then((hash) => {
              expect(hash).to.equal(data.validLogoResizedHash)
            })
          })
        })
    })

    // test logo delete
    cy.get('[data-cy="logo-delete"]').click()
    cy.contains('Deleted logo').should('exist')
    cy.get('[data-cy="logo-preview"]').should('not.exist')
  })

  it('Should not show token information', () => {
    cy.visit('/studies')
    cy.get('[data-cy="advanced-toggle"]').eq(1).click()
    cy.get('[data-cy="redcapToken"] input').eq(1).type(TestRedcapToken)
    cy.contains(TestRedcapToken).should('not.exist') // due to SensitiveTextField
    cy.get('[data-cy="settings-apply"]').eq(1).click()
    cy.contains(TestRedcapToken).should('not.exist')
  })

  it('validates xss when creating a new study', () => {
    cy.visit('/studies')
    cy.get('[data-cy="new-study-button"]').click()
    cy.get('[data-cy="study-name"] input').type("{{7*7}}<script>alert('xss-study-name')</script>", {
      parseSpecialCharSequences: false,
    })
    cy.contains(VALIDATION_MESSAGES.STUDY_NAME_INVALID).should('exist')
    cy.get('[data-cy="study-create"]').should('be.disabled')
  })

  it('Validates xss study name in advanced settings', () => {
    cy.visit('/studies')
    cy.get('[data-cy="edit-name"]').eq(1).click()
    cy.get('[data-cy="edit-name-field"] input')
      .clear()
      .type("{{7*7}}<script>alert('xss-study-name')</script>", {
        parseSpecialCharSequences: false,
      })
    cy.contains(VALIDATION_MESSAGES.STUDY_NAME_INVALID).should('exist')
    cy.get('[data-cy="edit-name-save"]').should('be.disabled')
  })

  it('Validates xss study description in advanced settings', () => {
    cy.visit('/studies')
    cy.get('[data-cy="edit-description"]').eq(1).click()
    cy.get('[data-cy="edit-description-field"] textarea:visible')
      .clear()
      .type("{{7*7}}<script>alert('xss-description')</script>", {
        parseSpecialCharSequences: false,
      })
    cy.contains(VALIDATION_MESSAGES.STUDY_DESCRIPTION_INVALID).should('exist')
    cy.get('[data-cy="edit-description-save"]').should('be.disabled')
  })

  it('Validates xss email in advanced settings', () => {
    cy.visit('/studies')
    cy.get('[data-cy="advanced-toggle"]').eq(1).click()
    cy.get('[data-cy="contactUsEmail"] input')
      .eq(1)
      .clear()
      .type("{{7*7}}<script>alert('xss-email')</script>", {
        parseSpecialCharSequences: false,
      })
    cy.contains(VALIDATION_MESSAGES.EMAIL_INVALID).should('exist')
    cy.get('[data-cy="settings-apply"]').eq(1).should('be.disabled')
  })

  it('Validates xss URL in advanced settings', () => {
    cy.visit('/studies')
    cy.get('[data-cy="advanced-toggle"]').eq(1).click()
    cy.get('[data-cy="redcapURL"] input').eq(1).type("{{7*7}}<script>alert('xss-url')</script>", {
      parseSpecialCharSequences: false,
    })
    cy.contains(VALIDATION_MESSAGES.URL_OPTIONAL_INVALID).should('exist')
    cy.get('[data-cy="settings-apply"]').eq(1).should('be.disabled')
  })

  it('Validates REDCap token characters', () => {
    cy.visit('/studies')
    cy.get('[data-cy="advanced-toggle"]').eq(1).click()
    cy.get('[data-cy="redcapToken"] input').eq(1).type('a1b2c3')
    // too short therefore cannot apply
    cy.get('[data-cy="settings-apply"]').eq(1).should('be.disabled')
    cy.contains(VALIDATION_MESSAGES.REDCAP_TOKEN_INVALID).should('exist')
    cy.get('[data-cy="redcapToken"] input').eq(1).clear().type(TestRedcapToken)
    // cy.get('[data-cy="settings-apply"]').eq(1).should('be.disabled')
    cy.get('[data-cy="settings-apply"]').eq(1).click()
    cy.contains('Updated').should('exist')
  })
})
