import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { Router } from 'express'
import config from '../config'
import adminAccessGuard from '../auth/adminAccessGuard'
import type { Services } from '../services'
import { getReleaseNotes } from '../utils/releaseNotes'
import metricsView from '../utils/metricsView'
import { metricsDate } from '../utils/metricsFilters'
import logger from '../../logger'
import {
  RECORDS_PAGE_SIZE,
  inviteRecordsTable,
  isRecordListKey,
  recordList,
  recordsPagination,
  userRecordsTable,
} from '../utils/metricsRecords'
import { csvLine, PAGE_VIEWS_CSV_HEADER, pageViewCsvLine } from '../utils/pageViewsCsv'
import type { PageViewRecord } from '../data/model/metrics'

function advanceMonth(month: string, offset: number): string {
  const date = new Date(`${month}-01T12:00:00Z`)
  date.setUTCMonth(date.getUTCMonth() + offset)
  return date.toISOString().slice(0, 7)
}

export function metricsDateRange(query: Record<string, unknown>, now = new Date()) {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(now)
  const currentMonth = today.slice(0, 7)
  const monthFrom = query.monthFrom === undefined ? advanceMonth(currentMonth, -11) : query.monthFrom
  const monthTo = query.monthTo === undefined ? currentMonth : query.monthTo
  const validMonth = (value: unknown): value is string =>
    typeof value === 'string' && /^(?!0000)\d{4}-(0[1-9]|1[0-2])$/.test(value)
  let error: string | undefined
  if (!validMonth(monthFrom) || !validMonth(monthTo)) {
    error = 'Select valid From month and To month values in YYYY-MM format'
  } else if (monthFrom > monthTo) {
    error = 'From month must be on or before To month'
  } else if (monthTo >= advanceMonth(monthFrom, 12)) {
    error = 'Select a range of at most 12 months'
  } else if (monthTo > currentMonth) {
    error = 'Select months on or before the current month'
  }

  const months: string[] = []
  if (!error && typeof monthFrom === 'string' && typeof monthTo === 'string') {
    for (let month = monthFrom; month <= monthTo; month = advanceMonth(month, 1)) months.push(month)
  }
  const options = Array.from({ length: 120 }, (_, i) => advanceMonth(currentMonth, -i))
  // Keep even invalid string selections visible so errors can be corrected.
  const buildOptions = (selected: unknown) => {
    const values = typeof selected === 'string' && !options.includes(selected) ? [selected, ...options] : options
    return values.map(value => ({
      value,
      text: validMonth(value)
        ? new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'Europe/London' }).format(
            new Date(`${value}-01T12:00:00Z`),
          )
        : value,
      selected: value === selected,
    }))
  }
  const end =
    typeof monthTo === 'string' && !error
      ? new Date(new Date(`${advanceMonth(monthTo, 1)}-01T12:00:00Z`).getTime() - 86400000).toISOString().slice(0, 10)
      : undefined
  let to = end
  if (to && to > today) to = today
  return {
    monthFrom,
    monthTo,
    months,
    error,
    fromMonthOptions: buildOptions(monthFrom),
    toMonthOptions: buildOptions(monthTo),
    from: !error ? `${monthFrom}-01` : undefined,
    to,
  }
}

const generatedAtNow = () =>
  new Intl.DateTimeFormat('en-GB', { dateStyle: 'long', timeStyle: 'long', timeZone: 'Europe/London' }).format(
    new Date(),
  )

