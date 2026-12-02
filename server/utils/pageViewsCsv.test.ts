import { csvCell, formatTimeOnPage, pageViewCsvLine } from './pageViewsCsv'

describe('formatTimeOnPage', () => {
  it.each([
    [null, ''],
    [-1, ''],
    [0, '0s'],
    [45, '45s'],
    [95, '1m 35s'],
    [95.6, '1m 36s'],
    [3723, '1h 2m 3s'],
  ])('formats %p seconds as %p', (seconds, expected) => {
    expect(formatTimeOnPage(seconds)).toBe(expected)
  })
})

describe('csvCell', () => {
  it('quotes commas, quotes and new lines', () => {
    expect(csvCell('a,b')).toBe('"a,b"')
    expect(csvCell('say "hi"')).toBe('"say ""hi"""')
    expect(csvCell('a\nb')).toBe('"a\nb"')
  })

  it('stops values being read as spreadsheet formulas', () => {
    expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`)
    expect(csvCell('+1')).toBe("'+1")
    expect(csvCell('-1')).toBe("'-1")
    expect(csvCell('@SUM')).toBe("'@SUM")
  })

  it('leaves ordinary values unchanged', () => {
    expect(csvCell('/appointments')).toBe('/appointments')
  })
})

describe('pageViewCsvLine', () => {
  it('uses UK dates and times, including across the clock change', () => {
    expect(
      pageViewCsvLine({ crn: 'X000001', viewedAt: '2026-01-15T09:05:07Z', pagePath: '/goals', timeOnPageSeconds: 30 }),
    ).toBe('X000001,15/01/2026,09:05:07,Goals,30s,/goals\r\n')
    expect(
      pageViewCsvLine({
        crn: 'X000001',
        viewedAt: '2026-06-15T23:30:00Z',
        pagePath: '/goals',
        timeOnPageSeconds: null,
      }),
    ).toBe('X000001,16/06/2026,00:30:00,Goals,,/goals\r\n')
  })
})
