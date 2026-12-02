import { barChartSvg, monthRangeText, niceMax, standaloneChartSvg } from './metricsCharts'

describe('metrics charts', () => {
  it.each([
    [0, 1],
    [0.45, 0.5],
    [1, 1],
    [7, 8],
    [9, 10],
    [12, 20],
    [45, 50],
    [2650, 3000],
    [101, 200],
  ])('rounds %s up to an axis maximum of %s', (value, expected) => {
    expect(niceMax(value)).toBeCloseTo(expected)
  })

  it('rounds durations to whole minutes', () => {
    expect(niceMax(247, 60)).toBe(300)
    const svg = barChartSvg('Session length', [{ month: '2026-06', value: 247 }], value => `${value / 60} min`, 60)
    expect(svg).toContain('>5 min</text>')
    expect(svg).toContain('>2.5 min</text>')
  })

  it('draws a bar per month scaled to the axis, with labels and an accessible description', () => {
    const svg = barChartSvg(
      'Logins',
      [
        { month: '2026-06', value: 10 },
        { month: '2026-07', value: 5 },
      ],
      String,
    )
    expect(svg).toContain('role="img"')
    expect(svg).toContain('aria-label="Logins by month: June 2026, 10; July 2026, 5"')
    expect(svg.match(/<rect /g)).toHaveLength(2)
    expect(svg).toMatch(/<rect [^>]*y="20" [^>]*height="160"/)
    expect(svg).toMatch(/<rect [^>]*y="100" [^>]*height="80"/)
    expect(svg).toContain('<title>June 2026: 10</title>')
    expect(svg).toContain('Jun<tspan')
    expect(svg).toContain('>2026</tspan>')
  })

  it('shows missing months as not available without a bar', () => {
    const svg = barChartSvg('Logins', [{ month: '2026-06', value: null }], String)
    expect(svg).not.toContain('<rect')
    expect(svg).toContain('>–</text>')
    expect(svg).toContain('<title>June 2026: Not available</title>')
  })

  it('hides value labels when they do not fit and escapes text', () => {
    const bars = Array.from({ length: 12 }, (_, i) => ({ month: `2026-${String(i + 1).padStart(2, '0')}`, value: i }))
    const svg = barChartSvg('A & B', bars, value => `${value} min 30 s`)
    expect(svg).not.toContain('app-bar-chart__value')
    expect(svg).toContain('aria-label="A &amp; B by month')
  })

  it('makes a standalone SVG file with its own styles, heading and month range', () => {
    const bars = [
      { month: '2025-12', value: 4 },
      { month: '2026-01', value: 6 },
    ]
    const svg = standaloneChartSvg('Monthly logins: <Users>', bars, String)
    expect(svg).toMatch(/^<\?xml version="1.0" encoding="UTF-8"\?><svg xmlns="http:\/\/www.w3.org\/2000\/svg"/)
    expect(svg).toContain('<style>')
    expect(svg).toContain('fill="#ffffff"')
    expect(svg).toContain('>Monthly logins: &lt;Users&gt;</text>')
    expect(svg).toContain('>December 2025 to January 2026</text>')
    expect(svg).toContain('class="app-bar-chart__bar"')
    expect(svg).not.toContain('class="app-bar-chart__svg"')
  })

  it('describes a single month range as that month', () => {
    expect(monthRangeText([{ month: '2026-07', value: 1 }])).toBe('July 2026')
    expect(monthRangeText([])).toBe('')
  })

  it('shows a label that is not a YYYY-MM month as it is instead of throwing', () => {
    const bars = [{ month: '2026-07-01', value: 3 }]
    expect(() => barChartSvg('Logins', bars, String)).not.toThrow()
    expect(barChartSvg('Logins', bars, String)).toContain('<title>2026-07-01: 3</title>')
    expect(() => standaloneChartSvg('Logins', bars, String)).not.toThrow()
  })
})
