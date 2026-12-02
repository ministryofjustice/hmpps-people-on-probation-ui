import MetricsService from './metricsService'
import PeopleOnProbationApiClient from '../data/peopleOnProbationApiClient'
import metricsFixture from '../testutils/metrics'
import logger from '../../logger'

jest.mock('../data/peopleOnProbationApiClient')
jest.mock('../../logger')

describe('MetricsService', () => {
  const client = new PeopleOnProbationApiClient(null) as jest.Mocked<PeopleOnProbationApiClient>
  const service = new MetricsService(client)
  const query = { from: '2026-07-01', to: '2026-07-31' }
  beforeEach(() => {
    jest.clearAllMocks()
    const data = metricsFixture()
    client.getLoginMetrics.mockResolvedValue(data.logins)
    client.getInviteMetrics.mockResolvedValue(data.invites)
    client.getSessionMetrics.mockResolvedValue(data.sessions)
    client.getPageMetrics.mockResolvedValue(data.pages)
    client.getInteractionMetrics.mockResolvedValue(data.interactions)
    client.getDeviceMetrics.mockResolvedValue(data.devices)
  })
  it('loads all six endpoints with the same range and top ten pages', async () => {
    await expect(service.getMetrics(query)).resolves.toEqual(metricsFixture())
    expect(client.getLoginMetrics).toHaveBeenCalledWith(query)
    expect(client.getInviteMetrics).toHaveBeenCalledWith(query)
    expect(client.getSessionMetrics).toHaveBeenCalledWith(query)
    expect(client.getPageMetrics).toHaveBeenCalledWith({ ...query, limit: 10 })
    expect(client.getInteractionMetrics).toHaveBeenCalledWith(query)
    expect(client.getDeviceMetrics).toHaveBeenCalledWith(query)
  })
  it('keeps successful sections and logs failures', async () => {
    client.getLoginMetrics.mockRejectedValue(new Error('private upstream error'))
    const result = await service.getMetrics(query)
    expect(result).toEqual({ ...metricsFixture(), logins: null })
    expect(logger.error).toHaveBeenCalledWith(
      expect.objectContaining({ section: 'Logins' }),
      'Failed to load service metrics',
    )
  })

  it('fetches page views in batches until there is no next position', async () => {
    const record = { crn: 'X000001', viewedAt: '2026-07-01T10:00:00Z', pagePath: '/', timeOnPageSeconds: 5 }
    client.getPageViewRecords
      .mockResolvedValueOnce({ ...query, content: [record], next: { viewedAt: record.viewedAt, id: 'id-1' } })
      .mockResolvedValueOnce({ ...query, content: [], next: null })
    const batches = []
    for await (const batch of service.pageViewRecords(query)) batches.push(batch)
    expect(batches).toEqual([[record]])
    expect(client.getPageViewRecords).toHaveBeenNthCalledWith(1, { ...query, size: 1000 })
    expect(client.getPageViewRecords).toHaveBeenNthCalledWith(2, {
      ...query,
      afterViewedAt: '2026-07-01T10:00:00Z',
      afterId: 'id-1',
      size: 1000,
    })
  })

  it.each([
    ['id-1', 'id-1'],
    ['id-1', 'id-2', 'id-1'],
  ])('rejects repeated cursors in sequence %j', async (...ids) => {
    const record = { crn: 'X000001', viewedAt: '2026-07-01T10:00:00Z', pagePath: '/', timeOnPageSeconds: 5 }
    client.getPageViewRecords.mockReset().mockRejectedValue(new Error('Unexpected extra request'))
    ids.forEach(id =>
      client.getPageViewRecords.mockResolvedValueOnce({
        ...query,
        content: [record],
        next: { viewedAt: record.viewedAt, id },
      }),
    )
    const batches = service.pageViewRecords(query)
    for (let index = 0; index < ids.length - 1; index += 1) {
      // eslint-disable-next-line no-await-in-loop
      await expect(batches.next()).resolves.toEqual({ done: false, value: [record] })
    }
    await expect(batches.next()).rejects.toThrow('Page view export received a repeated cursor')
    await expect(batches.next()).resolves.toEqual({ done: true, value: undefined })
    expect(client.getPageViewRecords).toHaveBeenCalledTimes(ids.length)
  })

  it('rejects an empty batch with a next cursor without fetching another batch', async () => {
    client.getPageViewRecords.mockReset().mockResolvedValue({
      ...query,
      content: [],
      next: { viewedAt: '2026-07-01T10:00:00Z', id: 'id-1' },
    })
    const batches = service.pageViewRecords(query)
    await expect(batches.next()).rejects.toThrow('Page view export received an empty batch with a next cursor')
    await expect(batches.next()).resolves.toEqual({ done: true, value: undefined })
    expect(client.getPageViewRecords).toHaveBeenCalledTimes(1)
  })

  it('yields the final non-empty batch when there is no next cursor', async () => {
    const record = { crn: 'X000001', viewedAt: '2026-07-01T10:00:00Z', pagePath: '/', timeOnPageSeconds: 5 }
    client.getPageViewRecords.mockReset().mockResolvedValue({ ...query, content: [record], next: null })
    const batches = service.pageViewRecords(query)
    await expect(batches.next()).resolves.toEqual({ done: false, value: [record] })
    await expect(batches.next()).resolves.toEqual({ done: true, value: undefined })
    expect(client.getPageViewRecords).toHaveBeenCalledTimes(1)
  })
})
