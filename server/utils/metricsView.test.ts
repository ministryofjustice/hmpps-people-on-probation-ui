import metricsView, { metricsTable } from './metricsView'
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
    expect(sections[0].tables[1].rows[0].at(-1).text).toBe('First feature, Second feature')
    const releaseTables = sections.find(s => s.id === 'releases').tables
    expect(releaseTables[0].rows.map(row => row.map(cell => cell.text))).toEqual([
      ['2026-06', '0'],
      ['2026-07', '2'],
      ['2026-08', '1'],
    ])
    expect(releaseTables[1].rows.map(row => row[0].text)).toEqual(['1 August 2026', '31 July 2026', '1 July 2026'])
    expect(releases[0].feature).toBe('First feature')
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
    expect(metricsView({ ...fixture, sessions: null }, releases, []).cards[0].value).toBe('99')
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
})
