import metricsView, { metricsTable, monthKey } from './metricsView'
import metricsFixture from '../testutils/metrics'
import type { ReleaseNote } from './releaseNotes'
import type { Metrics } from '../services/metricsService'

describe('metrics view model', () => {
  const releases: ReleaseNote[] = [
    { prodDate: '2026-07-01', feature: 'First feature', description: 'First', pages: ['/first'] },
    { prodDate: '2026-07-31', feature: 'Second feature', description: 'Second', pages: ['/second'] },
    { prodDate: '2026-08-01', feature: 'Later feature', description: 'Later', pages: ['/later'] },
  ]

  it('joins releases to their login month and counts features at month boundaries', () => {
    const { sections } = metricsView(metricsFixture(), releases, ['2026-06', '2026-07', '2026-08'])
    const monthlyLogins = sections[0].tables[1].rows
    expect(monthlyLogins.map(row => row[0].text)).toEqual(['2026-06', '2026-07', '2026-08'])
    expect(monthlyLogins[0].at(-1).text).toBe('None')
    const features = monthlyLogins[1].at(-1)
    expect(features.html).toBe(
      '<ul class="govuk-list govuk-list--bullet govuk-!-margin-bottom-0"><li>First feature</li><li>Second feature</li></ul>',
    )
    expect(features.text).toBeUndefined()
    const releaseTables = sections.find(s => s.id === 'releases').tables
    expect(releaseTables[0].rows.map(row => row.map(cell => cell.text))).toEqual([
      ['2026-06', '0'],
      ['2026-07', '2'],
      ['2026-08', '1'],
    ])
    expect(releaseTables[1].rows.map(row => row[0].text)).toEqual(['1 August 2026', '31 July 2026', '1 July 2026'])
    expect(releaseTables[1].rows[0].at(-1).html).toContain('<li>/later</li>')
    expect(releases[0].feature).toBe('First feature')
  })

  it('shows None for a month without releases and escapes list items', () => {
    const view = metricsView(
      metricsFixture(),
      [{ prodDate: '2026-07-01', feature: '<b>Bold</b>', description: '', pages: [] }],
      ['2026-07'],
    )
    expect(view.sections[0].tables[1].rows[0].at(-1).html).toContain('<li>&lt;b&gt;Bold&lt;/b&gt;</li>')
    const releaseRow = view.sections.find(s => s.id === 'releases').tables[1].rows[0]
    expect(releaseRow.at(-1)).toEqual({ text: 'None', format: undefined, attributes: {} })
  })

  it('adds a chart for each numeric column of the monthly tables', () => {
    const { sections } = metricsView(metricsFixture(), releases, ['2026-06', '2026-07', '2026-08'])
    const monthlyLogins = sections.find(s => s.id === 'logins').tables[1]
    expect(monthlyLogins.id).toBe('monthly-logins')
    expect(monthlyLogins.captionClasses).toBe('govuk-visually-hidden')
    expect(monthlyLogins.charts.map(chart => chart.title)).toEqual([
      'Registered users',
      'Users logged in',
      'Logged in (%)',
      'Logins',
      'Repeat users',
      'Repeat users (%)',
    ])
    expect(sections.find(s => s.id === 'logins').tables[0].charts).toBeUndefined()
    expect(sections.find(s => s.id === 'invites').tables[1].charts).toHaveLength(8)
    expect(sections.find(s => s.id === 'sessions').tables[1].charts).toHaveLength(9)
    const releaseChart = sections.find(s => s.id === 'releases').tables[0].charts
    expect(releaseChart).toHaveLength(1)
    expect(releaseChart[0].svg).toContain('August 2026, 1')
    expect(releaseChart[0].downloadName).toBe('features-launched-by-month-features-launched-2026-06-to-2026-08.svg')
    expect(releaseChart[0].downloadHref).toMatch(/^data:image\/svg\+xml;charset=utf-8,%3C%3Fxml/)
    expect(decodeURIComponent(releaseChart[0].downloadHref)).toContain('>Features launched by month: ')
  })

  it('charts each top page by month, separating months with no views from pages outside a month top list', () => {
    const fixture = metricsFixture()
    fixture.pages.pages = [
      { ...fixture.pages.pages[0], pagePath: '/appointments' },
      { ...fixture.pages.pages[0], pagePath: '/goals' },
    ]
    fixture.pages.monthly = [
      { month: '2026-07', pages: [{ pagePath: '/appointments', views: 40, uniqueUsers: 12 }] },
      {
        month: '2026-08',
        pages: [
          { pagePath: '/goals', views: 7, uniqueUsers: 3 },
          { pagePath: '/appointments', views: 25, uniqueUsers: 9 },
        ],
      },
    ]
    const pages = metricsView(fixture, releases, ['2026-06', '2026-07', '2026-08']).sections.find(s => s.id === 'pages')
    const views = pages.tables.find(t => t.id === 'monthly-page-views')
    const users = pages.tables.find(t => t.id === 'monthly-page-users')
    expect(views.charts.map(chart => chart.title)).toEqual(['/appointments', '/goals'])
    expect(users.charts.map(chart => chart.title)).toEqual(['/appointments', '/goals'])
    expect(views.rows.map(row => row.map(cell => cell.text))).toEqual([
      ['2026-06', '0', '0'],
      ['2026-07', '40', 'Not available'],
      ['2026-08', '25', '7'],
    ])
    expect(users.rows[2].map(cell => cell.text)).toEqual(['2026-08', '9', '3'])
    expect(views.charts[1].svg).toContain('July 2026, Not available')
  })

  it('shows missing sections and cards as unavailable rather than zero', () => {
    const fixture = metricsFixture()
    const metrics: Metrics = {
      logins: null,
      invites: null,
      sessions: null,
      pages: null,
      interactions: null,
      devices: null,
    }
    const view = metricsView(metrics, releases, ['2026-07'])
    expect(view.cards.every(card => card.value === 'Not available')).toBe(true)
    expect(view.sections.slice(0, 6).every(section => section.unavailable && section.tables.length === 0)).toBe(true)
    expect(view.sections[6].unavailable).toBe(false)
    expect(metricsView({ ...fixture, sessions: null }, releases, []).cards[0].value).toBe('100')
    expect(metricsView(fixture, releases, []).cards[0].text).toBe('Active users')
  })

  it('labels summary rows with the selected date range', () => {
    const view = metricsView(metricsFixture(), releases, ['2026-07'], { from: '2026-07-01', to: '2026-07-31' })
    const summaryLabels = view.sections
      .flatMap(section => section.tables)
      .filter(table => table.head?.[0]?.text === 'Period')
      .map(table => table.rows[0][0].text)
    expect(summaryLabels).toHaveLength(4)
    expect(summaryLabels.every(label => label === '1 July 2026 to 31 July 2026')).toBe(true)
  })

  it('shows logins for the selected period independently of session metrics', () => {
    const fixture = metricsFixture()
    fixture.logins.summary.logins = 2222
    fixture.sessions.summary.sessions = 2062

    const view = metricsView(fixture, releases, ['2026-07'])
    expect(view.cards).toContainEqual({ text: 'Logins', value: '2,222' })
    expect(view.cards.some(card => card.text === 'Sessions')).toBe(false)
    expect(view.sections.find(section => section.id === 'sessions').unavailable).toBe(false)
    expect(metricsView({ ...fixture, sessions: null }, releases, []).cards).toContainEqual({
      text: 'Logins',
      value: '2,222',
    })
    expect(metricsView({ ...fixture, logins: null }, releases, []).cards).toContainEqual({
      text: 'Logins',
      value: 'Not available',
    })

    fixture.logins.summary.logins = 0
    expect(metricsView(fixture, releases, []).cards).toContainEqual({ text: 'Logins', value: '0' })
  })

  it('keeps raw values for numeric sorting and marks numeric columns', () => {
    const table = metricsTable(
      'Example',
      [['Page'], ['Views'], ['Percentage', 'percent']],
      [['/example', 1234, null]],
      true,
    )
    expect(table.head[1].format).toBe('numeric')
    expect(table.rows[0][1]).toMatchObject({
      text: '1,234',
      attributes: { 'data-sort-value': 1234 },
    })
    expect(table.rows[0][2]).toMatchObject({ text: 'Not available', attributes: { 'data-sort-value': '' } })
  })

  it.each([
    ['2026-07', '2026-07'],
    ['2026-07-01', '2026-07'],
    ['2026-07-01T00:00:00Z', '2026-07'],
    [' 2026-07 ', '2026-07'],
    ['2026-13', undefined],
    ['July 2026', undefined],
    ['2026-071', undefined],
    [undefined, undefined],
  ])('reads %j as the month %j', (value, expected) => {
    expect(monthKey(value)).toBe(expected)
  })

  it('builds every monthly table from the selected months, whatever format or gaps the API returns', () => {
    const metrics = metricsFixture()
    metrics.logins.monthly = [
      { ...metrics.logins.monthly[0], month: '2026-07-01' },
      { ...metrics.logins.monthly[0], month: 'bad' },
    ]
    metrics.invites.monthly = []
    metrics.sessions.monthly = [{ ...metrics.sessions.monthly[0], month: '2026-07-01T00:00:00Z' }]
    metrics.pages.monthly = [{ ...metrics.pages.monthly[0], month: '2026-07-01' }]

    const { sections } = metricsView(metrics, releases, ['2026-06', '2026-07'])
    const table = (id: string, index = 1) => sections.find(s => s.id === id).tables[index]

    const logins = table('logins')
    expect(logins.rows.map(row => row[0].text)).toEqual(['2026-06', '2026-07'])
    expect(logins.rows[0].slice(1, -1).every(cell => cell.text === 'Not available')).toBe(true)
    expect(logins.rows[1][1].text).not.toBe('Not available')
    expect(logins.charts[0].svg).toContain('June 2026: Not available')

    const invites = table('invites')
    expect(invites.rows).toHaveLength(2)
    expect(invites.rows.flatMap(row => row.slice(1)).every(cell => cell.text === 'Not available')).toBe(true)

    expect(table('sessions').rows[1][1].text).not.toBe('Not available')
    const pageViews = sections.find(s => s.id === 'pages').tables.find(t => t.id === 'monthly-page-views')
    expect(pageViews.rows.map(row => row[1].text)).toEqual(['0', '1,000'])
  })
})
