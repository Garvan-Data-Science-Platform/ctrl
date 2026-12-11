import request from 'supertest'
import { Api } from '../Api'
import prisma from '../PrismaClient'
import { Role } from '@prisma/client'
import {
  createIdToken,
  createJwt,
  createOIDCProviderConfig,
  resetDB,
  seedAuditLogs,
  waitForAuditLog,
} from 'common/testing/TestHelpers'
import { defaultAuditLogsPageSize } from 'common/src/config'
import { generateToken } from '../authentication'
import type { GetAuditLogsResponse } from 'common/types/api/audit-logs'
import { TestUsers, TestStudies, TestOIDC } from 'common/testing/constants'
import { UpdateStudyRequest } from 'common/types/api/studies'
import type {
  LoginRequest,
  OIDCLoginRequest,
  OTPLoginRequest,
  RegisterRequest,
} from 'common/types/api/auth'
import fetchMock from 'fetch-mock'
import { MFA_NOT_CONFIRMED_MESSAGE } from '../utils/oidcAudit'
jest.mock('../config')
import config from '../config'
const api = new Api()
const app = api.app

describe('AuditLogsController', () => {
  let participantToken: string
  let orgAdminToken: string
  let studyAdminToken: string

  const studyName: string = TestStudies.TEST_STUDY.name
  const testStudyId: number = TestStudies.TEST_STUDY.id

  beforeAll(async () => {
    participantToken = await generateToken({ userId: TestUsers.PARTICIPANT_UNANSWERED.id })
    orgAdminToken = await generateToken({ userId: TestUsers.ORG_ADMIN.id })
    studyAdminToken = await generateToken({ userId: TestUsers.STUDY_ADMIN.id })

    api.run()
  })

  beforeEach(async () => {
    await resetDB()
  })

  afterAll(async () => {
    api.stop()
  })

  describe('GET /audit-logs', () => {
    // The newest audit log row, checked to be for the request the test just made
    const latestAuditLog = async (resource: string) => {
      await waitForAuditLog({ resource })
      const response = await request(app)
        .get('/audit-logs?sortBy=id&sortDirection=desc')
        .set({ Authorization: `Bearer ${orgAdminToken}` })
      expect(response.status).toBe(200)
      const body: GetAuditLogsResponse = response.body
      expect(body.data[0].resource).toBe(resource)
      return body.data[0]
    }

    // An OTP for the unanswered participant, valid for a minute, with code 1223
    const createOTPToken = () =>
      prisma.oTPToken.create({
        data: {
          code: '1223',
          expiresAt: new Date(new Date().getTime() + 1000 * 60),
          id: 'abc123',
          userId: TestUsers.PARTICIPANT_UNANSWERED.id,
        },
      })

    describe('Authentication and authorisation', () => {
      it('should not allow unauthorised access', async () => {
        const response = await request(app).get('/audit-logs')
        expect(response.status).toBe(401)
      })
      it('should not allow Participants to access', async () => {
        const response = await request(app)
          .get('/audit-logs')
          .set({ Authorization: `Bearer ${participantToken}` })
        expect(response.status).toBe(401)
      })
      it('should allow Organisation Admins to access', async () => {
        const response = await request(app)
          .get('/audit-logs')
          .set({ Authorization: `Bearer ${orgAdminToken}` })
        expect(response.status).toBe(200)
      })
      it('should allow Study Admins to access', async () => {
        const response = await request(app)
          .get('/audit-logs')
          .set({ Authorization: `Bearer ${studyAdminToken}` })
        expect(response.status).toBe(200)
      })
    })

    describe('Default behaviour', () => {
      it('should return default length sorted data and total count when no query params are provided', async () => {
        await seedAuditLogs(55)
        const response = await request(app)
          .get('/audit-logs')
          .set({ Authorization: `Bearer ${studyAdminToken}` })
        expect(response.status).toBe(200)
        const body: GetAuditLogsResponse = response.body
        expect(body).toHaveProperty('data')
        expect(body.data).toHaveLength(defaultAuditLogsPageSize)
        expect(body).toHaveProperty('total')
        expect(body.total).toBe(55)
      })
      it('should handle empty db table gracefully', async () => {
        const response = await request(app)
          .get('/audit-logs')
          .set({ Authorization: `Bearer ${studyAdminToken}` })
        expect(response.status).toBe(200)
        const body: GetAuditLogsResponse = response.body
        expect(body).toHaveProperty('data')
        expect(body.data).toHaveLength(0)
        expect(body).toHaveProperty('total')
        expect(body.total).toBe(0)
      })
      it('should always return accurate total count regardless of _end param', async () => {
        await seedAuditLogs(55)
        const response = await request(app)
          .get(`/audit-logs?_end=${defaultAuditLogsPageSize}`)
          .set({ Authorization: `Bearer ${studyAdminToken}` })
        expect(response.status).toBe(200)
        const body: GetAuditLogsResponse = response.body
        expect(body).toHaveProperty('data')
        expect(body.data).toHaveLength(defaultAuditLogsPageSize)
        expect(body).toHaveProperty('total')
        expect(body.total).toBe(55)
      })
    })

    describe('Pagination', () => {
      it('should accept pagination params and serve correct data', async () => {
        const seedSize = 55
        const start = 5
        const end = 10
        await seedAuditLogs(seedSize)
        const response = await request(app)
          .get(`/audit-logs?_start=${start}&_end=${end}`)
          .set({ Authorization: `Bearer ${studyAdminToken}` })
        expect(response.status).toBe(200)
        const body: GetAuditLogsResponse = response.body
        expect(body).toHaveProperty('data')
        expect(body.data).toHaveLength(end - start)
        expect(body.data[0].id).toBe(1 + start)
        expect(
          body.data[
            start - 1 // account for 0 index
          ].id,
        ).toBe(end)
      })
      it('should handle non-numeric params gracefully', async () => {
        const response = await request(app)
          .get('/audit-logs?_start=foo&_end=bar')
          .set({ Authorization: `Bearer ${studyAdminToken}` })
        expect(response.status).toBe(422)
      })
      it('should handle negative params gracefully', async () => {
        const responseNegativeStart = await request(app)
          .get('/audit-logs?_start=-10&_end=20')
          .set({ Authorization: `Bearer ${studyAdminToken}` })
        expect(responseNegativeStart.status).toBe(422)
        const responseNegativeEnd = await request(app)
          .get('/audit-logs?_start=10&_end=-20')
          .set({ Authorization: `Bearer ${studyAdminToken}` })
        expect(responseNegativeEnd.status).toBe(422)
      })
      it('should handle reversed bounds (_end < _start) gracefully', async () => {
        const response = await request(app)
          .get('/audit-logs?_start=30&_end=10')
          .set({ Authorization: `Bearer ${studyAdminToken}` })
        expect(response.status).toBe(422)
      })
      it('should return an empty array if _start is greater than total number of records', async () => {
        const seedSize = 5
        await seedAuditLogs(seedSize)
        const response = await request(app)
          .get('/audit-logs?_start=50&_end=100')
          .set({ Authorization: `Bearer ${studyAdminToken}` })
        expect(response.status).toBe(200)
        const body: GetAuditLogsResponse = response.body
        expect(body).toHaveProperty('data')
        expect(body.data).toHaveLength(0)
        expect(body).toHaveProperty('total')
        expect(body.total).toBe(seedSize)
      })
    })

    describe('Sorting', () => {
      it('should accept sortDirection asc', async () => {
        const seedSize = 5
        await seedAuditLogs(seedSize)
        const response = await request(app)
          .get('/audit-logs?sortBy=id&sortDirection=asc')
          .set({ Authorization: `Bearer ${studyAdminToken}` })
        expect(response.status).toBe(200)
        const body: GetAuditLogsResponse = response.body
        expect(body).toHaveProperty('data')
        expect(body.data[0].id).toBe(1)
      })
      it('should accept sortDirection desc', async () => {
        const seedSize = 5
        await seedAuditLogs(seedSize)
        const response = await request(app)
          .get('/audit-logs?sortBy=id&sortDirection=desc')
          .set({ Authorization: `Bearer ${studyAdminToken}` })
        expect(response.status).toBe(200)
        const body: GetAuditLogsResponse = response.body
        expect(body).toHaveProperty('data')
        expect(body.data[0].id).toBe(seedSize)
      })
      it('should accept sorting params and handle errors (incorrect field)', async () => {
        const seedSize = 5
        await seedAuditLogs(seedSize)
        const response = await request(app)
          .get('/audit-logs?sortBy=totallyFakeField')
          .set({ Authorization: `Bearer ${studyAdminToken}` })
        expect(response.status).toBe(422)
      })
    })

    describe('Param combinations', () => {
      it('should accept combinations of sorting and pagination params and apply them', async () => {
        const seedSize = 55
        const start = 5
        const end = 10
        await seedAuditLogs(seedSize)
        const response = await request(app)
          .get(`/audit-logs?_start=${start}&_end=${end}&sortBy=id&sortDirection=desc`)
          .set({ Authorization: `Bearer ${studyAdminToken}` })
        expect(response.status).toBe(200)
        const body: GetAuditLogsResponse = response.body
        expect(body).toHaveProperty('data')
        expect(body.data).toHaveLength(end - start)
        expect(body.data[0].id).toBe(seedSize - start)
        expect(
          body.data[
            start - 1 // account for 0 index
          ].id,
        ).toBe(seedSize - end + 1) // account for 0 index
      })
    })

    describe('Sensitive information', () => {
      it('should not show sensitive token information in payloads', async () => {
        // Update a redcapToken
        // Check test study exists
        const existingStudy = await prisma.study.findFirst({
          where: { name: studyName },
        })

        expect(existingStudy?.name).toBe(studyName)

        const updatedRedcapToken = 'SuperSecretTokenInfo'

        const patchResponse = await request(app)
          .patch(`/studies/${testStudyId}`)
          .set({ Authorization: `Bearer ${orgAdminToken}` })
          .send({ redcapToken: updatedRedcapToken } as UpdateStudyRequest)
        expect(patchResponse.status).toBe(204)
        await waitForAuditLog({ resource: 'studies' })

        // Check Audit Logs
        const response = await request(app)
          .get('/audit-logs?sortBy=id&sortDirection=desc')
          .set({ Authorization: `Bearer ${studyAdminToken}` })
        expect(response.status).toBe(200)
        const body: GetAuditLogsResponse = response.body
        expect(body).toHaveProperty('data')
        expect(body.data[0].requestBody).not.toContain(updatedRedcapToken)
      })

      it('should obscure sensitive token information in payloads', async () => {
        // Update a redcapToken
        // Check test study exists
        const existingStudy = await prisma.study.findFirst({
          where: { name: studyName },
        })

        expect(existingStudy?.name).toBe(studyName)

        const updatedRedcapToken = 'SuperSecretTokenInfo'
        const obscuredRedcapToken = '\"redcapToken\":\"***\"' // eslint-disable-line no-useless-escape
        const patchResponse = await request(app)
          .patch(`/studies/${testStudyId}`)
          .set({ Authorization: `Bearer ${orgAdminToken}` })
          .send({ redcapToken: updatedRedcapToken } as UpdateStudyRequest)
        expect(patchResponse.status).toBe(204)
        await waitForAuditLog({ resource: 'studies' })

        // Check Audit Logs
        const response = await request(app)
          .get('/audit-logs?sortBy=id&sortDirection=desc')
          .set({ Authorization: `Bearer ${studyAdminToken}` })
        expect(response.status).toBe(200)
        const body: GetAuditLogsResponse = response.body
        expect(body).toHaveProperty('data')
        expect(body.data[0].requestBody).toContain(obscuredRedcapToken)
      })

      it('should obscure sensitive password information in payloads', async () => {
        // Register a user
        const registerRequest: RegisterRequest = {
          email: 'johndoe@example.com',
          firstName: 'John',
          lastName: 'Doe',
          password: 'Loginforbogusperson1',
          role: Role.Participant,
        }

        const postResponse = await request(app)
          .post('/auth/register')
          .set({ Authorization: `Bearer ${orgAdminToken}` })
          .send(registerRequest)
        expect(postResponse.status).toEqual(201)
        await waitForAuditLog({ resource: 'auth/register' })

        const obscuredPassword = '\"password\":\"***\"' // eslint-disable-line no-useless-escape
        const safeEmail = '\"email\":\"johndoe@example.com\"' // eslint-disable-line no-useless-escape

        // Check Audit Logs
        const response = await request(app)
          .get('/audit-logs?sortBy=id&sortDirection=desc')
          .set({ Authorization: `Bearer ${studyAdminToken}` })
        expect(response.status).toBe(200)
        const body: GetAuditLogsResponse = response.body
        expect(body).toHaveProperty('data')
        expect(body.data[0].requestBody).toContain(obscuredPassword)
        expect(body.data[0].requestBody).toContain(safeEmail)
      })

      it('should obscure sensitive otp information in payloads', async () => {
        await createOTPToken()
        const loginRequest: OTPLoginRequest = {
          otp_code: '1223',
          otp_token: 'abc123',
        }
        const loginResponse = await request(app).post('/auth/login/otp').send(loginRequest)
        expect(loginResponse.ok).toBe(true)
        await waitForAuditLog({ resource: 'auth/login/otp' })

        const obscuredCode = '\"otp_code\":\"***\"' // eslint-disable-line no-useless-escape
        const obscuredToken = '\"otp_token\":\"***\"' // eslint-disable-line no-useless-escape

        // Check Audit Logs
        const response = await request(app)
          .get('/audit-logs?sortBy=id&sortDirection=desc')
          .set({ Authorization: `Bearer ${studyAdminToken}` })
        expect(response.status).toBe(200)
        const body: GetAuditLogsResponse = response.body
        expect(body).toHaveProperty('data')
        expect(body.data[0].requestBody).toContain(obscuredCode)
        expect(body.data[0].requestBody).toContain(obscuredToken)
      })
    })

    describe('OIDC logins', () => {
      const { ACR, CUSTOM_MFA_CLAIM, INSTITUTIONS, OTHER_PROVIDER, PROVIDER } = TestOIDC
      const loginRequest: OIDCLoginRequest = {
        code: '123',
        provider: PROVIDER.name,
        redirect_uri: 'redirect',
      }
      // Logs in through a mocked provider. Discovery fails when discoveryFails is set, the token
      // response carries idToken when given, and userinfo returns email. otherProviders are configured
      // but never logged in through.
      const loginViaOIDC = ({
        providerConfig = {},
        otherProviders = [],
        issuer = PROVIDER.providerUrl,
        discoveryFails = false,
        idToken,
        email = TestUsers.ORG_ADMIN.email,
        clientType,
      }: {
        providerConfig?: Parameters<typeof createOIDCProviderConfig>[0]
        otherProviders?: ReturnType<typeof createOIDCProviderConfig>[]
        issuer?: string
        discoveryFails?: boolean
        idToken?: string
        email?: string
        clientType?: string
      }) => {
        jest.replaceProperty(config, 'oidc', [
          createOIDCProviderConfig(providerConfig),
          ...otherProviders,
        ])
        const tokenResponse =
          idToken === undefined
            ? { access_token: '123' }
            : { access_token: '123', id_token: idToken }
        fetchMock.removeRoutes()
        fetchMock
          .mockGlobal()
          .route(
            `${PROVIDER.providerUrl}/.well-known/openid-configuration`,
            discoveryFails
              ? { status: 502, body: 'Bad Gateway' }
              : {
                  issuer,
                  token_endpoint: 'http://token',
                  userinfo_endpoint: 'http://userinfo',
                },
          )
          .route('http://token', tokenResponse)
          .route('http://userinfo', { email })

        const login = request(app).post('/auth/login/oidc')
        return clientType
          ? login.set({ 'x-client-type': clientType }).send(loginRequest)
          : login.send(loginRequest)
      }

      afterEach(() => {
        jest.restoreAllMocks()
      })

      it('should record the provider, user, institution and MFA signal', async () => {
        const claims = { acr: ACR.REFEDS_MFA, auth_time: 1800000000, ...INSTITUTIONS.WITH_MFA }
        const loginResponse = await loginViaOIDC({ idToken: createIdToken(claims) })
        expect(loginResponse.status).toBe(200)

        const auditLog = await latestAuditLog('auth/login/oidc')
        expect(auditLog.success).toBe(true)
        expect(auditLog.userId).toBe(TestUsers.ORG_ADMIN.id)
        expect(auditLog.meta).toHaveProperty('oidc', {
          provider: PROVIDER.name,
          claims,
          mfaSignal: true,
        })
      })

      it('should record an unknown MFA result and still log the user in when no MFA value arrives', async () => {
        const loginResponse = await loginViaOIDC({
          idToken: createIdToken({ acr: ACR.PASSWORD_ONLY }),
        })
        expect(loginResponse.status).toBe(200)

        const auditLog = await latestAuditLog('auth/login/oidc')
        expect(auditLog.success).toBe(true)
        expect(auditLog.meta).toHaveProperty('oidc', {
          provider: PROVIDER.name,
          claims: { acr: ACR.PASSWORD_ONLY },
          mfaSignal: false,
        })
      })

      it.each([
        ["the provider's own acr", ACR.CUSTOM_MFA],
        ['the built-in REFEDS acr', ACR.REFEDS_MFA],
      ])('should count %s when the provider adds MFA values', async (_case, acr) => {
        const loginResponse = await loginViaOIDC({
          providerConfig: { additionalMfaSignalValues: { acr: [ACR.CUSTOM_MFA] } },
          idToken: createIdToken({ acr }),
        })
        expect(loginResponse.status).toBe(200)

        const auditLog = await latestAuditLog('auth/login/oidc')
        expect(auditLog.meta).toHaveProperty('oidc', {
          provider: PROVIDER.name,
          claims: { acr },
          mfaSignal: true,
        })
      })

      it("should not count another provider's MFA values", async () => {
        const loginResponse = await loginViaOIDC({
          otherProviders: [
            createOIDCProviderConfig({
              ...OTHER_PROVIDER,
              additionalMfaSignalValues: { acr: [ACR.CUSTOM_MFA] },
            }),
          ],
          idToken: createIdToken({ acr: ACR.CUSTOM_MFA }),
        })
        expect(loginResponse.status).toBe(200)

        const auditLog = await latestAuditLog('auth/login/oidc')
        expect(auditLog.meta).toHaveProperty('oidc', {
          provider: PROVIDER.name,
          claims: { acr: ACR.CUSTOM_MFA },
          mfaSignal: false,
        })
      })

      it('should record a matching custom MFA claim without its value', async () => {
        const loginResponse = await loginViaOIDC({
          providerConfig: {
            additionalMfaSignalValues: { customClaims: { [CUSTOM_MFA_CLAIM]: [true] } },
          },
          idToken: createIdToken({ [CUSTOM_MFA_CLAIM]: true }),
        })
        expect(loginResponse.status).toBe(200)

        const auditLog = await latestAuditLog('auth/login/oidc')
        expect(auditLog.meta).toHaveProperty('oidc', {
          provider: PROVIDER.name,
          claims: {},
          customMfaClaims: { [CUSTOM_MFA_CLAIM]: 'matched' },
          mfaSignal: true,
        })
      })

      it('should still log the user in when a custom MFA claim is not sent', async () => {
        const loginResponse = await loginViaOIDC({
          providerConfig: {
            additionalMfaSignalValues: { customClaims: { [CUSTOM_MFA_CLAIM]: [true] } },
          },
          idToken: createIdToken(),
        })
        expect(loginResponse.status).toBe(200)

        const auditLog = await latestAuditLog('auth/login/oidc')
        expect(auditLog.meta).toHaveProperty('oidc', {
          provider: PROVIDER.name,
          claims: {},
          customMfaClaims: { [CUSTOM_MFA_CLAIM]: 'not-sent' },
          mfaSignal: false,
        })
      })

      it('should record an acr with the wrong type and still log the user in', async () => {
        const loginResponse = await loginViaOIDC({
          idToken: createIdToken({ acr: [ACR.REFEDS_MFA] }),
        })
        expect(loginResponse.status).toBe(200)

        const auditLog = await latestAuditLog('auth/login/oidc')
        expect(auditLog.meta).toHaveProperty('oidc', {
          provider: PROVIDER.name,
          claims: {},
          malformedClaims: ['acr'],
          mfaSignal: false,
        })
      })

      it('should record why there are no claims when the ID token is missing', async () => {
        const loginResponse = await loginViaOIDC({})
        expect(loginResponse.status).toBe(200)

        const auditLog = await latestAuditLog('auth/login/oidc')
        expect(auditLog.meta).toHaveProperty('oidc', {
          provider: PROVIDER.name,
          claimsError: 'No ID token in the token response',
          mfaSignal: false,
        })
      })

      it('should still log the user in when the ID token cannot be read', async () => {
        const loginResponse = await loginViaOIDC({ idToken: createJwt('not json') })
        expect(loginResponse.status).toBe(200)

        const auditLog = await latestAuditLog('auth/login/oidc')
        expect(auditLog.meta).toHaveProperty('oidc', {
          provider: PROVIDER.name,
          claimsError: 'ID token is not a valid JWT',
          mfaSignal: false,
        })
      })

      it('should not record claims from an ID token issued to another client', async () => {
        const loginResponse = await loginViaOIDC({
          idToken: createIdToken({ aud: 'other-client', acr: ACR.REFEDS_MFA }),
        })
        expect(loginResponse.status).toBe(200)

        const auditLog = await latestAuditLog('auth/login/oidc')
        expect(auditLog.meta).toHaveProperty('oidc', {
          provider: PROVIDER.name,
          claimsError: 'ID token audience does not include this client',
          mfaSignal: false,
        })
      })

      // Auth0's issuer ends in a slash. The token is checked against discovery, not providerUrl.
      it('should read the claims when the discovered issuer has a trailing slash', async () => {
        const issuer = `${PROVIDER.providerUrl}/`
        const loginResponse = await loginViaOIDC({
          issuer,
          idToken: createIdToken({ iss: issuer, acr: ACR.REFEDS_MFA }),
        })
        expect(loginResponse.status).toBe(200)

        const auditLog = await latestAuditLog('auth/login/oidc')
        expect(auditLog.meta).toHaveProperty('oidc', {
          provider: PROVIDER.name,
          claims: { acr: ACR.REFEDS_MFA },
          mfaSignal: true,
        })
      })

      // Postgres rejects both in jsonb, which would lose the row
      it.each([
        ['a NUL character', `${ACR.REFEDS_MFA}\u0000`],
        ['a lone surrogate', `${ACR.REFEDS_MFA}\ud800`],
      ])('should still save the row when the acr contains %s', async (_case, acr) => {
        const loginResponse = await loginViaOIDC({ idToken: createIdToken({ acr }) })
        expect(loginResponse.status).toBe(200)

        const auditLog = await latestAuditLog('auth/login/oidc')
        expect(auditLog.meta).toHaveProperty('oidc', {
          provider: PROVIDER.name,
          claims: {},
          malformedClaims: ['acr'],
          mfaSignal: false,
        })
      })

      it('should record an expired ID token and still log the user in', async () => {
        const loginResponse = await loginViaOIDC({
          idToken: createIdToken({ exp: Math.floor(Date.now() / 1000) - 60 }),
        })
        expect(loginResponse.status).toBe(200)

        const auditLog = await latestAuditLog('auth/login/oidc')
        expect(auditLog.success).toBe(true)
        expect(auditLog.meta).toHaveProperty('oidc', {
          provider: PROVIDER.name,
          claimsError: 'ID token has expired',
          mfaSignal: false,
        })
      })

      it('should record the provider of a failed login from an unregistered email', async () => {
        const loginResponse = await loginViaOIDC({
          idToken: createIdToken({ acr: ACR.REFEDS_MFA }),
          email: TestUsers.UNREGISTERED.email,
        })
        expect(loginResponse.status).toBe(401)

        const auditLog = await latestAuditLog('auth/login/oidc')
        expect(auditLog.success).toBe(false)
        expect(auditLog.userId).toBeNull()
        expect(auditLog.meta).toHaveProperty('oidc', {
          provider: PROVIDER.name,
          claims: { acr: ACR.REFEDS_MFA },
          mfaSignal: true,
        })
      })

      it('should record the user of a participant rejected by the admin portal', async () => {
        const loginResponse = await loginViaOIDC({
          idToken: createIdToken(),
          email: TestUsers.PARTICIPANT_UNANSWERED.email,
          clientType: 'admin-client',
        })
        expect(loginResponse.status).toBe(401)

        const auditLog = await latestAuditLog('auth/login/oidc')
        expect(auditLog.success).toBe(false)
        expect(auditLog.userId).toBe(TestUsers.PARTICIPANT_UNANSWERED.id)
      })

      it('should keep personal claims from the ID token out of the audit log', async () => {
        const loginResponse = await loginViaOIDC({
          idToken: createIdToken({
            email: TestUsers.ORG_ADMIN.email,
            name: 'Jane Citizen',
            'https://example.org/upstream': 'upstream profile',
          }),
        })
        expect(loginResponse.status).toBe(200)

        const auditLog = await latestAuditLog('auth/login/oidc')
        expect(auditLog.meta).toEqual({
          resourceId: '',
          url: '/auth/login/oidc',
          method: 'POST',
          oidc: { provider: PROVIDER.name, claims: {}, mfaSignal: false },
        })
      })

      it('should obscure the one-time login code in payloads', async () => {
        const loginResponse = await loginViaOIDC({ idToken: createIdToken() })
        expect(loginResponse.status).toBe(200)

        const auditLog = await latestAuditLog('auth/login/oidc')
        expect(auditLog.requestBody).toContain('"code":"***"')
        expect(auditLog.requestBody).toContain(`"provider":"${PROVIDER.name}"`)
      })

      describe('when the provider requires the MFA signal', () => {
        const providerConfig = { requireMfaSignal: true }

        it('should refuse a login without the MFA signal and record who it was', async () => {
          const loginResponse = await loginViaOIDC({
            providerConfig,
            idToken: createIdToken({ acr: ACR.PASSWORD_ONLY }),
          })
          expect(loginResponse.status).toBe(401)
          expect(loginResponse.body.details).toBe(MFA_NOT_CONFIRMED_MESSAGE)

          const auditLog = await latestAuditLog('auth/login/oidc')
          expect(auditLog.success).toBe(false)
          expect(auditLog.userId).toBe(TestUsers.ORG_ADMIN.id)
          expect(auditLog.meta).toHaveProperty('oidc', {
            provider: PROVIDER.name,
            claims: { acr: ACR.PASSWORD_ONLY },
            mfaSignal: false,
            blockedWithoutMfaSignal: true,
          })
        })

        it('should refuse a login whose ID token cannot be read', async () => {
          const loginResponse = await loginViaOIDC({
            providerConfig,
            idToken: createJwt('not json'),
          })
          expect(loginResponse.status).toBe(401)
          expect(loginResponse.body.details).toBe(MFA_NOT_CONFIRMED_MESSAGE)

          const auditLog = await latestAuditLog('auth/login/oidc')
          expect(auditLog.meta).toHaveProperty('oidc', {
            provider: PROVIDER.name,
            claimsError: 'ID token is not a valid JWT',
            mfaSignal: false,
            blockedWithoutMfaSignal: true,
          })
        })

        it('should refuse an unregistered email without the MFA signal with the same message', async () => {
          const loginResponse = await loginViaOIDC({
            providerConfig,
            idToken: createIdToken(),
            email: TestUsers.UNREGISTERED.email,
          })
          expect(loginResponse.status).toBe(401)
          expect(loginResponse.body.details).toBe(MFA_NOT_CONFIRMED_MESSAGE)

          const auditLog = await latestAuditLog('auth/login/oidc')
          expect(auditLog.userId).toBeNull()
          expect(auditLog.meta).toHaveProperty('oidc.blockedWithoutMfaSignal', true)
        })

        it.each([
          ['the REFEDS MFA acr', ACR.REFEDS_MFA],
          ['the REFEDS phishing-resistant MFA acr', ACR.REFEDS_MFA_PHR],
        ])('should let a login with %s through', async (_case, acr) => {
          const loginResponse = await loginViaOIDC({
            providerConfig,
            idToken: createIdToken({ acr }),
          })
          expect(loginResponse.status).toBe(200)

          const auditLog = await latestAuditLog('auth/login/oidc')
          expect(auditLog.success).toBe(true)
          expect(auditLog.meta).toHaveProperty('oidc', {
            provider: PROVIDER.name,
            claims: { acr },
            mfaSignal: true,
          })
        })

        it.each([
          ["the provider's own acr", { acr: ACR.CUSTOM_MFA }],
          ['the built-in REFEDS acr', { acr: ACR.REFEDS_MFA }],
          ['a matching custom claim', { [CUSTOM_MFA_CLAIM]: true }],
        ])('should let a login with %s through', async (_case, claims) => {
          const loginResponse = await loginViaOIDC({
            providerConfig: {
              ...providerConfig,
              additionalMfaSignalValues: {
                acr: [ACR.CUSTOM_MFA],
                customClaims: { [CUSTOM_MFA_CLAIM]: [true] },
              },
            },
            idToken: createIdToken(claims),
          })
          expect(loginResponse.status).toBe(200)

          const auditLog = await latestAuditLog('auth/login/oidc')
          expect(auditLog.success).toBe(true)
          expect(auditLog.meta).toHaveProperty('oidc.mfaSignal', true)
        })

        it.each([
          ['a custom MFA claim that was not sent', {}],
          ['an acr with the wrong type', { acr: [ACR.REFEDS_MFA] }],
        ])('should refuse a login with %s', async (_case, claims) => {
          const loginResponse = await loginViaOIDC({
            providerConfig: {
              ...providerConfig,
              additionalMfaSignalValues: { customClaims: { [CUSTOM_MFA_CLAIM]: [true] } },
            },
            idToken: createIdToken(claims),
          })
          expect(loginResponse.status).toBe(401)
          expect(loginResponse.body.details).toBe(MFA_NOT_CONFIRMED_MESSAGE)

          const auditLog = await latestAuditLog('auth/login/oidc')
          expect(auditLog.success).toBe(false)
          expect(auditLog.meta).toHaveProperty('oidc.blockedWithoutMfaSignal', true)
        })

        it('should still refuse an unregistered email that has the MFA signal', async () => {
          const loginResponse = await loginViaOIDC({
            providerConfig,
            idToken: createIdToken({ acr: ACR.REFEDS_MFA }),
            email: TestUsers.UNREGISTERED.email,
          })
          expect(loginResponse.status).toBe(401)
          expect(loginResponse.body.details).toBe('This email is not registered with CTRL.')

          const auditLog = await latestAuditLog('auth/login/oidc')
          expect(auditLog.success).toBe(false)
          expect(auditLog.meta).toHaveProperty('oidc.mfaSignal', true)
          expect(auditLog.meta).not.toHaveProperty('oidc.blockedWithoutMfaSignal')
        })

        it('should still refuse a participant on the admin portal that has the MFA signal', async () => {
          const loginResponse = await loginViaOIDC({
            providerConfig,
            idToken: createIdToken({ acr: ACR.REFEDS_MFA }),
            email: TestUsers.PARTICIPANT_UNANSWERED.email,
            clientType: 'admin-client',
          })
          expect(loginResponse.status).toBe(401)
          expect(loginResponse.body.details).toBe('User does not have admin privileges')

          const auditLog = await latestAuditLog('auth/login/oidc')
          expect(auditLog.success).toBe(false)
          expect(auditLog.meta).toHaveProperty('oidc.mfaSignal', true)
          expect(auditLog.meta).not.toHaveProperty('oidc.blockedWithoutMfaSignal')
        })

        it('should not mark a login as blocked when it fails before the ID token is read', async () => {
          const loginResponse = await loginViaOIDC({ providerConfig, discoveryFails: true })
          expect(loginResponse.status).toBe(500)

          const auditLog = await latestAuditLog('auth/login/oidc')
          expect(auditLog.success).toBe(false)
          expect(auditLog.meta).toHaveProperty('oidc', {
            provider: PROVIDER.name,
            mfaSignal: false,
          })
        })
      })
    })

    describe('Password and OTP logins', () => {
      it('should record the user of a password login', async () => {
        const loginRequest: LoginRequest = {
          email: TestUsers.ORG_ADMIN.email,
          password: TestUsers.ORG_ADMIN.password,
        }

        const loginResponse = await request(app)
          .post('/auth/login')
          .set({ 'x-client-type': 'admin-client' })
          .send(loginRequest)
        expect(loginResponse.status).toBe(200)

        const auditLog = await latestAuditLog('auth/login')
        expect(auditLog.success).toBe(true)
        expect(auditLog.userId).toBe(TestUsers.ORG_ADMIN.id)
      })

      it('should record the user of a failed password login', async () => {
        const loginRequest: LoginRequest = {
          email: TestUsers.ORG_ADMIN.email,
          password: 'Wrongpassword1',
        }

        const loginResponse = await request(app)
          .post('/auth/login')
          .set({ 'x-client-type': 'admin-client' })
          .send(loginRequest)
        expect(loginResponse.status).toBe(401)

        const auditLog = await latestAuditLog('auth/login')
        expect(auditLog.success).toBe(false)
        expect(auditLog.userId).toBe(TestUsers.ORG_ADMIN.id)
      })

      it('should record the user of a login to a locked account', async () => {
        await prisma.user.update({
          where: { id: TestUsers.ORG_ADMIN.id },
          data: { lockedUntil: new Date(Date.now() + 60 * 60 * 1000) },
        })
        const loginRequest: LoginRequest = {
          email: TestUsers.ORG_ADMIN.email,
          password: TestUsers.ORG_ADMIN.password,
        }

        const loginResponse = await request(app)
          .post('/auth/login')
          .set({ 'x-client-type': 'admin-client' })
          .send(loginRequest)
        expect(loginResponse.status).toBe(401)
        expect(loginResponse.body.details).toContain('Account locked until')

        const auditLog = await latestAuditLog('auth/login')
        expect(auditLog.success).toBe(false)
        expect(auditLog.userId).toBe(TestUsers.ORG_ADMIN.id)
      })

      it('should not record a user for a login with an unregistered email', async () => {
        const loginRequest: LoginRequest = {
          email: TestUsers.UNREGISTERED.email,
          password: TestUsers.ORG_ADMIN.password,
        }

        const loginResponse = await request(app)
          .post('/auth/login')
          .set({ 'x-client-type': 'admin-client' })
          .send(loginRequest)
        expect(loginResponse.status).toBe(401)

        const auditLog = await latestAuditLog('auth/login')
        expect(auditLog.success).toBe(false)
        expect(auditLog.userId).toBeNull()
      })

      it('should record the user of an OTP login', async () => {
        await createOTPToken()
        const loginRequest: OTPLoginRequest = {
          otp_code: '1223',
          otp_token: 'abc123',
        }

        const loginResponse = await request(app).post('/auth/login/otp').send(loginRequest)
        expect(loginResponse.ok).toBe(true)

        const auditLog = await latestAuditLog('auth/login/otp')
        expect(auditLog.success).toBe(true)
        expect(auditLog.userId).toBe(TestUsers.PARTICIPANT_UNANSWERED.id)
      })

      it('should record the user of a failed OTP login', async () => {
        await createOTPToken()
        const loginRequest: OTPLoginRequest = {
          otp_code: '9999',
          otp_token: 'abc123',
        }

        const loginResponse = await request(app).post('/auth/login/otp').send(loginRequest)
        expect(loginResponse.status).toBe(401)

        const auditLog = await latestAuditLog('auth/login/otp')
        expect(auditLog.success).toBe(false)
        expect(auditLog.userId).toBe(TestUsers.PARTICIPANT_UNANSWERED.id)
      })
    })
  })
})
