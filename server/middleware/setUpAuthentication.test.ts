import express from 'express'
import request from 'supertest'
import cookieParser from 'cookie-parser'
import setUpAuthentication from './setUpAuthentication'
import buildOneLoginAuthorizeUrl from '../auth/oneLoginAuthorize'
import { getOneLoginPublicJwk } from '../auth/oneLoginKeys'
import { getPeopleOnProbationService } from '../services/peopleOnProbationService'
import { trackServerAnalyticsEvent } from '../services/analyticsService'
import { appSessionCookieName, oneLoginTransactionCookieName } from '../auth/cookies'
import { authenticateOneLoginCallback } from '../auth/oneLoginToken'
import { createOneLoginTransaction, saveOneLoginTransaction } from '../auth/loginTransactionStore'
import setUpWebSession from './setUpWebSession'
import type { AnalyticsDevice } from '../utils/analyticsDevice'
import {
  createAuthenticatedUserSession,
  saveAuthenticatedUserSession,
  getAuthenticatedUserSession,
} from '../auth/sessionStore'
import config from '../config'

jest.mock('../auth/oneLoginAuthorize', () => jest.fn())
jest.mock('../auth/oneLoginToken', () => ({
  authenticateOneLoginCallback: jest.fn(),
}))
jest.mock('../auth/oneLoginKeys', () => ({
  getOneLoginPublicJwk: jest.fn(),
}))
jest.mock('../services/peopleOnProbationService', () => ({
  getPeopleOnProbationService: jest.fn(),
}))
jest.mock('../services/analyticsService', () => ({
  trackServerAnalyticsEvent: jest.fn(),
}))

const mockedBuildOneLoginAuthorizeUrl = buildOneLoginAuthorizeUrl as jest.MockedFunction<
  typeof buildOneLoginAuthorizeUrl
>
const mockedGetOneLoginPublicJwk = getOneLoginPublicJwk as jest.MockedFunction<typeof getOneLoginPublicJwk>
const mockedGetPeopleOnProbationService = getPeopleOnProbationService as jest.MockedFunction<
  typeof getPeopleOnProbationService
>
const mockedTrackServerAnalyticsEvent = trackServerAnalyticsEvent as jest.MockedFunction<
  typeof trackServerAnalyticsEvent
>

