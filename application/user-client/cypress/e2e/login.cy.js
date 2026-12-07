/// <reference types="cypress" />

const { TestUsers } = require('../../../common/testing/constants')
const { LOGIN_ERROR_MESSAGE } = require('../../../common/src/validation')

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
    cy.get('[data-cy="login-password"]').type('Passwordwrong67')
    cy.contains('Log In').click()
    cy.contains(LOGIN_ERROR_MESSAGE)
  })

  it('Gets generic error message if password is incorrect (short)', () => {
    cy.visit('/')
    cy.get('[data-cy="login-email"]').type(TestUsers.PARTICIPANT_UNANSWERED.email)
    cy.get('[data-cy="login-password"]').type('short')
    cy.contains('Log In').click()
    cy.contains(LOGIN_ERROR_MESSAGE)
  })

  it('Gets generic error message if user is an admin', () => {
    cy.visit('/')
    cy.get('[data-cy="login-email"]').type(TestUsers.STUDY_ADMIN.email)
    cy.get('[data-cy="login-password"]').type(TestUsers.STUDY_ADMIN.password)
    cy.contains('Log In').click()
    cy.contains(LOGIN_ERROR_MESSAGE)
  })
})
