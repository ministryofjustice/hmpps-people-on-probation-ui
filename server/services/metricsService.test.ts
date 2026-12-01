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
})
