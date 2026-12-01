import type PeopleOnProbationApiClient from '../data/peopleOnProbationApiClient'
import type { DetailsQuery, InviteDetailGroup, MetricsQuery } from '../data/model/metrics'
import logger from '../../logger'

function section<T>(result: PromiseSettledResult<T>, name: string): T | null {
  if (result.status === 'fulfilled') return result.value
  logger.error({ err: result.reason, section: name }, 'Failed to load service metrics')
  return null
}

export default class MetricsService {
  constructor(private readonly client: PeopleOnProbationApiClient) {}

  async getMetrics(query: MetricsQuery) {
    const [logins, invites, sessions, pages, interactions, devices] = await Promise.allSettled([
      this.client.getLoginMetrics(query),
      this.client.getInviteMetrics(query),
      this.client.getSessionMetrics(query),
      this.client.getPageMetrics({ ...query, limit: 10 }),
      this.client.getInteractionMetrics(query),
      this.client.getDeviceMetrics(query),
    ])
    return {
      logins: section(logins, 'Logins'),
      invites: section(invites, 'Invites'),
      sessions: section(sessions, 'Sessions'),
      pages: section(pages, 'Pages'),
      interactions: section(interactions, 'Interactions'),
      devices: section(devices, 'Devices'),
    }
  }

  getRegisteredUsers(query: DetailsQuery) {
    return this.client.getRegisteredUserDetails(query)
  }

  getUsersLoggedIn(query: DetailsQuery) {
    return this.client.getUsersLoggedInDetails(query)
  }

  getInvites(group: InviteDetailGroup, query: DetailsQuery) {
    return this.client.getInviteDetails(group, query)
  }
}

export type Metrics = Awaited<ReturnType<MetricsService['getMetrics']>>
