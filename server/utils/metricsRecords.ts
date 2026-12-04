import type { InviteDetail, InviteDetailGroup, PageInfo, UserDetail } from '../data/model/metrics'
import { metricsDate, metricsNumber } from './metricsFilters'

export const RECORDS_PAGE_SIZE = 20

interface UserRecordList {
  title: string
  tab: 'logins'
  description: string
}
interface InviteRecordList {
  title: string
  tab: 'invites'
  description: string
  group: InviteDetailGroup
}
type RecordList = UserRecordList | InviteRecordList

const userList = (title: string, description: string): UserRecordList => ({ title, tab: 'logins', description })
const inviteList = (title: string, group: InviteDetailGroup, description: string): InviteRecordList => ({
  title,
  tab: 'invites',
  group,
  description: `${description} Reminders are invite reminders.`,
})

// Keys are URL slugs. Each list's total matches the figure of the same name on the dashboard.
export const recordLists = {
  'registered-users': userList(
    'Registered users',
    'Accounts created up to the end of the period, newest first. Reminders are account inactivity reminders.',
  ),
  'users-logged-in': userList(
    'Users logged in',
    'People who signed in at least once in the period, most recent sign-in first. Reminders are account inactivity reminders.',
  ),
  invites: inviteList(
    'Invites sent',
    'INVITES',
    'Every invite created in the period, newest first. A person can have more than one invite.',
  ),
  registered: inviteList(
    'Registered invites',
    'REGISTERED',
    'Every invite created in the period that led to registration.',
  ),
  aborted: inviteList(
    'Aborted invites',
    'ABORTED',
    'Invites created in the period where registration was started but not completed.',
  ),
  'awaiting-response': inviteList(
    'Invites awaiting response',
    'AWAITING_RESPONSE',
    'Invites created in the period that have not been acted on yet.',
  ),
  expired: inviteList('Expired invites', 'EXPIRED', 'Invites created in the period that expired.'),
  cancelled: inviteList('Cancelled invites', 'CANCELLED', 'Invites created in the period that were cancelled.'),
  failed: inviteList('Failed invites', 'FAILED', 'Invites created in the period whose notification could not be sent.'),
} satisfies Record<string, RecordList>

export type RecordListKey = keyof typeof recordLists

export const isRecordListKey = (value: string): value is RecordListKey => Object.hasOwn(recordLists, value)

export const recordList = (key: RecordListKey): RecordList => recordLists[key]

const statusLabels: Record<string, string> = {
  ACTIVE: 'Active',
  PENDING: 'Pending',
  SENT: 'Sent',
  STARTED: 'Started (aborted)',
  REGISTERED: 'Registered',
  EXPIRED: 'Expired',
  CANCELLED: 'Cancelled',
  FAILED: 'Failed',
}
const status = (value: string) =>
  statusLabels[value] ?? value.charAt(0) + value.slice(1).toLowerCase().replace(/_/g, ' ')
const date = (value: string | null) => (value ? metricsDate(value) : 'None')
const yesNo = (value: boolean) => (value ? 'Yes' : 'No')

function table(caption: string, head: string[], rows: string[][]) {
  const numeric = new Set(['Total logins', 'Logins in period', 'Reminders sent'])
  return {
    caption,
    captionClasses: 'govuk-visually-hidden',
    firstCellIsHeader: true,
    head: head.map(text => ({ text, format: numeric.has(text) ? 'numeric' : undefined })),
    rows: rows.map(row => row.map((text, i) => ({ text, format: numeric.has(head[i]) ? 'numeric' : undefined }))),
  }
}

const flagColumns = ['Reminders sent', 'Last reminder sent', 'Probation office details added', 'Court order uploaded']
const flagValues = (r: UserDetail | InviteDetail) => [
  metricsNumber(r.remindersSent),
  date(r.lastReminderSentAt),
  yesNo(r.probationOfficeDetailsEntered),
  yesNo(r.courtOrderUploaded),
]

// Period login columns are left out for all time because they would repeat the totals.
export function userRecordsTable(caption: string, records: UserDetail[], allTime = false) {
  return table(
    caption,
    [
      'CRN',
      'Status',
      'Invited by',
      'Invited',
      'Registered',
      'Total logins',
      ...(allTime ? [] : ['Logins in period', 'Last login in period']),
      'Last signed in',
      ...flagColumns,
    ],
    records.map(r => [
      r.crn,
      status(r.status),
      r.invitedBy ?? 'Not recorded',
      date(r.invitedAt),
      date(r.registeredAt),
      metricsNumber(r.totalLogins),
      ...(allTime ? [] : [metricsNumber(r.loginsInPeriod), date(r.lastLoginInPeriodAt)]),
      date(r.lastSignedInAt),
      ...flagValues(r),
    ]),
  )
}

export function inviteRecordsTable(caption: string, records: InviteDetail[]) {
  return table(
    caption,
    ['CRN', 'Status', 'Invited by', 'Invited', 'Expires', 'Registered', 'Cancelled', ...flagColumns],
    records.map(r => [
      r.crn,
      status(r.status),
      r.invitedBy,
      date(r.invitedAt),
      date(r.expiresAt),
      date(r.registeredAt),
      date(r.cancelledAt),
      ...flagValues(r),
    ]),
  )
}

/** GOV.UK pagination for 1-based [current] page, showing the first, last and neighbouring pages. */
export function recordsPagination(page: PageInfo, current: number, href: (page: number) => string) {
  const { totalPages } = page
  if (totalPages <= 1) return undefined
  const items: ({ number: number; href: string; current: boolean } | { ellipsis: true })[] = []
  for (let n = 1; n <= totalPages; n += 1) {
    if (n === 1 || n === totalPages || Math.abs(n - current) <= 1) {
      items.push({ number: n, href: href(n), current: n === current })
    } else if (!('ellipsis' in (items[items.length - 1] ?? {}))) {
      items.push({ ellipsis: true })
    }
  }
  return {
    items,
    previous: current > 1 ? { href: href(Math.min(current - 1, totalPages)) } : undefined,
    next: current < totalPages ? { href: href(current + 1) } : undefined,
    landmarkLabel: 'Records pages',
  }
}