export default function adminMetricsRoutes(services: {
  metricsService: Pick<
    Services['metricsService'],
    'getMetrics' | 'getRegisteredUsers' | 'getUsersLoggedIn' | 'getInvites' | 'pageViewRecords'
  >
  auditService?: Pick<Services['auditService'], 'logAdminMetricsRecordsViewed' | 'logAdminMetricsPageViewsDownloaded'>
}): Router {
  const router = Router()
  router.use((req, res, next) => (config.features.metricsDashboard ? next() : res.sendStatus(404)))
  router.use(adminAccessGuard())

  router.get('/records/:list', async (req, res) => {
    const { list: key } = req.params
    if (!isRecordListKey(key)) return res.sendStatus(404)
    const list = recordList(key)
    const range = metricsDateRange(req.query)
    const rangeQuery = new URLSearchParams({ monthFrom: String(range.monthFrom), monthTo: String(range.monthTo) })
    const backHref = `/admin/metrics?${rangeQuery}#${list.tab}`
    const page =
      typeof req.query.page === 'string' && /^[1-9]\d{0,5}$/.test(req.query.page) ? Number(req.query.page) : 1
    const allTime = req.query.allTime === 'true'
    const href = (forAllTime: boolean, params: Record<string, string> = {}) =>
      `/admin/metrics/records/${key}?${new URLSearchParams({
        ...Object.fromEntries(rangeQuery),
        ...(forAllTime ? { allTime: 'true' } : {}),
        ...params,
      })}`
    // Shared by the success and API-failure views, so both show the right period and range switch.
    const view = { list, backHref, generatedAt: generatedAtNow(), ...range, allTime, toggleHref: href(!allTime) }
    if (range.error) return res.render('pages/admin/metricsRecords', view)

    const query = { from: range.from, to: range.to, page: page - 1, size: RECORDS_PAGE_SIZE, allTime }
    const caption = allTime
      ? `${list.title}, all time`
      : `${list.title}, ${metricsDate(range.from)} to ${metricsDate(range.to)}`
    let result
    try {
      if (list.tab === 'logins') {
        const users =
          key === 'registered-users'
            ? await services.metricsService.getRegisteredUsers(query)
            : await services.metricsService.getUsersLoggedIn(query)
        result = {
          page: users.page,
          count: users.content.length,
          table: userRecordsTable(caption, users.content, allTime),
        }
      } else {
        const invites = await services.metricsService.getInvites(list.group, query)
        result = {
          page: invites.page,
          count: invites.content.length,
          table: inviteRecordsTable(caption, invites.content),
        }
      }
    } catch (err) {
      logger.error({ err, list: key }, 'Failed to load service metrics records')
      return res.render('pages/admin/metricsRecords', { ...view, unavailable: true })
    }

    const who = res.locals.adminUser?.username
    if (services.auditService && who) {
      try {
        await services.auditService.logAdminMetricsRecordsViewed({
          who,
          correlationId: req.id,
          details: { list: key, from: range.from, to: range.to, allTime, page, records: result.count },
        })
      } catch (err) {
        logger.warn({ err }, 'Failed to send admin metrics records audit event')
      }
    }

    const firstRecord = (page - 1) * RECORDS_PAGE_SIZE + 1
    return res.render('pages/admin/metricsRecords', {
      ...view,
      total: result.page.totalElements,
      table: result.table,
      firstRecord,
      lastRecord: firstRecord + result.count - 1,
      firstPageHref: href(allTime),
      pagination: recordsPagination(result.page, page, n => href(allTime, { page: String(n) })),
    })
  })

  router.get('/page-views.csv', async (req, res, next) => {
    const range = metricsDateRange(req.query)
    if (range.error) {
      const rangeQuery = new URLSearchParams({ monthFrom: String(range.monthFrom), monthTo: String(range.monthTo) })
      return res.redirect(`/admin/metrics?${rangeQuery}`)
    }
    const batches = services.metricsService.pageViewRecords({ from: range.from, to: range.to })
    let first: IteratorResult<PageViewRecord[]>
    try {
      first = await batches.next()
    } catch (err) {
      logger.error({ err }, 'Failed to download page views')
      return next(err)
    }

    const who = res.locals.adminUser?.username
    if (services.auditService && who) {
      try {
        await services.auditService.logAdminMetricsPageViewsDownloaded({
          who,
          correlationId: req.id,
          details: { from: range.from, to: range.to },
        })
      } catch (err) {
        logger.warn({ err }, 'Failed to send admin metrics page views download audit event')
      }
    }

    res.setHeader('Content-Type', 'text/csv; charset=utf-8')
    res.setHeader('Content-Disposition', `attachment; filename="page-views-${range.from}-to-${range.to}.csv"`)
    res.setHeader('Cache-Control', 'no-store')
    // The pipeline only asks for the next batch once the response has drained, so a slow download never holds more
    // than a batch or so in memory. It stops on disconnect, and on an API error it destroys the response (headers are
    // already sent) rather than leave a silently incomplete file.
    async function* csvChunks() {
      try {
        yield csvLine(PAGE_VIEWS_CSV_HEADER)
        // eslint-disable-next-line no-await-in-loop
        for (let batch = first; !batch.done; batch = await batches.next()) {
          yield batch.value.map(pageViewCsvLine).join('')
        }
      } finally {
        await batches.return(undefined)
      }
    }
    try {
      await pipeline(Readable.from(csvChunks(), { objectMode: false }), res)
    } catch (err) {
      if (req.destroyed && (err as NodeJS.ErrnoException).code === 'ERR_STREAM_PREMATURE_CLOSE') {
        logger.info('Page views download cancelled by the client')
      } else {
        logger.error({ err }, 'Failed to download page views part way through')
      }
    }
    return undefined
  })

  router.get('/', async (req, res) => {
    const range = metricsDateRange(req.query)
    const filtersApplied = req.query.monthFrom !== undefined || req.query.monthTo !== undefined
    const generatedAt = generatedAtNow()
    if (range.error) {
      return res.render('pages/admin/metrics', { ...range, generatedAt, filtersApplied })
    }
    const metrics = await services.metricsService.getMetrics({ from: range.from, to: range.to })
    return res.render('pages/admin/metrics', {
      ...range,
      generatedAt,
      filtersApplied,
      ...metricsView(metrics, getReleaseNotes(), range.months, { from: range.from, to: range.to }),
    })
  })
  return router
}
