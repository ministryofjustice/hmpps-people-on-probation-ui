import http from 'node:http'
import type { AddressInfo } from 'node:net'
import express from 'express'
import request from 'supertest'
import jwt from 'jsonwebtoken'
import adminMetricsRoutes, { metricsDateRange } from './adminMetrics'
import config from '../config'
import nunjucksSetup from '../utils/nunjucksSetup'
import setUpWebSession from '../middleware/setUpWebSession'
import metricsFixture, { inviteDetailsFixture, userDetailsFixture } from '../testutils/metrics'
import type { Services } from '../services'
import type { PageViewRecord } from '../data/model/metrics'
import { getReleaseNotes } from '../utils/releaseNotes'

jest.mock('../utils/releaseNotes', () => ({
  getReleaseNotes: jest.fn(() => [
    {
      prodDate: '2026-07-01',
      feature: 'Example feature',
      description: 'A feature',
      featureFlag: '',
      pages: ['/example'],
      pr: '#123',
    },
  ]),
}))

describe('metrics month filter', () => {
  const now = new Date('2026-07-15T10:00:00Z')
  it('defaults to the last twelve calendar months and caps the end at today', () => {
    expect(metricsDateRange({}, now)).toMatchObject({
      from: '2025-08-01',
      to: '2026-07-15',
      error: undefined,
    })
    expect(metricsDateRange({}, now).months).toHaveLength(12)
  })
  it('uses UK calendar dates around midnight', () => {
    expect(metricsDateRange({}, new Date('2026-06-30T23:30:00Z'))).toMatchObject({
      monthTo: '2026-07',
      to: '2026-07-01',
    })
  })
  it('maps leap months and accepts exactly 12 months', () => {
    expect(metricsDateRange({ monthFrom: '2024-02', monthTo: '2024-02' }, now)).toMatchObject({
      from: '2024-02-01',
      to: '2024-02-29',
    })
    const range = metricsDateRange({ monthFrom: '2025-08', monthTo: '2026-07' }, now)
    expect(range.error).toBeUndefined()
    expect(range.months).toHaveLength(12)
  })
  it.each([
    { monthFrom: '2026-1' },
    { monthTo: '2026-13' },
    { monthFrom: '0000-01' },
    { monthFrom: '' },
    { monthFrom: ['2026-01'] },
    { monthTo: { value: '2026-01' } },
    { monthFrom: '2026-07', monthTo: '2026-06' },
    { monthFrom: '2025-07', monthTo: '2026-07' },
    { monthFrom: '2026-07', monthTo: '2026-08' },
  ])('rejects invalid input %j', query => {
    expect(metricsDateRange(query, now).error).toBeDefined()
  })
  it('explains the 12 month limit when the range is too long', () => {
    expect(metricsDateRange({ monthFrom: '2025-07', monthTo: '2026-07' }, now).error).toBe(
      'Select a range of at most 12 months',
    )
  })
})

