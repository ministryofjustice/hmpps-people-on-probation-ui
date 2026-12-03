import type { Express } from 'express'
import request from 'supertest'
import { appWithAllRoutes, createAppSessionCookie } from './testutils/appSetup'
import type { Services } from '../services'
import { adminPreviewSessionCookieName } from '../auth/cookies'
import { createAuthenticatedUserSession, saveAuthenticatedUserSession } from '../auth/sessionStore'

// `chatbotEnabled` is computed once at import time from the feature flag and the
// backend credentials, which are unset under test, so index.test.ts only ever
// exercises the chatbot-off paths. Force it on for this file to cover the routes
// and nav that exist only when the chatbot is live.
jest.mock('../config', () => {
  const actual = jest.requireActual<typeof import('../config')>('../config')
  return { __esModule: true, ...actual, chatbotEnabled: true }
})

let app: Express
let peopleOnProbationService: {
  getFutureAppointments: jest.Mock
  getPastAppointments: jest.Mock
  getSentences: jest.Mock
  getName: jest.Mock
}

beforeEach(() => {
  peopleOnProbationService = {
    getFutureAppointments: jest.fn().mockResolvedValue({ content: [] }),
    getPastAppointments: jest.fn().mockResolvedValue({ content: [] }),
    getSentences: jest.fn().mockResolvedValue({ sentences: [] }),
    getName: jest.fn().mockResolvedValue({ forename: 'Alex' }),
  }

  app = appWithAllRoutes({
    services: {
      peopleOnProbationService,
    } as unknown as Partial<Services>,
  })
})

afterEach(() => {
  jest.resetAllMocks()
})

describe('when the chatbot is live', () => {
  it('GET / renders the account dashboard instead of redirecting to /chat', async () => {
    const response = await request(app)
      .get('/')
      .set('Cookie', await createAppSessionCookie('X123456'))
      .expect('Content-Type', /html/)
      .expect(200)

    expect(response.text).toContain('Check your probation account')
    expect(peopleOnProbationService.getFutureAppointments).toHaveBeenCalledWith('X123456', 0, 50)
  })

  it('GET / shows the AI assistant nav item and points Home at /, not /home', async () => {
    const response = await request(app)
      .get('/')
      .set('Cookie', await createAppSessionCookie('X123456'))
      .expect(200)

    expect(response.text).toMatch(/href="\/chat"[^>]*>\s*AI assistant\s*</)
    expect(response.text).not.toMatch(/>\s*Chat\s*</)
    expect(response.text).not.toContain('href="/home"')
  })

  it('GET /home redirects to /', async () => {
    await request(app)
      .get('/home')
      .set('Cookie', await createAppSessionCookie('X123456'))
      .expect(302)
      .expect('Location', '/')
  })

  it('GET /chat renders the full-screen chat page', async () => {
    const response = await request(app)
      .get('/chat')
      .set('Cookie', await createAppSessionCookie('X123456'))
      .expect('Content-Type', /html/)
      .expect(200)

    expect(response.text).toContain('id="chatbot-root"')
  })

  describe('during admin preview', () => {
    let cookie: string

    beforeEach(async () => {
      const session = createAuthenticatedUserSession({
        userId: 'admin-preview:test-admin',
        previewedByAdmin: 'test-admin',
        adminPreviewSubject: { personReference: 'X123456', startedAt: new Date().toISOString() },
      })
      await saveAuthenticatedUserSession(session)
      cookie = `${adminPreviewSessionCookieName}=${session.id}`
    })

    it('hides the AI assistant link', async () => {
      const response = await request(app).get('/').set('Cookie', cookie).expect(200)
      expect(response.text).toContain('href="/appointments"')
      expect(response.text).not.toContain('href="/chat"')
    })

    it('redirects direct visits to /chat back to the preview dashboard', async () => {
      await request(app).get('/chat').set('Cookie', cookie).expect(302).expect('Location', '/')
      expect(peopleOnProbationService.getName).not.toHaveBeenCalled()
    })

    it.each([
      ['/api/chatbot/chat', { message: 'Hello' }],
      ['/api/chatbot/chat/feedback', { message_id: 'message-1', feedback_type: 'thumbs_up' }],
    ])('forbids direct requests to %s', async (path, body) => {
      await request(app)
        .post(path)
        .set('Cookie', cookie)
        .send(body)
        .expect(403, { error: 'AI assistant is unavailable during admin preview' })
    })
  })
})
