export type Percent = number | null
export interface MetricsQuery {
  from?: string
  to?: string
}
interface Period {
  from: string
  to: string
}
export interface LoginMetrics {
  registeredUsers: number
  usersLoggedIn: number
  percentLoggedIn: Percent
  logins: number
  repeatUsers: number
  percentRepeatUsers: Percent
}
export interface LoginMetricsResponse extends Period {
  summary: LoginMetrics
  activeUsers: { asOf: string; windowDays: number; count: number }
  monthly: (LoginMetrics & { month: string })[]
}
export interface InviteMetrics {
  invites: number
  // Registered invites as a percentage of invites sent.
  conversionRate: Percent
  statuses: {
    registered: number
    aborted: number
    awaitingResponse: number
    expired: number
    cancelled: number
    failed: number
  }
}
export interface InviteMetricsResponse extends Period {
  summary: InviteMetrics
  monthly: (InviteMetrics & { month: string })[]
}
export interface SessionMetrics {
  sessions: number
  pageViews: number
  averagePageViewsPerSession: number | null
  medianPageViewsPerSession: number | null
  averageSessionSeconds: number | null
  medianSessionSeconds: number | null
  totalSessionSeconds: number
  averageTimeOnPageSecondsPerSession: number | null
  medianTimeOnPageSecondsPerSession: number | null
}
export interface SessionMetricsResponse extends Period {
  summary: SessionMetrics
  monthly: { month: string; metrics: SessionMetrics }[]
}
export interface PageMetrics {
  pagePath: string
  views: number
  uniqueUsers: number
  uniqueSessions: number
  firstViewedAt: string
  lastViewedAt: string
  averageTimeOnPageSeconds: number | null
  medianTimeOnPageSeconds: number | null
  averageScrollDepthPercent: number | null
  medianScrollDepthPercent: number | null
  percentScrolledTo75: Percent
  scrollDepth: { from0To24: number; from25To49: number; from50To74: number; from75To100: number }
}
export interface PageMetricsResponse extends Period {
  pages: PageMetrics[]
  monthly: { month: string; pages: { pagePath: string; views: number; uniqueUsers: number }[] }[]
}
export interface InteractionMetricsResponse extends Period {
  clicks: number
  uniqueUsers: number
  elements: {
    elementId: string
    pagePath: string | null
    clicks: number
    uniqueUsers: number
    uniqueSessions: number
  }[]
}
interface SignInCount {
  signIns: number
  percentOfSignIns: Percent
}
export interface DeviceMetricsResponse extends Period {
  signIns: number
  devices: (SignInCount & { deviceType: 'desktop' | 'tablet' | 'mobile' | 'unknown' })[]
  operatingSystems: (SignInCount & {
    osName: string
    versions: (SignInCount & { name: string })[]
    deviceModels: (SignInCount & { name: string })[]
  })[]
  browsers: (SignInCount & { browserName: string })[]
}

export const inviteDetailGroups = [
  'INVITES',
  'REGISTERED',
  'ABORTED',
  'AWAITING_RESPONSE',
  'EXPIRED',
  'CANCELLED',
  'FAILED',
] as const
export type InviteDetailGroup = (typeof inviteDetailGroups)[number]

export interface PageViewRecordsQuery extends MetricsQuery {
  afterViewedAt?: string
  afterId?: string
  size?: number
}
export interface PageViewRecord {
  crn: string
  viewedAt: string
  pagePath: string
  timeOnPageSeconds: number | null
}
export interface PageViewRecordsResponse {
  from: string
  to: string
  content: PageViewRecord[]
  next: { viewedAt: string; id: string } | null
}
export interface DetailsQuery extends MetricsQuery {
  page?: number
  size?: number
  allTime?: boolean
}
export interface PageInfo {
  page: number
  size: number
  totalElements: number
  totalPages: number
}
interface Flags {
  probationOfficeDetailsEntered: boolean
  courtOrderUploaded: boolean
  remindersSent: number
  lastReminderSentAt: string | null
}
export interface UserDetail extends Flags {
  crn: string
  status: string
  invitedBy: string | null
  invitedAt: string | null
  registeredAt: string
  lastSignedInAt: string | null
  totalLogins: number
  loginsInPeriod: number
  lastLoginInPeriodAt: string | null
}
export interface InviteDetail extends Flags {
  crn: string
  status: string
  invitedBy: string
  invitedAt: string
  expiresAt: string
  registeredAt: string | null
  cancelledAt: string | null
}
// from and to are null when listing all time.
interface DetailsPeriod {
  from: string | null
  to: string | null
}
export interface UserDetailsResponse extends DetailsPeriod {
  page: PageInfo
  content: UserDetail[]
}
export interface InviteDetailsResponse extends DetailsPeriod {
  group: InviteDetailGroup
  page: PageInfo
  content: InviteDetail[]
}
