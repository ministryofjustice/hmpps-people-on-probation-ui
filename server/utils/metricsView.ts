import type { Metrics } from '../services/metricsService'
import type { ReleaseNote } from './releaseNotes'
import { metricsDate, metricsDuration, metricsNumber, metricsPercent } from './metricsFilters'
import type { InviteMetrics, LoginMetrics, PageMetricsResponse, SessionMetrics } from '../data/model/metrics'
import { barChartSvg, standaloneChartSvg } from './metricsCharts'

type Value = string | number | string[] | null
interface LinkedValue {
  value: number
  href: string
  label: string
}
type Cell = Value | LinkedValue
type Format = 'number' | 'percent' | 'duration' | 'date' | 'text' | 'list'
type Column = [string, Format?]

const formatters = {
  number: metricsNumber,
  percent: metricsPercent,
  duration: metricsDuration,
  date: metricsDate,
}

function formatValue(value: Value, format: Format) {
  if (value === null) return 'Not available'
  if (Array.isArray(value)) return value.length ? value.join(', ') : 'None'
  if (format === 'text' || format === 'list') return String(value)
  if (format === 'date') return formatters.date(String(value))
  if (typeof value !== 'number') throw new Error(`Expected numeric metric for ${format}`)
  return formatters[format](value)
}

const escapeHtml = (text: string) =>
  text.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])

const isLinked = (cell: Cell): cell is LinkedValue => typeof cell === 'object' && cell !== null && !Array.isArray(cell)

const isNumeric = (format: Format | undefined) => format !== 'text' && format !== 'date' && format !== 'list'

const bulletList = (items: string[]) =>
  `<ul class="govuk-list govuk-list--bullet govuk-!-margin-bottom-0">${items.map(item => `<li>${escapeHtml(item)}</li>`).join('')}</ul>`

export function metricsTable(caption: string, columns: Column[], rows: Cell[][], sortable = false) {
  return {
    caption,
    captionClasses: 'govuk-table__caption--s',
    firstCellIsHeader: true,
    attributes: sortable ? { 'data-module': 'moj-sortable-table' } : {},
    head: columns.map(([text, format], index) => ({
      text,
      format: index > 0 && isNumeric(format) ? 'numeric' : undefined,
      attributes: sortable ? { 'aria-sort': 'none' } : {},
    })),
    rows: rows.map(row =>
      row.map((cell, index) => {
        const format = columns[index][1] ?? (index === 0 ? 'text' : 'number')
        const value = isLinked(cell) ? cell.value : cell
        const text = formatValue(value, format)
        let content: { text?: string; html?: string } = { text }
        if (isLinked(cell) && cell.value > 0) {
          content = {
            html: `<a class="govuk-link" href="${escapeHtml(cell.href)}">${escapeHtml(text)}<span class="govuk-visually-hidden"> ${escapeHtml(cell.label)}</span></a>`,
          }
        } else if (Array.isArray(value) && value.length) {
          content = { html: bulletList(value) }
        }
        return {
          ...content,
          format: index > 0 && isNumeric(format) ? 'numeric' : undefined,
          attributes: sortable ? { 'data-sort-value': Array.isArray(value) ? text : (value ?? '') } : {},
        }
      }),
    ),
  }
}

export interface MonthlyChart {
  title: string
  svg: string
  /** A data URL of the chart as a standalone SVG file, for the download link. */
  downloadHref: string
  downloadName: string
}

const slug = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')