describe('GET /admin/metrics', () => {
  let originalFeatures: typeof config.features
  let originalRestrict: boolean
  let originalRoles: string[]
  beforeEach(() => {
    jest.clearAllMocks()
    originalFeatures = { ...config.features }
    originalRestrict = config.adminRestrictByUsername
    originalRoles = config.adminAuthorisedRoles
    config.features.metricsDashboard = true
    config.adminRestrictByUsername = false
    config.adminAuthorisedRoles = ['ADMIN_PREVIEW']
  })
  afterEach(() => {
    Object.assign(config.features, originalFeatures)
    config.adminRestrictByUsername = originalRestrict
    config.adminAuthorisedRoles = originalRoles
  })
  function buildApp(role: string | null = 'ROLE_ADMIN_PREVIEW') {
    const app = express()
    nunjucksSetup(app)
    app.use(setUpWebSession())
    app.use((req, res, next) => {
      if (role)
        res.locals.adminUser = {
          username: 'admin',
          authSource: 'auth',
          token: jwt.sign({ authorities: [role] }, 'test'),
        }
      next()
    })
    const getMetrics = jest
      .fn<ReturnType<Services['metricsService']['getMetrics']>, []>()
      .mockResolvedValue(metricsFixture())
    const metricsService = {
      getMetrics,
      getRegisteredUsers: jest.fn().mockResolvedValue(userDetailsFixture()),
      getUsersLoggedIn: jest.fn().mockResolvedValue(userDetailsFixture()),
      getInvites: jest.fn().mockResolvedValue(inviteDetailsFixture()),
      pageViewRecords: jest.fn(),
    }
    const auditService = {
      logAdminMetricsRecordsViewed: jest.fn().mockResolvedValue(undefined),
      logAdminMetricsPageViewsDownloaded: jest.fn().mockResolvedValue(undefined),
    }
    app.use('/admin/metrics', adminMetricsRoutes({ metricsService, auditService }))
    return { app, getMetrics, metricsService, auditService }
  }
  it('renders every section, releases, formatted values and sortable tables', async () => {
    const { app, getMetrics } = buildApp()
    const response = await request(app).get('/admin/metrics?monthFrom=2026-07&monthTo=2026-07').expect(200)
    expect(getMetrics).toHaveBeenCalledWith({ from: '2026-07-01', to: '2026-07-31' })
    for (const text of [
      'Service metrics',
      'Logins',
      'Invites',
      'Sessions',
      'Pages',
      'Interactions',
      'Shows clicks on all links and tabs, selected buttons, and openings of selected expandable sections. Prefixes show where a link is: nav_ (navigation), footer_ (footer), tab_ (tabs), pagination_ (page navigation) and link_ (page content). Results are grouped by element and page.',
      'Sign-ins by device',
      'Releases',
      'Features released',
      'Example feature',
      'Features launched by month',
      'Pixel',
      'Not available',
      '1,234',
      '1 min 44 s',
      '10.0%',
      '1 July 2026',
      'Data generated at',
    ])
      expect(response.text).toContain(text)
    expect(response.text).toMatch(/<span class="app-stat-card__value [^"]*">200<\/span>\s*Logins/)
    expect(response.text.match(/data-module="moj-sortable-table"/g)).toHaveLength(2)
    expect(response.text).toContain('href="#releases"')
    expect(response.text).toContain('id="releases"')
  })
  it('returns 404 with the feature disabled', async () => {
    config.features.metricsDashboard = false
    const { app, getMetrics } = buildApp()
    await request(app).get('/admin/metrics').expect(404)
    expect(getMetrics).not.toHaveBeenCalled()
    expect(getReleaseNotes).not.toHaveBeenCalled()
  })
  it('redirects signed-out visitors and denies the wrong role', async () => {
    await request(buildApp(null).app).get('/admin/metrics').expect(302).expect('Location', '/admin/sign-in')
    await request(buildApp('ROLE_OTHER').app).get('/admin/metrics').expect(302).expect('Location', '/admin/auth-error')
  })
  it('links to the production Grafana dashboards and Developer Portal pages', async () => {
    const response = await request(buildApp().app).get('/admin/metrics').expect(200)
    expect(response.text).toContain('Other monitoring tools')
    for (const service of ['hmpps-people-on-probation-ui', 'hmpps-people-on-probation-api']) {
      expect(response.text).toContain(
        `golden-signals?var-namespace=hmpps-people-on-probation-prod&amp;orgId=1&amp;var-service=${service}`,
      )
      expect(response.text).toContain(`var-workload=${service}"`)
      expect(response.text).toContain(
        `developer-portal.hmpps.service.justice.gov.uk/components/${service}/environment/prod`,
      )
    }
    expect(response.text.match(/target="_blank" rel="noopener noreferrer"/g)).toHaveLength(6)
  })
  it('shows monthly figures as charts with a toggle to the table', async () => {
    const response = await request(buildApp().app).get('/admin/metrics').expect(200)
    for (const id of [
      'monthly-logins',
      'monthly-invites',
      'monthly-sessions',
      'monthly-page-views',
      'monthly-page-users',
      'monthly-releases',
    ]) {
      expect(response.text).toMatch(new RegExp(`name="view-${id}" type="radio" value="chart" checked`))
      expect(response.text).toContain(`name="view-${id}" type="radio" value="table"`)
    }
    expect(response.text).toContain('View monthly invites as')
    expect(response.text).toMatch(/name="size-monthly-logins" type="radio" value="small" checked/)
    expect(response.text).toContain('name="size-monthly-logins" type="radio" value="large"')
    expect(response.text).toContain('<div class="app-bar-chart__plot"><svg class="app-bar-chart__svg"')
    expect(response.text).toMatch(
      /href="data:image\/svg\+xml;charset=utf-8,[^"]+" download="monthly-logins-[a-z0-9-]+\.svg"/,
    )
    expect(response.text).toContain('Monthly views of the top 10 pages')
    expect(response.text).not.toContain('Selected period')
    expect(response.text).not.toContain('Top pages:')
    expect(response.text).not.toContain('the selected period')
    expect(response.text).toContain('class="app-bar-chart__svg"')
    expect(response.text).toContain('class="app-metrics-view__table app-metrics-table"')
  })
  it('keeps selections and skips API calls when dates are invalid', async () => {
    const { app, getMetrics } = buildApp()
    const response = await request(app).get('/admin/metrics?monthFrom=2026-07&monthTo=2026-06').expect(200)
    expect(response.text).toContain('From month must be on or before To month')
    expect(response.text).toContain('value="2026-07" selected')
    expect(response.text).toContain('value="2026-06" selected')
    expect(getMetrics).not.toHaveBeenCalled()
  })
  it('renders successful sections alongside safe failed-section messages', async () => {
    const { app, getMetrics } = buildApp()
    getMetrics.mockResolvedValue({ ...metricsFixture(), logins: null })
    const response = await request(app).get('/admin/metrics').expect(200)
    expect(response.text).toContain('Logins data could not be loaded. Try again later.')
    expect(response.text).toContain('Invite summary')
    expect(response.text).toContain('All production releases')
  })
  it('escapes upstream text in table cells', async () => {
    const { app, getMetrics } = buildApp()
    const fixture = metricsFixture()
    fixture.interactions.elements[0].elementId = '<script>alert(1)</script>'
    getMetrics.mockResolvedValue(fixture)
    const response = await request(app).get('/admin/metrics').expect(200)
    expect(response.text).not.toContain('<script>alert(1)</script>')
    expect(response.text).toContain('&lt;script&gt;')
  })
  it('links summary counts to the records behind them for the selected range', async () => {
    const { app } = buildApp()
    const response = await request(app).get('/admin/metrics?monthFrom=2026-07&monthTo=2026-07').expect(200)
    for (const list of ['registered-users', 'users-logged-in', 'invites', 'registered', 'awaiting-response', 'failed'])
      expect(response.text).toContain(`href="/admin/metrics/records/${list}?monthFrom=2026-07&amp;monthTo=2026-07"`)
    expect(response.text).toContain('<span class="govuk-visually-hidden"> failed invites</span>')

    expect(response.text).toContain('Invites sent')
    expect(response.text).not.toContain('People invited')
    expect(response.text).not.toContain('Registered invites<')
  })
})