describe('setUpAuthentication', () => {
  const localAuth = { ...config.localAuth }

  beforeEach(() => {
    config.localAuth.enabled = localAuth.enabled
    config.localAuth.oneLoginSubject = localAuth.oneLoginSubject
    config.localAuth.email = localAuth.email
    config.localAuth.displayName = localAuth.displayName
    mockedGetOneLoginPublicJwk.mockReturnValue({
      kty: 'RSA',
      n: 'modulus',
      e: 'AQAB',
      kid: 'one-login-key-id',
      use: 'sig',
    })
  })

  afterEach(() => {
    jest.resetAllMocks()
  })

  describe('GET /.well-known/jwks.json', () => {
    it('returns the One Login public JWKS', async () => {
      const app = express()
      app.use(setUpAuthentication())

      await request(app)
        .get('/.well-known/jwks.json')
        .expect('Content-Type', /json/)
        .expect(200)
        .expect({
          keys: [
            {
              kty: 'RSA',
              n: 'modulus',
              e: 'AQAB',
              kid: 'one-login-key-id',
              use: 'sig',
            },
          ],
        })
    })
  })

  function buildApp(analyticsDevice?: AnalyticsDevice) {
    const app = express()
    app.use(cookieParser())
    app.use(setUpWebSession())
    app.post('/device', (req, res) => {
      req.session.analyticsDevice = analyticsDevice
      res.sendStatus(204)
    })
    app.get('/device', (req, res) => res.json(req.session.analyticsDevice ?? null))
    app.use((_req, res, next) => {
      res.render = (_view: string) => res.send('ok')
      next()
    })
    app.use(setUpAuthentication())
    return app
  }

  describe('GET /sign-in/callback device analytics', () => {
    const device: AnalyticsDevice = {
      deviceType: 'mobile',
      os: { name: 'Android', version: '16' },
      deviceModel: 'Pixel',
      browser: { name: 'Chrome' },
    }

    beforeEach(() => {
      jest.mocked(authenticateOneLoginCallback).mockResolvedValue({
        userId: 'one-login-user',
        idToken: 'id-token',
        email: 'user@example.com',
        phoneNumber: undefined,
        displayName: undefined,
      })
      const registeredUser = { id: 'registered-user-id', personReference: 'X123456', status: 'ACTIVE' }
      mockedGetPeopleOnProbationService.mockReturnValue({
        getCurrentRegisteredUser: jest.fn().mockResolvedValue(registeredUser),
        completeOneLoginRegistration: jest.fn().mockResolvedValue(registeredUser),
      } as unknown as ReturnType<typeof getPeopleOnProbationService>)
    })

    it('attaches stashed details only to the first successful login and clears the web session', async () => {
      const agent = request.agent(buildApp(device))
      await agent.post('/device').expect(204)
      const signIn = async () => {
        const transaction = createOneLoginTransaction()
        await saveOneLoginTransaction(transaction)
        await agent
          .get('/sign-in/callback')
          .query({ code: 'code', state: transaction.state })
          .set('Cookie', `${oneLoginTransactionCookieName}=${transaction.id}`)
          .expect(302)
          .expect('Location', '/welcome?returnTo=%2F')
      }
      await signIn()
      await signIn()

      const logins = mockedTrackServerAnalyticsEvent.mock.calls
        .map(([event]) => event)
        .filter(event => event.eventName === 'login_succeeded')
      expect(logins).toHaveLength(2)
      expect(logins[0]).toMatchObject({
        deviceType: 'mobile',
        properties: { registeredUserStatus: 'ACTIVE', os: device.os, deviceModel: 'Pixel', browser: device.browser },
      })
      expect(logins[1]).not.toHaveProperty('deviceType')
      expect(logins[1].properties).toEqual({ registeredUserStatus: 'ACTIVE' })
      await agent.get('/device').expect('null')

      const sessionStarts = mockedTrackServerAnalyticsEvent.mock.calls
        .map(([event]) => event)
        .filter(event => event.eventName === 'session_started')
      expect(sessionStarts).toHaveLength(2)
      sessionStarts.forEach(event => {
        expect(event).not.toHaveProperty('deviceType')
        expect(event.properties).toBeUndefined()
      })
    })

    it('sends login_succeeded without device fields when JavaScript did not capture them', async () => {
      const transaction = createOneLoginTransaction()
      await saveOneLoginTransaction(transaction)
      await request(buildApp())
        .get('/sign-in/callback')
        .query({ code: 'code', state: transaction.state })
        .set('Cookie', `${oneLoginTransactionCookieName}=${transaction.id}`)
        .expect(302)
      expect(mockedTrackServerAnalyticsEvent).toHaveBeenCalledWith({
        eventName: 'login_succeeded',
        sessionId: transaction.id,
        pagePath: '/sign-in/callback',
        userId: 'registered-user-id',
        properties: { registeredUserStatus: 'ACTIVE' },
      })
    })

    it('never attaches device fields to registration and discards the stash after success', async () => {
      const agent = request.agent(buildApp(device))
      await agent.post('/device').expect(204)
      const transaction = createOneLoginTransaction(undefined, 'invite-token')
      await saveOneLoginTransaction(transaction)
      await agent
        .get('/sign-in/callback')
        .query({ code: 'code', state: transaction.state })
        .set('Cookie', `${oneLoginTransactionCookieName}=${transaction.id}`)
        .expect(302)
      expect(mockedTrackServerAnalyticsEvent).toHaveBeenCalledWith({
        eventName: 'registration_succeeded',
        sessionId: transaction.id,
        pagePath: '/sign-in/callback',
        userId: 'registered-user-id',
        properties: { registeredUserStatus: 'ACTIVE' },
      })
      await agent.get('/device').expect('null')
    })

    it('retains the stashed details when sign-in fails so the visitor can retry', async () => {
      const agent = request.agent(buildApp(device))
      await agent.post('/device').expect(204)
      const transaction = createOneLoginTransaction()
      await saveOneLoginTransaction(transaction)
      await agent
        .get('/sign-in/callback')
        .query({ error: 'access_denied' })
        .set('Cookie', `${oneLoginTransactionCookieName}=${transaction.id}`)
        .expect(302)
      await agent.get('/device').expect(device)
      expect(mockedTrackServerAnalyticsEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          eventName: 'login_failed',
          properties: { failureReason: 'callback_error_or_missing_params' },
        }),
      )
    })
  })

  describe('GET /session-timeout', () => {
    it('renders the session-timeout page when there is no app session cookie', async () => {
      await request(buildApp()).get('/session-timeout').expect(200)

      expect(mockedTrackServerAnalyticsEvent).not.toHaveBeenCalled()
    })

    it('deletes the session, clears the cookie, and fires session_ended when there is a valid app session cookie', async () => {
      const session = createAuthenticatedUserSession({
        userId: 'user-id',
        email: 'user@example.com',
        registeredUserDetails: {
          id: 'registered-user-id',
          personReference: 'X123456',
          status: 'ACTIVE',
          createdAt: '2026-01-01T00:00:00Z',
        },
      })
      await saveAuthenticatedUserSession(session)

      await request(buildApp())
        .get('/session-timeout')
        .set('Cookie', `${appSessionCookieName}=${session.id}`)
        .expect(200)
        .expect('Set-Cookie', new RegExp(`${appSessionCookieName}=;`))

      expect(await getAuthenticatedUserSession(session.id)).toBeNull()
      expect(mockedTrackServerAnalyticsEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          eventName: 'session_ended',
          sessionId: session.id,
          userId: 'registered-user-id',
        }),
      )
    })
  })

  describe('POST /session/keep-alive', () => {
    it('returns unauthorized when there is no app session cookie', async () => {
      const app = express()
      app.use(cookieParser())
      app.use(setUpAuthentication())

      await request(app).post('/session/keep-alive').expect(401)
    })

    it('refreshes the app session when there is a valid app session cookie', async () => {
      const app = express()
      app.use(cookieParser())
      app.use(setUpAuthentication())

      const session = createAuthenticatedUserSession({
        userId: 'user-id',
        email: 'user@example.com',
      })
      await saveAuthenticatedUserSession(session)

      await request(app)
        .post('/session/keep-alive')
        .set('Cookie', `${appSessionCookieName}=${session.id}`)
        .expect(204)
        .expect('Set-Cookie', new RegExp(`${appSessionCookieName}=`))
    })
  })

  describe('GET /sign-out', () => {
    beforeEach(() => {
      // Short-circuits the redirect before it needs to reach GOV.UK One
      // Login's discovery document, keeping these tests network-free.
      config.localAuth.enabled = true
    })

    it('fires session_ended with the real session id and userId when there is a valid session', async () => {
      const session = createAuthenticatedUserSession({
        userId: 'one-login-subject',
        email: 'user@example.com',
        registeredUserDetails: {
          id: 'registered-user-id',
          personReference: 'X123456',
          status: 'ACTIVE',
          createdAt: '2026-01-01T00:00:00Z',
        },
      })
      await saveAuthenticatedUserSession(session)

      await request(buildApp())
        .get('/sign-out')
        .set('Cookie', `${appSessionCookieName}=${session.id}`)
        .expect(302)
        .expect('Location', '/')

      expect(mockedTrackServerAnalyticsEvent).toHaveBeenCalledWith(
        expect.objectContaining({
          eventName: 'session_ended',
          sessionId: session.id,
          userId: 'registered-user-id',
        }),
      )
      expect(await getAuthenticatedUserSession(session.id)).toBeNull()
    })

    it('does not fire session_ended when there is no session', async () => {
      await request(buildApp()).get('/sign-out').expect(302).expect('Location', '/')

      expect(mockedTrackServerAnalyticsEvent).not.toHaveBeenCalled()
    })
  })

  describe('GET /sign-in/start', () => {
    it('redirects to /invite-expired when the invite is invalid or genuinely expired', async () => {
      mockedGetPeopleOnProbationService.mockReturnValue({
        validateRegistrationInvite: jest.fn().mockRejectedValue({ responseStatus: 410 }),
      } as unknown as ReturnType<typeof getPeopleOnProbationService>)

      await request(buildApp()).get('/sign-in/start?token=old-token').expect(302).expect('Location', '/invite-expired')

      expect(mockedTrackServerAnalyticsEvent).toHaveBeenCalledWith(
        expect.objectContaining({ eventName: 'registration_failed' }),
      )
      expect(mockedBuildOneLoginAuthorizeUrl).not.toHaveBeenCalled()
    })

    it('continues to One Login instead of showing invite-expired when the CRN is already registered', async () => {
      mockedGetPeopleOnProbationService.mockReturnValue({
        validateRegistrationInvite: jest.fn().mockRejectedValue({
          responseStatus: 409,
          data: { errorCode: 'USER_ALREADY_REGISTERED' },
        }),
      } as unknown as ReturnType<typeof getPeopleOnProbationService>)
      mockedBuildOneLoginAuthorizeUrl.mockResolvedValue(new URL('https://one-login.example/authorize'))

      await request(buildApp())
        .get('/sign-in/start?token=old-token')
        .expect(302)
        .expect('Location', 'https://one-login.example/authorize')

      expect(mockedTrackServerAnalyticsEvent).not.toHaveBeenCalledWith(
        expect.objectContaining({ eventName: 'registration_failed' }),
      )
      expect(mockedBuildOneLoginAuthorizeUrl).toHaveBeenCalledWith(
        expect.objectContaining({ registrationInviteToken: undefined }),
      )
    })
  })

  describe('GET /local/sign-in', () => {
    it('redirects to sign-in error when local sign-in fails with a falsy error', async () => {
      config.localAuth.enabled = true
      config.localAuth.oneLoginSubject = 'one-login-subject'

      mockedGetPeopleOnProbationService.mockReturnValue({
        getCurrentRegisteredUser: jest.fn().mockRejectedValue(null),
      } as unknown as ReturnType<typeof getPeopleOnProbationService>)

      await request(buildApp()).get('/local/sign-in').expect(302).expect('Location', '/sign-in-error')
    })
  })
})
