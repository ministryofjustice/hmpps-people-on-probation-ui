import type { Metrics } from '../services/metricsService'
import type { ReleaseNote } from './releaseNotes'
import { metricsDate, metricsDuration, metricsNumber, metricsPercent } from './metricsFilters'
import type { InviteMetrics, LoginMetrics, SessionMetrics } from '../data/model/metrics'

type Value = string | number | null
interface LinkedValue {
  value: number
  href: string
  label: string
}
type Cell = Value | LinkedValue
type Format = 'number' | 'percent' | 'duration' | 'date' | 'text'
type Column = [string, Format?]

const formatters = {
  number: metricsNumber,
  percent: metricsPercent,
  duration: metricsDuration,
  date: metricsDate,
}

function formatValue(value: Value, format: Format) {
  if (value === null) return 'Not available'
  if (format === 'text') return String(value)
  if (format === 'date') return formatters.date(String(value))
  if (typeof value !== 'number') throw new Error(`Expected numeric metric for ${format}`)
  return formatters[format](value)
}

const escapeHtml = (text: string) =>
  text.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])

const isLinked = (cell: Cell): cell is LinkedValue => typeof cell === 'object' && cell !== null

export function metricsTable(caption: string, columns: Column[], rows: Cell[][], sortable = false) {
  return {
    caption,
    captionClasses: 'govuk-table__caption--s',
    firstCellIsHeader: true,
    attributes: sortable ? { 'data-module': 'moj-sortable-table' } : {},
    head: columns.map(([text, format], index) => ({
      text,
      format: index > 0 && format !== 'text' && format !== 'date' ? 'numeric' : undefined,
      attributes: sortable ? { 'aria-sort': 'none' } : {},
    })),
    rows: rows.map(row =>
      row.map((cell, index) => {
        const format = columns[index][1] ?? (index === 0 ? 'text' : 'number')
        const value = isLinked(cell) ? cell.value : cell
        const text = formatValue(value, format)
        const content: { text?: string; html?: string } =
          isLinked(cell) && cell.value > 0
            ? {
                html: `<a class="govuk-link" href="${escapeHtml(cell.href)}">${escapeHtml(text)}<span class="govuk-visually-hidden"> ${escapeHtml(cell.label)}</span></a>`,
              }
            : { text }
        return {
          ...content,
          format: index > 0 && format !== 'text' && format !== 'date' ? 'numeric' : undefined,
          attributes: sortable ? { 'data-sort-value': value ?? '' } : {},
        }
      }),
    ),
  }
}

type MetricsTable = ReturnType<typeof metricsTable>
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

export default function metricsView(metrics: Metrics, releases: ReleaseNote[], months: string[]) {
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
              [['Selected period', ...linkedLoginValues(logins.summary)]],
            ),
            metricsTable(
              'Monthly logins and features released',
              [['Month'], ...loginColumns, ['Features released', 'text']],
              logins.monthly.map(m => [
                m.month,
                ...loginValues(m),
                releases
                  .filter(r => r.prodDate.startsWith(m.month))
                  .map(r => r.feature)
                  .join(', ') || 'None',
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
              [['Selected period', ...linkedInviteValues(invites.summary)]],
            ),
            metricsTable(
              'Monthly invites',
              [['Month'], ...inviteColumns],
              invites.monthly.map(m => [m.month, ...inviteValues(m)]),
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
              [['Selected period', ...sessionValues(sessions.summary)]],
            ),
            metricsTable(
              'Monthly sessions',
              [['Month'], ...sessionColumns],
              sessions.monthly.map(m => [m.month, ...sessionValues(m.metrics)]),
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
            ...pages.monthly.map(m =>
              metricsTable(
                `Top pages: ${m.month}`,
                [['Page'], ['Views'], ['Unique users']],
                m.pages.map(p => [p.pagePath, p.views, p.uniqueUsers]),
              ),
            ),
          ]
        : [],
    },
    {
      id: 'interactions',
      label: 'Interactions',
      unavailable: !interactions,
      description:
        'Element prefixes identify navigation (nav_), footer (footer_) and tabs (tab_). Element IDs are grouped by the API; no rows are combined here.',
      tables: interactions
        ? [
            metricsTable(
              'Interaction summary',
              [['Period'], ['Clicks'], ['Unique users']],
              [['Selected period', interactions.clicks, interactions.uniqueUsers]],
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
        metricsTable(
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
            ['Pages', 'text'],
          ],
          [...releases]
            .sort((a, b) => b.prodDate.localeCompare(a.prodDate))
            .map(r => [r.prodDate, r.feature, r.description ?? '', r.featureFlag ?? '', r.pages.join(', ')]),
        ),
      ],
    },
  ]
  return {
    sections,
    cards: [
      { text: 'Active users (last 30 days)', value: metricsNumber(logins?.activeUsers.count) },
      { text: 'Registered users who logged in', value: metricsPercent(logins?.summary.percentLoggedIn) },
      { text: 'Repeat users', value: metricsPercent(logins?.summary.percentRepeatUsers) },
      { text: 'Conversion rate', value: metricsPercent(invites?.summary.conversionRate) },
      { text: 'Sessions', value: metricsNumber(sessions?.summary.sessions) },
      { text: 'Median pages per session', value: metricsNumber(sessions?.summary.medianPageViewsPerSession) },
      { text: 'Median session length', value: metricsDuration(sessions?.summary.medianSessionSeconds) },
    ],
  }
}