describe('GET /admin/metrics/records/:list', () => {
  let originalFeatures: typeof config.features
  let originalRestrict: boolean
  let originalRoles: string[]
  beforeEach(() => {
    originalFeatures = { ...config.features }
    originalRestrict = config.adminRestrictByUsername
    originalRoles = config.adminAuthorisedRoles
    config.features.metricsDashboard = true
    config.adminRestrictByUsername = false
    config.adminAuthorisedRoles = ['ADMIN_PREVIEW']
  })
  afterEach(() => {
    Object.assign(config.features, originalFeatures)
    config.adminRestrictByUsername = originalRestrict
    config.adminAuthorisedRoles = originalRoles
  })
  function buildApp(role: string | null = 'ROLE_ADMIN_PREVIEW') {
    const app = express()
    nunjucksSetup(app)
    app.use(setUpWebSession())
    app.use((req, res, next) => {
      if (role)
        res.locals.adminUser = {
          username: 'admin',
          authSource: 'auth',
          token: jwt.sign({ authorities: [role] }, 'test'),
        }
      next()
    })
    const metricsService = {
      getMetrics: jest.fn(),
      getRegisteredUsers: jest.fn().mockResolvedValue(userDetailsFixture()),
      getUsersLoggedIn: jest.fn().mockResolvedValue(userDetailsFixture()),
      getInvites: jest.fn().mockResolvedValue(inviteDetailsFixture()),
      pageViewRecords: jest.fn(),
    }
    const auditService = {
      logAdminMetricsRecordsViewed: jest.fn().mockResolvedValue(undefined),
      logAdminMetricsPageViewsDownloaded: jest.fn().mockResolvedValue(undefined),
    }
    app.use('/admin/metrics', adminMetricsRoutes({ metricsService, auditService }))
    return { app, metricsService, auditService }
  }

  it('shows registered users with office, court order and reminder details, and audits the view', async () => {
    const { app, metricsService, auditService } = buildApp()
    const response = await request(app)
      .get('/admin/metrics/records/registered-users?monthFrom=2026-07&monthTo=2026-07')
      .expect(200)
    expect(metricsService.getRegisteredUsers).toHaveBeenCalledWith({
      from: '2026-07-01',
      to: '2026-07-31',
      page: 0,
      size: 20,
      allTime: false,
    })
    for (const text of [
      'Registered users',
      'X000001',
      'PRACTITIONER1',
      'Not recorded',
      'Probation office details added',
      'Logins in period',
      'Court order uploaded',
      'Last reminder sent',
      '1 July 2026',
      'Showing 1 to 2 of 2 records.',
      'href="/admin/metrics?monthFrom=2026-07&amp;monthTo=2026-07#logins"',
    ])
      expect(response.text).toContain(text)
    expect(response.text).toContain(
      'href="/admin/metrics/records/registered-users?monthFrom=2026-07&amp;monthTo=2026-07&amp;allTime=true">Show records from all time',
    )
    expect(auditService.logAdminMetricsRecordsViewed).toHaveBeenCalledWith(
      expect.objectContaining({
        who: 'admin',
        details: {
          list: 'registered-users',
          from: '2026-07-01',
          to: '2026-07-31',
          allTime: false,
          page: 1,
          records: 2,
        },
      }),
    )
  })

  it('lists users who logged in', async () => {
    const { app, metricsService } = buildApp()
    await request(app).get('/admin/metrics/records/users-logged-in').expect(200)
    expect(metricsService.getUsersLoggedIn).toHaveBeenCalled()
    expect(metricsService.getRegisteredUsers).not.toHaveBeenCalled()
  })

  it('lists invites for the requested figure', async () => {
    const { app, metricsService } = buildApp()
    const response = await request(app)
      .get('/admin/metrics/records/failed?monthFrom=2026-07&monthTo=2026-07')
      .expect(200)
    expect(metricsService.getInvites).toHaveBeenCalledWith('FAILED', expect.objectContaining({ page: 0 }))
    for (const text of ['Failed invites', 'X000003', 'PRACTITIONER2', 'Expires', '#invites'])
      expect(response.text).toContain(text)
  })

  it('pages through records', async () => {
    const { app, metricsService } = buildApp()
    metricsService.getRegisteredUsers.mockResolvedValue(
      userDetailsFixture({ page: 2, totalElements: 102, totalPages: 6 }),
    )
    const response = await request(app)
      .get('/admin/metrics/records/registered-users?monthFrom=2026-07&monthTo=2026-07&page=3')
      .expect(200)
    expect(metricsService.getRegisteredUsers).toHaveBeenCalledWith(expect.objectContaining({ page: 2, allTime: false }))
    expect(response.text).toContain('Showing 41 to 42 of 102 records.')
    expect(response.text).toContain('govuk-pagination')
    expect(response.text).toContain(
      'href="/admin/metrics/records/registered-users?monthFrom=2026-07&amp;monthTo=2026-07&amp;page=4"',
    )
  })

  it('pages through records from all time', async () => {
    const { app, metricsService, auditService } = buildApp()
    metricsService.getRegisteredUsers.mockResolvedValue(
      userDetailsFixture({ page: 1, totalElements: 102, totalPages: 6 }),
    )
    const response = await request(app)
      .get('/admin/metrics/records/registered-users?monthFrom=2026-07&monthTo=2026-07&allTime=true&page=2')
      .expect(200)
    expect(metricsService.getRegisteredUsers).toHaveBeenCalledWith(expect.objectContaining({ page: 1, allTime: true }))
    expect(response.text).toContain('Period: all time.')
    expect(response.text).toContain('Showing 21 to 22 of 102 records.')
    expect(response.text).toContain(
      'href="/admin/metrics/records/registered-users?monthFrom=2026-07&amp;monthTo=2026-07&amp;allTime=true&amp;page=3"',
    )
    expect(response.text).toContain(
      'href="/admin/metrics/records/registered-users?monthFrom=2026-07&amp;monthTo=2026-07">Show records from 1 July 2026 to 31 July 2026 only',
    )
    expect(response.text).toContain('Total logins')
    expect(response.text).not.toContain('Logins in period')
    expect(auditService.logAdminMetricsRecordsViewed).toHaveBeenCalledWith(
      expect.objectContaining({ details: expect.objectContaining({ allTime: true, page: 2 }) }),
    )
  })

  it.each(['0', '-1', 'abc', '1.5'])('treats an invalid page %s as the first page', async page => {
    const { app, metricsService } = buildApp()
    await request(app).get(`/admin/metrics/records/invites?page=${page}`).expect(200)
    expect(metricsService.getInvites).toHaveBeenCalledWith('INVITES', expect.objectContaining({ page: 0 }))
  })

  it('returns 404 for an unknown list and with the feature disabled', async () => {
    await request(buildApp().app).get('/admin/metrics/records/unknown').expect(404)
    config.features.metricsDashboard = false
    await request(buildApp().app).get('/admin/metrics/records/invites').expect(404)
  })

  it('requires admin access', async () => {
    await request(buildApp(null).app)
      .get('/admin/metrics/records/invites')
      .expect(302)
      .expect('Location', '/admin/sign-in')
  })

  it('shows date errors without calling the API', async () => {
    const { app, metricsService } = buildApp()
    const response = await request(app)
      .get('/admin/metrics/records/invites?monthFrom=2026-07&monthTo=2026-06')
      .expect(200)
    expect(response.text).toContain('From month must be on or before To month')
    expect(metricsService.getInvites).not.toHaveBeenCalled()
  })

  it('shows a safe message when the API fails, without auditing', async () => {
    const { app, metricsService, auditService } = buildApp()
    metricsService.getInvites.mockRejectedValue(new Error('down'))
    const response = await request(app).get('/admin/metrics/records/invites').expect(200)
    expect(response.text).toContain('Invites sent could not be loaded. Try again later.')
    expect(auditService.logAdminMetricsRecordsViewed).not.toHaveBeenCalled()
  })

  it('keeps the all-time period and a working range switch when the API fails', async () => {
    const { app, metricsService } = buildApp()
    metricsService.getInvites.mockRejectedValue(new Error('down'))
    const response = await request(app)
      .get('/admin/metrics/records/invites?monthFrom=2026-07&monthTo=2026-07&allTime=true')
      .expect(200)
    expect(response.text).toContain('Period: all time.')
    expect(response.text).toContain(
      'href="/admin/metrics/records/invites?monthFrom=2026-07&amp;monthTo=2026-07">Show records from 1 July 2026 to 31 July 2026 only',
    )
    expect(response.text).toContain('Invites sent could not be loaded. Try again later.')
  })

  it('still shows records when auditing fails', async () => {
    const { app, auditService } = buildApp()
    auditService.logAdminMetricsRecordsViewed.mockRejectedValue(new Error('audit down'))
    const response = await request(app).get('/admin/metrics/records/invites').expect(200)
    expect(response.text).toContain('X000003')
  })
})

