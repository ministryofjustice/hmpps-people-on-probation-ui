import type { PageViewRecord } from '../data/model/metrics'
import pageName from './pageNames'

export const PAGE_VIEWS_CSV_HEADER = ['CRN', 'Date', 'Time', 'Page name', 'Time on page', 'Page path']

const ukDate = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/London',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
})
const ukTime = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/London',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
})

/** For example 1m 35s, 45s or 1h 2m 3s. Blank when no time on page was recorded. */
export function formatTimeOnPage(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds) || seconds < 0) return ''
  const total = Math.round(seconds)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  if (h) return `${h}h ${m}m ${s}s`
  if (m) return `${m}m ${s}s`
  return `${s}s`
}

// Quotes cells that need it, and stops spreadsheet apps reading a cell as a formula.
export function csvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

export function csvLine(values: string[]): string {
  return `${values.map(csvCell).join(',')}\r\n`
}

export function pageViewCsvLine(record: PageViewRecord): string {
  const viewedAt = new Date(record.viewedAt)
  return csvLine([
    record.crn,
    ukDate.format(viewedAt),
    ukTime.format(viewedAt),
    pageName(record.pagePath),
    formatTimeOnPage(record.timeOnPageSeconds),
    record.pagePath,
  ])
}