/** A month-by-month table with a bar chart for each numeric column, for the dashboard's chart/table toggle. */
export function monthlyTable(id: string, caption: string, columns: Column[], rows: Cell[][]) {
  const charts: MonthlyChart[] = columns.flatMap(([title, format = 'number'], index) => {
    if (index === 0 || !isNumeric(format)) return []
    const formatter = formatters[format]
    const bars = rows.map(row => {
      const cell = row[index]
      const value = isLinked(cell) ? cell.value : cell
      return { month: String(row[0]), value: typeof value === 'number' ? value : null }
    })
    const chartTitle = format === 'percent' ? `${title} (%)` : title
    const unit = format === 'duration' ? 60 : 1
    const [first, last] = [bars[0]?.month, bars[bars.length - 1]?.month]
    const range = first && first !== last ? `${first}-to-${last}` : (first ?? '')
    return [
      {
        title: chartTitle,
        svg: barChartSvg(chartTitle, bars, formatter, unit),
        downloadHref: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(
          standaloneChartSvg(`${caption}: ${chartTitle}`, bars, formatter, unit),
        )}`,
        downloadName: `${[slug(caption), slug(chartTitle), range].filter(Boolean).join('-')}.svg`,
      },
    ]
  })
  return { ...metricsTable(caption, columns, rows), captionClasses: 'govuk-visually-hidden', id, charts }
}

/** Reduces an API month such as 2026-07 or 2026-07-01 to YYYY-MM, or undefined if it isn't a valid month. */
export function monthKey(value: unknown): string | undefined {
  return typeof value === 'string' ? /^(\d{4}-(?:0[1-9]|1[0-2]))(?:$|[-T])/.exec(value.trim())?.[1] : undefined
}

/** Pairs each month in the range with the API's entry for it, matching however the API formats the month. */
function byMonth<T extends { month: string }>(entries: T[] | undefined, months: string[]): [string, T | undefined][] {
  const lookup = new Map<string, T>()
  ;(entries ?? []).forEach(entry => {
    const key = monthKey(entry.month)
    if (key && !lookup.has(key)) lookup.set(key, entry)
  })
  return months.map(month => [month, lookup.get(month)])
}

/**
 * One row per month in the range, one column per top page. The API only returns each month's top pages, so a page
 * outside a month's list has no figure (null). A month with no page views at all is 0.
 */
function monthlyPageRows(pages: PageMetricsResponse, months: string[], metric: 'views' | 'uniqueUsers'): Cell[][] {
  return byMonth(pages.monthly, months).map(([month, monthly]) => {
    return [
      month,
      ...pages.pages.map(page => {
        if (!monthly) return 0
        return monthly.pages.find(p => p.pagePath === page.pagePath)?.[metric] ?? null
      }),
    ]
  })
}

type MetricsTable = ReturnType<typeof metricsTable> & { id?: string; charts?: MonthlyChart[] }
export interface MetricsSection {
  id: string
  label: string
  unavailable: boolean
  description?: string
  tables: MetricsTable[]
  details?: { summary: string; tables: MetricsTable[] }[]
}

const loginColumns: Column[] = [
  ['Registered users'],
  ['Users logged in'],
  ['Logged in', 'percent'],
  ['Logins'],
  ['Repeat users'],
  ['Repeat users', 'percent'],
]
const loginValues = (m: LoginMetrics): Value[] => [
  m.registeredUsers,
  m.usersLoggedIn,
  m.percentLoggedIn,
  m.logins,
  m.repeatUsers,
  m.percentRepeatUsers,
]
const inviteColumns: Column[] = [
  ['Invites sent'],
  ['Registered'],
  ['Aborted'],
  ['Awaiting response'],
  ['Expired'],
  ['Cancelled'],
  ['Failed'],
  ['Conversion rate', 'percent'],
]
const inviteValues = (m: InviteMetrics): Value[] => [
  m.invites,
  m.statuses.registered,
  m.statuses.aborted,
  m.statuses.awaitingResponse,
  m.statuses.expired,
  m.statuses.cancelled,
  m.statuses.failed,
  m.conversionRate,
]
const sessionColumns: Column[] = [
  ['Sessions'],
  ['Page views'],
  ['Average pages per session'],
  ['Median pages per session'],
  ['Average session length', 'duration'],
  ['Median session length', 'duration'],
  ['Total session time', 'duration'],
  ['Average time on page per session', 'duration'],
  ['Median time on page per session', 'duration'],
]
const sessionValues = (m: SessionMetrics): Value[] => [
  m.sessions,
  m.pageViews,
  m.averagePageViewsPerSession,
  m.medianPageViewsPerSession,
  m.averageSessionSeconds,
  m.medianSessionSeconds,
  m.totalSessionSeconds,
  m.averageTimeOnPageSecondsPerSession,
  m.medianTimeOnPageSecondsPerSession,
]
const signInColumns: Column[] = [['Sign-ins'], ['Percentage of sign-ins', 'percent']]

export default function metricsView(
  metrics: Metrics,
  releases: ReleaseNote[],
  months: string[],
  range?: { from: string; to: string },
) {
  const periodLabel = range ? `${metricsDate(range.from)} to ${metricsDate(range.to)}` : 'Selected period'
  const { logins, invites, sessions, pages, interactions, devices } = metrics
  const rangeQuery = months.length
    ? `?${new URLSearchParams({ monthFrom: months[0], monthTo: months[months.length - 1] })}`
    : ''
  const link = (value: number, list: string, label: string): Cell =>
    rangeQuery ? { value, href: `/admin/metrics/records/${list}${rangeQuery}`, label } : value
  const linkedLoginValues = (m: LoginMetrics): Cell[] => {
    const [, , ...rest] = loginValues(m)
    return [
      link(m.registeredUsers, 'registered-users', 'registered users'),
      link(m.usersLoggedIn, 'users-logged-in', 'users logged in'),
      ...rest,
    ]
  }
  const linkedInviteValues = (m: InviteMetrics): Cell[] => [
    link(m.invites, 'invites', 'invites sent'),
    link(m.statuses.registered, 'registered', 'registered invites'),
    link(m.statuses.aborted, 'aborted', 'aborted invites'),
    link(m.statuses.awaitingResponse, 'awaiting-response', 'invites awaiting response'),
    link(m.statuses.expired, 'expired', 'expired invites'),
    link(m.statuses.cancelled, 'cancelled', 'cancelled invites'),
    link(m.statuses.failed, 'failed', 'failed invites'),
    m.conversionRate,
  ]
  const sections: MetricsSection[] = [
    {
      id: 'logins',
      label: 'Logins',
      unavailable: !logins,
      tables: logins
        ? [
            metricsTable(
              'Login summary',
              [['Period'], ...loginColumns],
              [[periodLabel, ...linkedLoginValues(logins.summary)]],
            ),
            monthlyTable(
              'monthly-logins',
              'Monthly logins and features released',
              [['Month'], ...loginColumns, ['Features released', 'list']],
              byMonth(logins.monthly, months).map(([month, m]) => [
                month,
                ...(m ? loginValues(m) : loginColumns.map((): Value => null)),
                releases.filter(r => r.prodDate.startsWith(month)).map(r => r.feature),
              ]),
            ),
          ]
        : [],
    },
    {
      id: 'invites',
      label: 'Invites',
      unavailable: !invites,
      tables: invites
        ? [
            metricsTable(
              'Invite summary',
              [['Period'], ...inviteColumns],
              [[periodLabel, ...linkedInviteValues(invites.summary)]],
            ),
            monthlyTable(
              'monthly-invites',
              'Monthly invites',
              [['Month'], ...inviteColumns],
              byMonth(invites.monthly, months).map(([month, m]) => [
                month,
                ...(m ? inviteValues(m) : inviteColumns.map((): Value => null)),
              ]),
            ),
          ]
        : [],
    },
    {
      id: 'sessions',
      label: 'Sessions',
      unavailable: !sessions,
      tables: sessions
        ? [
            metricsTable(
              'Session summary',
              [['Period'], ...sessionColumns],
              [[periodLabel, ...sessionValues(sessions.summary)]],
            ),
            monthlyTable(
              'monthly-sessions',
              'Monthly sessions',
              [['Month'], ...sessionColumns],
              byMonth(sessions.monthly, months).map(([month, m]) => [
                month,
                ...(m ? sessionValues(m.metrics) : sessionColumns.map((): Value => null)),
              ]),
            ),
          ]
        : [],
    },
    {
      id: 'pages',
      label: 'Pages',
      unavailable: !pages,
      tables: pages
        ? [
            metricsTable(
              'Top 10 pages by views',
              [
                ['Page'],
                ['Views'],
                ['Unique users'],
                ['Unique sessions'],
                ['First viewed', 'date'],
                ['Last viewed', 'date'],
                ['Average time on page', 'duration'],
                ['Median time on page', 'duration'],
                ['Average scroll depth', 'percent'],
                ['Median scroll depth', 'percent'],
                ['Scrolled to 75%', 'percent'],
                ['Exits: 0–24%'],
                ['Exits: 25–49%'],
                ['Exits: 50–74%'],
                ['Exits: 75–100%'],
              ],
              pages.pages.map(p => [
                p.pagePath,
                p.views,
                p.uniqueUsers,
                p.uniqueSessions,
                p.firstViewedAt,
                p.lastViewedAt,
                p.averageTimeOnPageSeconds,
                p.medianTimeOnPageSeconds,
                p.averageScrollDepthPercent,
                p.medianScrollDepthPercent,
                p.percentScrolledTo75,
                p.scrollDepth.from0To24,
                p.scrollDepth.from25To49,
                p.scrollDepth.from50To74,
                p.scrollDepth.from75To100,
              ]),
              true,
            ),
            monthlyTable(
              'monthly-page-views',
              'Monthly views of the top 10 pages',
              [['Month'], ...pages.pages.map((p): Column => [p.pagePath])],
              monthlyPageRows(pages, months, 'views'),
            ),
            monthlyTable(
              'monthly-page-users',
              'Monthly unique users of the top 10 pages',
              [['Month'], ...pages.pages.map((p): Column => [p.pagePath])],
              monthlyPageRows(pages, months, 'uniqueUsers'),
            ),
          ]
        : [],
    },
    {
      id: 'interactions',
      label: 'Interactions',
      unavailable: !interactions,
      description:
        'Shows clicks on all links and tabs, selected buttons, and openings of selected expandable sections. Prefixes show where a link is: nav_ (navigation), footer_ (footer), tab_ (tabs), pagination_ (page navigation) and link_ (page content). Results are grouped by element and page.',
      tables: interactions
        ? [
            metricsTable(
              'Interaction summary',
              [['Period'], ['Clicks'], ['Unique users']],
              [[periodLabel, interactions.clicks, interactions.uniqueUsers]],
            ),
            metricsTable(
              'Link and button interactions',
              [['Element ID'], ['Page', 'text'], ['Clicks'], ['Unique users'], ['Unique sessions']],
              interactions.elements.map(e => [e.elementId, e.pagePath, e.clicks, e.uniqueUsers, e.uniqueSessions]),
              true,
            ),
          ]
        : [],
    },
    {
      id: 'devices',
      label: 'Devices',
      unavailable: !devices,
      description: devices
        ? `${metricsNumber(devices.signIns)} anonymous sign-ins. These counts are not linked to people or sessions.`
        : undefined,
      tables: devices
        ? [
            metricsTable(
              'Sign-ins by device',
              [['Device type'], ...signInColumns],
              devices.devices.map(d => [d.deviceType, d.signIns, d.percentOfSignIns]),
            ),
            metricsTable(
              'Sign-ins by operating system',
              [['Operating system'], ...signInColumns],
              devices.operatingSystems.map(o => [o.osName, o.signIns, o.percentOfSignIns]),
            ),
            metricsTable(
              'Sign-ins by browser',
              [['Browser'], ...signInColumns],
              devices.browsers.map(b => [b.browserName, b.signIns, b.percentOfSignIns]),
            ),
          ]
        : [],
      details: devices?.operatingSystems.map(o => ({
        summary: `${o.osName}: versions and models (percentages of this operating system)`,
        tables: [
          metricsTable(
            `${o.osName} versions`,
            [['Version'], ...signInColumns],
            o.versions.map(v => [v.name, v.signIns, v.percentOfSignIns]),
          ),
          metricsTable(
            `${o.osName} models`,
            [['Model'], ...signInColumns],
            o.deviceModels.map(d => [d.name, d.signIns, d.percentOfSignIns]),
          ),
        ],
      })),
    },
    {
      id: 'releases',
      label: 'Releases',
      unavailable: false,
      tables: [
        monthlyTable(
          'monthly-releases',
          'Features launched by month',
          [['Month'], ['Features launched']],
          months.map(month => [month, releases.filter(r => r.prodDate.startsWith(month)).length]),
        ),
        metricsTable(
          'All production releases (newest first)',
          [
            ['Production date', 'date'],
            ['Feature', 'text'],
            ['Description', 'text'],
            ['Feature flag', 'text'],
            ['Pages', 'list'],
          ],
          [...releases]
            .sort((a, b) => b.prodDate.localeCompare(a.prodDate))
            .map(r => [r.prodDate, r.feature, r.description ?? '', r.featureFlag ?? '', r.pages]),
        ),
      ],
    },
  ]
  return {
    sections,
    cards: [
      { text: 'Active users', value: metricsNumber(logins?.summary.usersLoggedIn) },
      { text: 'Registered users who logged in', value: metricsPercent(logins?.summary.percentLoggedIn) },
      { text: 'Repeat users', value: metricsPercent(logins?.summary.percentRepeatUsers) },
      { text: 'Conversion rate', value: metricsPercent(invites?.summary.conversionRate) },
      { text: 'Logins', value: metricsNumber(logins?.summary.logins) },
      { text: 'Median pages per session', value: metricsNumber(sessions?.summary.medianPageViewsPerSession) },
      { text: 'Median session length', value: metricsDuration(sessions?.summary.medianSessionSeconds) },
    ],
  }
}
