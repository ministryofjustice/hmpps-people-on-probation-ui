import nock from 'nock'
import { AuthenticationClient, InMemoryTokenStore } from '@ministryofjustice/hmpps-auth-clients'
import PeopleOnProbationApiClient from './peopleOnProbationApiClient'
import config from '../config'
import logger from '../../logger'
import metricsFixture, { inviteDetailsFixture, userDetailsFixture } from '../testutils/metrics'

describe('metrics API client', () => {
  const authentication = new AuthenticationClient(config.apis.hmppsAuth, logger, new InMemoryTokenStore())
  const client = new PeopleOnProbationApiClient(authentication)
  beforeEach(() => {
    jest.spyOn(authentication, 'getToken').mockResolvedValue('system-token')
  })
  afterEach(() => {
    nock.cleanAll()
    jest.restoreAllMocks()
  })
  const data = metricsFixture()
  it.each([
    ['logins', () => client.getLoginMetrics({ from: data.logins.from, to: data.logins.to }), data.logins, {}],
    ['invites', () => client.getInviteMetrics({ from: data.invites.from, to: data.invites.to }), data.invites, {}],
    ['sessions', () => client.getSessionMetrics({ from: data.sessions.from, to: data.sessions.to }), data.sessions, {}],
    [
      'pages',
      () => client.getPageMetrics({ from: data.pages.from, to: data.pages.to, limit: 10 }),
      data.pages,
      { limit: '10' },
    ],
    [
      'interactions',
      () => client.getInteractionMetrics({ from: data.interactions.from, to: data.interactions.to, limit: 500 }),
      data.interactions,
      { limit: '500' },
    ],
    ['devices', () => client.getDeviceMetrics({ from: data.devices.from, to: data.devices.to }), data.devices, {}],
  ] as const)('fetches %s using system auth and only the specified query', async (endpoint, fetch, response, extra) => {
    const scope = nock(config.apis.peopleOnProbationApi.url, {
      reqheaders: { authorization: 'Bearer system-token' },
    })
      .get(`/v1/metrics/${endpoint}`)
      .query({ from: '2026-07-01', to: '2026-07-31', ...extra })
      .reply(200, response)
    await expect(fetch()).resolves.toEqual(response)
    expect(scope.isDone()).toBe(true)
  })
  it('allows the API default date range', async () => {
    const scope = nock(config.apis.peopleOnProbationApi.url).get('/v1/metrics/logins').reply(200, data.logins)
    await expect(client.getLoginMetrics()).resolves.toEqual(data.logins)
    expect(scope.isDone()).toBe(true)
  })
  it.each([
    ['logins/registered-users', () => client.getRegisteredUserDetails({ from: '2026-07-01', page: 2, size: 20 }), {}],
    ['logins/users-logged-in', () => client.getUsersLoggedInDetails({ from: '2026-07-01', page: 2, size: 20 }), {}],
    [
      'invites/details',
      () => client.getInviteDetails('FAILED', { from: '2026-07-01', page: 2, size: 20 }),
      { group: 'FAILED' },
    ],
  ] as const)('fetches %s records with paging using system auth', async (endpoint, fetch, extra) => {
    const response = endpoint === 'invites/details' ? inviteDetailsFixture() : userDetailsFixture()
    const scope = nock(config.apis.peopleOnProbationApi.url, {
      reqheaders: { authorization: 'Bearer system-token' },
    })
      .get(`/v1/metrics/${endpoint}`)
      .query({ from: '2026-07-01', page: '2', size: '20', ...extra })
      .reply(200, response)
    await expect(fetch()).resolves.toEqual(response)
    expect(scope.isDone()).toBe(true)
  })
})