describe('GET /admin/metrics/page-views.csv', () => {
  let originalFeatures: typeof config.features
  let originalRestrict: boolean
  let originalRoles: string[]
  beforeEach(() => {
    originalFeatures = { ...config.features }
    originalRestrict = config.adminRestrictByUsername
    originalRoles = config.adminAuthorisedRoles
    config.features.metricsDashboard = true
    config.adminRestrictByUsername = false
    config.adminAuthorisedRoles = ['ADMIN_PREVIEW']
  })
  afterEach(() => {
    Object.assign(config.features, originalFeatures)
    config.adminRestrictByUsername = originalRestrict
    config.adminAuthorisedRoles = originalRoles
  })
  async function* batches(...items: (PageViewRecord[] | Error)[]): AsyncGenerator<PageViewRecord[]> {
    for (const item of items) {
      if (item instanceof Error) throw item
      yield item
    }
  }
  const view = (crn: string, viewedAt: string, pagePath: string, timeOnPageSeconds: number | null) => ({
    crn,
    viewedAt,
    pagePath,
    timeOnPageSeconds,
  })
  function buildApp(role: string | null = 'ROLE_ADMIN_PREVIEW') {
    const app = express()
    nunjucksSetup(app)
    app.use(setUpWebSession())
    app.use((req, res, next) => {
      if (role)
        res.locals.adminUser = {
          username: 'admin',
          authSource: 'auth',
          token: jwt.sign({ authorities: [role] }, 'test'),
        }
      next()
    })
    const metricsService = {
      getMetrics: jest.fn(),
      getRegisteredUsers: jest.fn(),
      getUsersLoggedIn: jest.fn(),
      getInvites: jest.fn(),
      pageViewRecords: jest.fn(),
    }
    const auditService = {
      logAdminMetricsRecordsViewed: jest.fn(),
      logAdminMetricsPageViewsDownloaded: jest.fn().mockResolvedValue(undefined),
    }
    app.use('/admin/metrics', adminMetricsRoutes({ metricsService, auditService }))
    return { app, metricsService, auditService }
  }

  it('streams every batch as CSV in UK time and audits the download', async () => {
    const { app, metricsService, auditService } = buildApp()
    metricsService.pageViewRecords.mockReturnValue(
      batches(
        [view('X000001', '2026-07-01T09:05:00Z', '/appointments', 95)],
        [view('X000002', '2026-07-31T23:30:00Z', '/documents/abc-123/view', null)],
      ),
    )
    const response = await request(app)
      .get('/admin/metrics/page-views.csv?monthFrom=2026-07&monthTo=2026-07')
      .expect(200)
      .expect('Content-Type', 'text/csv; charset=utf-8')
      .expect('Content-Disposition', 'attachment; filename="page-views-2026-07-01-to-2026-07-31.csv"')
      .expect('Cache-Control', 'no-store')
    expect(response.text).toBe(
      'CRN,Date,Time,Page name,Time on page,Page path\r\n' +
        'X000001,01/07/2026,10:05:00,Appointments and activities,1m 35s,/appointments\r\n' +
        'X000002,01/08/2026,00:30:00,Document,,/documents/abc-123/view\r\n',
    )
    expect(metricsService.pageViewRecords).toHaveBeenCalledWith({ from: '2026-07-01', to: '2026-07-31' })
    expect(auditService.logAdminMetricsPageViewsDownloaded).toHaveBeenCalledWith({
      who: 'admin',
      correlationId: expect.any(String),
      details: { from: '2026-07-01', to: '2026-07-31' },
    })
  })

  it('downloads only the header when there are no page views', async () => {
    const { app, metricsService } = buildApp()
    metricsService.pageViewRecords.mockReturnValue(batches())
    const response = await request(app).get('/admin/metrics/page-views.csv').expect(200)
    expect(response.text).toBe('CRN,Date,Time,Page name,Time on page,Page path\r\n')
  })

  it('still downloads when the audit event cannot be sent', async () => {
    const { app, metricsService, auditService } = buildApp()
    metricsService.pageViewRecords.mockReturnValue(batches([view('X000001', '2026-07-01T09:05:00Z', '/', 5)]))
    auditService.logAdminMetricsPageViewsDownloaded.mockRejectedValue(new Error('SQS down'))
    const response = await request(app).get('/admin/metrics/page-views.csv?monthFrom=2026-07&monthTo=2026-07')
    expect(response.status).toBe(200)
    expect(response.text).toContain('X000001,01/07/2026,10:05:00,Home,5s,/')
  })

  it('redirects back to the dashboard when the range is invalid, without loading data', async () => {
    const { app, metricsService, auditService } = buildApp()
    await request(app)
      .get('/admin/metrics/page-views.csv?monthFrom=2025-07&monthTo=2026-07')
      .expect(302)
      .expect('Location', '/admin/metrics?monthFrom=2025-07&monthTo=2026-07')
    expect(metricsService.pageViewRecords).not.toHaveBeenCalled()
    expect(auditService.logAdminMetricsPageViewsDownloaded).not.toHaveBeenCalled()
  })

  it('shows an error without auditing when the first batch fails', async () => {
    const { app, metricsService, auditService } = buildApp()
    metricsService.pageViewRecords.mockReturnValue(batches(new Error('API down')))
    const response = await request(app).get('/admin/metrics/page-views.csv?monthFrom=2026-07&monthTo=2026-07')
    expect(response.status).toBe(500)
    expect(response.headers['content-disposition']).toBeUndefined()
    expect(auditService.logAdminMetricsPageViewsDownloaded).not.toHaveBeenCalled()
  })

  it('aborts the download rather than sending a partial file when a later batch fails', async () => {
    const { app, metricsService } = buildApp()
    metricsService.pageViewRecords.mockReturnValue(
      batches([view('X000001', '2026-07-01T09:05:00Z', '/', 5)], new Error('API down')),
    )
    await expect(request(app).get('/admin/metrics/page-views.csv?monthFrom=2026-07&monthTo=2026-07')).rejects.toThrow()
  })

  const sleep = (ms: number) =>
    new Promise(resolve => {
      setTimeout(resolve, ms)
    })

  it('stops fetching batches while the client is not reading, and stops for good when it disconnects', async () => {
    const { app, metricsService } = buildApp()
    const total = 500
    let fetched = 0
    let closed = false
    const bigBatch = Array.from({ length: 1000 }, (_, i) => view(`X${i}`, '2026-07-01T09:05:00Z', '/appointments', 5))
    metricsService.pageViewRecords.mockReturnValue(
      (async function* slowSource() {
        try {
          while (fetched < total) {
            fetched += 1
            yield bigBatch
          }
        } finally {
          closed = true
        }
      })(),
    )
    const server = app.listen(0)
    const { port } = server.address() as AddressInfo
    const response = await new Promise<http.IncomingMessage>(resolve => {
      http.get(`http://localhost:${port}/admin/metrics/page-views.csv?monthFrom=2026-07&monthTo=2026-07`, resolve)
    })
    response.pause()
    await sleep(300)
    const fetchedWhilePaused = fetched
    await sleep(200)
    expect(fetched).toBe(fetchedWhilePaused)
    expect(fetched).toBeLessThan(total)
    response.destroy()
    await sleep(200)
    expect(closed).toBe(true)
    expect(fetched).toBe(fetchedWhilePaused)
    await new Promise(resolve => {
      server.close(resolve)
    })
  })

  it('requires admin access and the feature flag', async () => {
    await request(buildApp(null).app).get('/admin/metrics/page-views.csv').expect(302)
    await request(buildApp('ROLE_OTHER').app).get('/admin/metrics/page-views.csv').expect(302)
    config.features.metricsDashboard = false
    await request(buildApp().app).get('/admin/metrics/page-views.csv').expect(404)
  })

  it('links to the download for the selected range from the Pages tab', async () => {
    const { app, metricsService } = buildApp()
    metricsService.getMetrics.mockResolvedValue(metricsFixture())
    const response = await request(app).get('/admin/metrics?monthFrom=2026-07&monthTo=2026-07').expect(200)
    expect(response.text).toContain('href="/admin/metrics/page-views.csv?monthFrom=2026-07&amp;monthTo=2026-07"')
  })
})
