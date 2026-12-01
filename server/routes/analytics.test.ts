import express, { Express } from 'express'
import request from 'supertest'
import cookieParser from 'cookie-parser'
import analyticsRoutes from './analytics'
import { getPeopleOnProbationService } from '../services/peopleOnProbationService'
import { createAppSessionCookie } from './testutils/appSetup'
import { adminPreviewSessionCookieName } from '../auth/cookies'
import { createAuthenticatedUserSession, saveAuthenticatedUserSession } from '../auth/sessionStore'
import config from '../config'
import logger from '../../logger'
import type { AnalyticsEvent } from '../data/peopleOnProbationApiClient'
import setUpWebSession from '../middleware/setUpWebSession'

jest.mock('../../logger', () => ({
  warn: jest.fn(),
  error: jest.fn(),
  info: jest.fn(),
  debug: jest.fn(),
}))

jest.mock('../services/peopleOnProbationService', () => ({
  getPeopleOnProbationService: jest.fn(),
}))

const mockedGetPeopleOnProbationService = getPeopleOnProbationService as jest.MockedFunction<
  typeof getPeopleOnProbationService
>

function buildApp(): Express {
  const app = express()
  app.use(cookieParser())
  app.use(express.json())
  app.use(setUpWebSession())
  app.use('/analytics', analyticsRoutes())
  app.get('/device', (req, res) => res.json(req.session.analyticsDevice ?? null))
  return app
}

// The client never sends sessionId (the server always attaches it — see
// analytics.ts), so the default fixture omits it; tests that need to
// assert the "client sent one anyway, server overwrites it" case pass it
// via overrides explicitly.
function buildEvent(overrides: Partial<AnalyticsEvent> = {}): Partial<AnalyticsEvent> {
  return {
    eventId: 'event-1',
    eventName: 'page_viewed',
    occurredAt: '2026-07-13T10:30:00.000Z',
    application: 'hmpps-people-on-probation-ui',
    deviceType: 'desktop',
    pagePath: '/appointments',
    ...overrides,
  }
}

