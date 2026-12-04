export const metricsNumber = (value: number | null | undefined): string =>
  value == null ? 'Not available' : value.toLocaleString('en-GB', { maximumFractionDigits: 2 })

export const metricsPercent = (value: number | null | undefined): string =>
  value == null ? 'Not available' : `${value.toFixed(1)}%`

export function metricsDuration(value: number | null | undefined): string {
  if (value == null) return 'Not available'
  const seconds = Math.round(value)
  return seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)} min ${seconds % 60} s`
}

export const metricsDate = (value: string | null | undefined): string =>
  value == null
    ? 'Not available'
    : new Intl.DateTimeFormat('en-GB', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        timeZone: 'Europe/London',
      }).format(new Date(value))
