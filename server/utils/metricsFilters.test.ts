import { metricsDate, metricsDuration, metricsNumber, metricsPercent } from './metricsFilters'

describe('metrics formatting', () => {
  it('formats numbers without converting missing values to zero', () => {
    expect(metricsNumber(1234567)).toBe('1,234,567')
    expect(metricsNumber(1.25)).toBe('1.25')
    expect(metricsNumber(0)).toBe('0')
    expect(metricsNumber(null)).toBe('Not available')
  })
  it('formats percentages to one decimal place', () => {
    expect(metricsPercent(12.34)).toBe('12.3%')
    expect(metricsPercent(0)).toBe('0.0%')
    expect(metricsPercent(null)).toBe('Not available')
  })
  it('formats and rounds durations', () => {
    expect(metricsDuration(104)).toBe('1 min 44 s')
    expect(metricsDuration(59.6)).toBe('1 min 0 s')
    expect(metricsDuration(0)).toBe('0 s')
    expect(metricsDuration(null)).toBe('Not available')
  })
  it('formats dates in the UK time zone', () => {
    expect(metricsDate('2026-07-01')).toBe('1 July 2026')
    expect(metricsDate('2026-06-30T23:30:00Z')).toBe('1 July 2026')
    expect(metricsDate(null)).toBe('Not available')
  })
})