describe('POST /analytics/events', () => {
  let originalFeatureFlag: boolean
  let postAnalyticsEventMock: jest.Mock

  beforeEach(() => {
    originalFeatureFlag = config.features.analytics
    config.features.analytics = true
    jest.clearAllMocks()
    postAnalyticsEventMock = jest.fn().mockResolvedValue({ eventId: 'event-1' })
    mockedGetPeopleOnProbationService.mockReturnValue({
      postAnalyticsEvent: postAnalyticsEventMock,
    } as unknown as ReturnType<typeof getPeopleOnProbationService>)
  })

  afterEach(() => {
    config.features.analytics = originalFeatureFlag
  })

  it('accepts a valid event and forwards it upstream, with sessionId attached', async () => {
    const app = buildApp()

    await request(app).post('/analytics/events').send(buildEvent()).expect(202)

    expect(postAnalyticsEventMock).toHaveBeenCalledWith({
      ...buildEvent({ deviceType: undefined }),
      sessionId: 'unauthenticated',
    })
  })

  it('accepts events without an optional deviceType', async () => {
    await request(buildApp())
      .post('/analytics/events')
      .send(buildEvent({ deviceType: undefined }))
      .expect(202)
    expect(postAnalyticsEventMock.mock.calls[0][0]).not.toHaveProperty('deviceType')
  })

  it('stashes only sanitised allowlisted fields once in the signed-out web session', async () => {
    const agent = request.agent(buildApp())
    const response = await agent
      .post('/analytics/events')
      .send(
        buildEvent({
          deviceType: 'mobile',
          properties: {
            os: { name: ` \n${'a'.repeat(120)}`, version: 'v'.repeat(70), secret: 'not allowed' },
            deviceModel: 'm'.repeat(150),
            browser: { name: 'b'.repeat(120), version: 'not allowed' },
            screenWidth: 100,
            email: 'not stored',
          },
        }),
      )
      .expect(202)

    expect(String(response.headers['set-cookie'])).toContain('SameSite=Lax')
    const stored = {
      deviceType: 'mobile',
      os: { name: 'a'.repeat(100), version: 'v'.repeat(50) },
      deviceModel: 'm'.repeat(100),
      browser: { name: 'b'.repeat(100) },
    }
    await agent.get('/device').expect(stored)
    await agent
      .post('/analytics/events')
      .send(buildEvent({ deviceType: 'tablet', properties: { os: { name: 'replacement' } } }))
      .expect(202)
    await agent.get('/device').expect(stored)
    expect(postAnalyticsEventMock.mock.calls[0][0]).toMatchObject({ properties: { email: 'not stored' } })
    expect(postAnalyticsEventMock.mock.calls[0][0]).not.toHaveProperty('deviceType')
  })

  it('does not stash invalid or empty device fields', async () => {
    const agent = request.agent(buildApp())
    await agent
      .post('/analytics/events')
      .send({
        ...buildEvent(),
        deviceType: 'invalid',
        properties: { os: { name: 123, version: [] }, deviceModel: ' \n ', browser: { name: {} } },
      })
      .expect(202)
    await agent.get('/device').expect('null')
  })

  it.each(['page_viewed', 'page_exited', 'interaction_clicked', 'login_succeeded'] as const)(
    'strips device fields even from a client-supplied %s event',
    async eventName => {
      await request(buildApp())
        .post('/analytics/events')
        .send(
          buildEvent({
            eventName,
            properties: {
              os: { name: 'Android' },
              deviceModel: 'Pixel',
              browser: { name: 'Chrome' },
              deviceType: 'mobile',
              screenWidth: 1200,
              durationSeconds: 42,
            },
          }),
        )
        .expect(202)
      const event = postAnalyticsEventMock.mock.calls[0][0]
      expect(event).not.toHaveProperty('deviceType')
      expect(event.properties).toEqual({ durationSeconds: 42 })
    },
  )

  it('does not stash device details for signed-in visitors', async () => {
    const cookie = await createAppSessionCookie('X123456')
    const agent = request.agent(buildApp())
    await agent.post('/analytics/events').set('Cookie', cookie).send(buildEvent()).expect(202)
    await agent.get('/device').expect('null')
  })

  it('acks immediately without calling the API client when analytics is disabled by feature flag', async () => {
    config.features.analytics = false
    const app = buildApp()

    await request(app).post('/analytics/events').send(buildEvent()).expect(202)

    expect(mockedGetPeopleOnProbationService).not.toHaveBeenCalled()
  })

  it('returns 400 when the body is empty', async () => {
    const app = buildApp()

    await request(app).post('/analytics/events').send({}).expect(400)
  })

  it('returns 400 when the event is missing required fields', async () => {
    const app = buildApp()

    await request(app).post('/analytics/events').send({ eventName: 'page_viewed' }).expect(400)
  })

  it('accepts an interaction_clicked event with an elementId property and forwards it upstream', async () => {
    const app = buildApp()

    await request(app)
      .post('/analytics/events')
      .send(buildEvent({ eventName: 'interaction_clicked', properties: { elementId: 'add_to_calendar' } }))
      .expect(202)

    const [sentEvent] = postAnalyticsEventMock.mock.calls[0]
    expect(sentEvent.eventName).toBe('interaction_clicked')
    expect(sentEvent.properties).toEqual({ elementId: 'add_to_calendar' })
  })

  it('returns 400 when eventName is not one of the allowed values', async () => {
    const app = buildApp()

    await request(app)
      .post('/analytics/events')
      .send(buildEvent({ eventName: 'something_made_up' as AnalyticsEvent['eventName'] }))
      .expect(400)
  })

  it('returns 502 and logs a warning when the upstream forward fails', async () => {
    postAnalyticsEventMock.mockRejectedValue(new Error('upstream error'))
    const app = buildApp()

    await request(app).post('/analytics/events').send(buildEvent()).expect(502)

    expect(logger.warn).toHaveBeenCalled()
  })

  describe('session and userId enrichment', () => {
    it('attaches the real session id and the backend registered-user id when authenticated', async () => {
      const cookie = await createAppSessionCookie('X123456')
      const realSessionId = cookie.split('=')[1]
      const app = buildApp()

      await request(app).post('/analytics/events').set('Cookie', cookie).send(buildEvent()).expect(202)

      const [sentEvent] = postAnalyticsEventMock.mock.calls[0]
      expect(sentEvent.sessionId).toBe(realSessionId)
      expect(sentEvent.userId).toBe('registered-user-id')
    })

    it('attaches the "unauthenticated" sentinel sessionId (and no userId) when there is no authenticated session', async () => {
      const app = buildApp()

      await request(app).post('/analytics/events').send(buildEvent()).expect(202)

      const [sentEvent] = postAnalyticsEventMock.mock.calls[0]
      expect(sentEvent.sessionId).toBe('unauthenticated')
      expect(sentEvent.userId).toBeUndefined()
    })

    it('ignores any sessionId/userId the client sent and overwrites both based on the server session', async () => {
      const cookie = await createAppSessionCookie('X123456')
      const realSessionId = cookie.split('=')[1]
      const app = buildApp()

      await request(app)
        .post('/analytics/events')
        .set('Cookie', cookie)
        .send(buildEvent({ sessionId: 'client-supplied-session', userId: 'client-supplied-id' }))
        .expect(202)

      const [sentEvent] = postAnalyticsEventMock.mock.calls[0]
      expect(sentEvent.sessionId).toBe(realSessionId)
      expect(sentEvent.userId).toBe('registered-user-id')
    })

    it('never forwards a client-supplied userId on an unauthenticated request', async () => {
      const app = buildApp()

      await request(app)
        .post('/analytics/events')
        .send(buildEvent({ userId: 'attacker-supplied-user-id' }))
        .expect(202)

      const [sentEvent] = postAnalyticsEventMock.mock.calls[0]
      expect(sentEvent.userId).toBeUndefined()
      expect(sentEvent.sessionId).toBe('unauthenticated')
    })

    it('acks immediately without forwarding when the session is an admin preview', async () => {
      const previewSession = createAuthenticatedUserSession({
        userId: 'admin-preview:admin1',
        adminPreviewSubject: { personReference: 'X123456', startedAt: '2026-01-01T00:00:00Z' },
        previewedByAdmin: 'admin1',
      })
      await saveAuthenticatedUserSession(previewSession)
      const cookie = `${adminPreviewSessionCookieName}=${previewSession.id}`
      const app = buildApp()

      await request(app).post('/analytics/events').set('Cookie', cookie).send(buildEvent()).expect(202)

      expect(postAnalyticsEventMock).not.toHaveBeenCalled()
    })

    it('does not forward unknown fields the client adds to the event', async () => {
      const app = buildApp()

      await request(app)
        .post('/analytics/events')
        .send({
          ...buildEvent(),
          crn: 'X123456',
          email: 'someone@example.com',
          adminOverride: true,
        })
        .expect(202)

      const [sentEvent] = postAnalyticsEventMock.mock.calls[0]
      expect(sentEvent).not.toHaveProperty('crn')
      expect(sentEvent).not.toHaveProperty('email')
      expect(sentEvent).not.toHaveProperty('adminOverride')
      expect(sentEvent).toEqual({ ...buildEvent({ deviceType: undefined }), sessionId: 'unauthenticated' })
    })
  })
})
