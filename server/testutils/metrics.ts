import type { Metrics } from '../services/metricsService'
import type { InviteDetailsResponse, SessionMetrics, UserDetailsResponse } from '../data/model/metrics'

export default function metricsFixture(): Metrics {
  const period = { from: '2026-07-01', to: '2026-07-31' }
  const login = {
    registeredUsers: 1000,
    usersLoggedIn: 100,
    percentLoggedIn: 10,
    logins: 200,
    repeatUsers: 50,
    percentRepeatUsers: 50,
  }
  const invite = {
    invites: 200,
    conversionRate: 37.5,
    statuses: { registered: 75, aborted: 10, awaitingResponse: 70, expired: 30, cancelled: 5, failed: 10 },
  }
  const session: SessionMetrics = {
    sessions: 100,
    pageViews: 300,
    averagePageViewsPerSession: 3,
    medianPageViewsPerSession: 2,
    averageSessionSeconds: 120,
    medianSessionSeconds: 104,
    totalSessionSeconds: 12000,
    averageTimeOnPageSecondsPerSession: 90,
    medianTimeOnPageSecondsPerSession: null,
  }
  return {
    logins: {
      ...period,
      summary: login,
      activeUsers: { asOf: period.to, windowDays: 30, count: 99 },
      monthly: [{ month: '2026-07', ...login }],
    },
    invites: { ...period, summary: invite, monthly: [{ month: '2026-07', ...invite }] },
    sessions: { ...period, summary: session, monthly: [{ month: '2026-07', metrics: session }] },
    pages: {
      ...period,
      pages: [
        {
          pagePath: '/documents/:id/view',
          views: 1000,
          uniqueUsers: 80,
          uniqueSessions: 90,
          firstViewedAt: '2026-07-01T10:00:00Z',
          lastViewedAt: '2026-07-31T12:00:00Z',
          averageTimeOnPageSeconds: 30,
          medianTimeOnPageSeconds: null,
          averageScrollDepthPercent: 70,
          medianScrollDepthPercent: 80,
          percentScrolledTo75: 60,
          scrollDepth: { from0To24: 10, from25To49: 20, from50To74: 30, from75To100: 40 },
        },
      ],
      monthly: [{ month: '2026-07', pages: [{ pagePath: '/documents/:id/view', views: 1000, uniqueUsers: 80 }] }],
    },
    interactions: {
      ...period,
      clicks: 1234,
      uniqueUsers: 100,
      elements: [{ elementId: 'nav_documents', pagePath: null, clicks: 1234, uniqueUsers: 100, uniqueSessions: 101 }],
    },
    devices: {
      ...period,
      signIns: 100,
      devices: [{ deviceType: 'mobile', signIns: 100, percentOfSignIns: 100 }],
      operatingSystems: [
        {
          osName: 'Android',
          signIns: 100,
          percentOfSignIns: 100,
          versions: [{ name: '14', signIns: 100, percentOfSignIns: 100 }],
          deviceModels: [{ name: 'Pixel', signIns: 100, percentOfSignIns: 100 }],
        },
      ],
      browsers: [{ browserName: 'Chrome', signIns: 100, percentOfSignIns: 100 }],
    },
  }
}

export function userDetailsFixture(overrides: Partial<UserDetailsResponse['page']> = {}): UserDetailsResponse {
  return {
    from: '2026-07-01',
    to: '2026-07-31',
    page: { page: 0, size: 20, totalElements: 2, totalPages: 1, ...overrides },
    content: [
      {
        crn: 'X000001',
        status: 'ACTIVE',
        invitedBy: 'PRACTITIONER1',
        invitedAt: '2026-06-15T10:00:00Z',
        registeredAt: '2026-06-16T10:00:00Z',
        lastSignedInAt: '2026-07-20T10:00:00Z',
        totalLogins: 1250,
        loginsInPeriod: 3,
        lastLoginInPeriodAt: '2026-07-20T10:00:00Z',
        remindersSent: 1,
        lastReminderSentAt: '2026-07-01T09:00:00Z',
        probationOfficeDetailsEntered: true,
        courtOrderUploaded: false,
      },
      {
        crn: 'X000002',
        status: 'ACTIVE',
        invitedBy: null,
        invitedAt: null,
        registeredAt: '2026-07-02T10:00:00Z',
        lastSignedInAt: null,
        totalLogins: 0,
        loginsInPeriod: 0,
        lastLoginInPeriodAt: null,
        remindersSent: 0,
        lastReminderSentAt: null,
        probationOfficeDetailsEntered: false,
        courtOrderUploaded: true,
      },
    ],
  }
}

export function inviteDetailsFixture(): InviteDetailsResponse {
  return {
    from: '2026-07-01',
    to: '2026-07-31',
    group: 'FAILED',
    page: { page: 0, size: 20, totalElements: 1, totalPages: 1 },
    content: [
      {
        crn: 'X000003',
        status: 'FAILED',
        invitedBy: 'PRACTITIONER2',
        invitedAt: '2026-07-03T10:00:00Z',
        expiresAt: '2026-07-10T10:00:00Z',
        registeredAt: null,
        cancelledAt: null,
        remindersSent: 2,
        lastReminderSentAt: '2026-07-05T09:00:00Z',
        probationOfficeDetailsEntered: false,
        courtOrderUploaded: false,
      },
    ],
  }
}
