import type PeopleOnProbationApiClient from '../data/peopleOnProbationApiClient'
import type { DetailsQuery, InviteDetailGroup, MetricsQuery, PageViewRecord } from '../data/model/metrics'
import logger from '../../logger'

function section<T>(result: PromiseSettledResult<T>, name: string): T | null {
  if (result.status === 'fulfilled') return result.value
  logger.error({ err: result.reason, section: name }, 'Failed to load service metrics')
  return null
}

const PAGE_VIEW_BATCH_SIZE = 1000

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

  /** Every signed-in page view in the period, oldest first, fetched from the API in batches. */
  async *pageViewRecords(query: MetricsQuery): AsyncGenerator<PageViewRecord[]> {
    let after: { afterViewedAt: string; afterId: string } | undefined
    const seenCursors = new Set<string>()
    do {
      // Each batch needs the previous batch's position, so they can't be fetched in parallel.
      // eslint-disable-next-line no-await-in-loop
      const batch = await this.client.getPageViewRecords({ ...query, ...after, size: PAGE_VIEW_BATCH_SIZE })
      if (batch.next) {
        if (!batch.content.length) throw new Error('Page view export received an empty batch with a next cursor')
        const cursor = JSON.stringify([batch.next.viewedAt, batch.next.id])
        if (seenCursors.has(cursor)) throw new Error('Page view export received a repeated cursor')
        seenCursors.add(cursor)
      }
      if (batch.content.length) yield batch.content
      after = batch.next ? { afterViewedAt: batch.next.viewedAt, afterId: batch.next.id } : undefined
    } while (after)
  }
}

export type Metrics = Awaited<ReturnType<MetricsService['getMetrics']>>
