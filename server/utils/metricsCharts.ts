export interface Bar {
  /** Month as YYYY-MM. */
  month: string
  value: number | null
}

const WIDTH = 480
const HEIGHT = 220
const LEFT = 76
const RIGHT = 8
const TOP = 20
const BOTTOM = 40
const CHAR_WIDTH = 6.2

const escapeXml = (text: string) =>
  text.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])

// A label that isn't a YYYY-MM month is shown as it is rather than failing the whole dashboard.
const monthLabel = (month: string, options: Intl.DateTimeFormatOptions) => {
  const date = /^\d{4}-(0[1-9]|1[0-2])$/.test(month) ? new Date(`${month}-01T12:00:00Z`) : undefined
  return date ? new Intl.DateTimeFormat('en-GB', { ...options, timeZone: 'UTC' }).format(date) : month
}
const longMonth = (month: string) => monthLabel(month, { month: 'long', year: 'numeric' })
const shortMonth = (month: string) => monthLabel(month, { month: 'short' })

/** Rounds up to a round number in the given unit, so the axis maximum and its midpoint read cleanly. */
export function niceMax(value: number, unit = 1): number {
  if (!(value > 0)) return unit
  const units = value / unit
  const power = 10 ** Math.floor(Math.log10(units))
  const step = [1, 2, 3, 4, 5, 6, 8, 10].find(n => n * power >= units - 1e-9) ?? 10
  return step * power * unit
}

const round = (n: number) => Math.round(n * 10) / 10

function chartParts(title: string, bars: Bar[], format: (value: number) => string, unit: number) {
  const highest = Math.max(0, ...bars.map(b => b.value ?? 0))
  const max = niceMax(highest, highest >= unit ? unit : 1)
  const plotWidth = WIDTH - LEFT - RIGHT
  const plotHeight = HEIGHT - TOP - BOTTOM
  const baseline = TOP + plotHeight
  const slot = plotWidth / Math.max(bars.length, 1)
  const barWidth = Math.min(slot * 0.65, 40)
  const y = (value: number) => round(baseline - (Math.max(0, value) / max) * plotHeight)
  const showValues = bars.every(b => b.value === null || format(b.value).length * CHAR_WIDTH <= slot - 2)
  const valueText = (bar: Bar) => (bar.value === null ? 'Not available' : format(bar.value))

  const grid = [0, max / 2, max]
    .map(
      tick =>
        `<line class="app-bar-chart__grid" x1="${LEFT}" x2="${WIDTH - RIGHT}" y1="${y(tick)}" y2="${y(tick)}"/>` +
        `<text class="app-bar-chart__tick" x="${LEFT - 6}" y="${y(tick) + 4}" text-anchor="end">${escapeXml(format(tick))}</text>`,
    )
    .join('')

  const columns = bars
    .map((bar, index) => {
      const centre = round(LEFT + slot * (index + 0.5))
      const rect =
        bar.value === null
          ? ''
          : `<rect class="app-bar-chart__bar" x="${round(centre - barWidth / 2)}" y="${y(bar.value)}" width="${round(barWidth)}" height="${round(baseline - y(bar.value))}"/>`
      const label =
        showValues || bar.value === null
          ? `<text class="app-bar-chart__value" x="${centre}" y="${(bar.value === null ? baseline : y(bar.value)) - 5}" text-anchor="middle">${bar.value === null ? '–' : escapeXml(format(bar.value))}</text>`
          : ''
      const month = `<text class="app-bar-chart__label" x="${centre}" y="${baseline + 16}" text-anchor="middle">${shortMonth(bar.month)}<tspan x="${centre}" dy="13">${bar.month.slice(0, 4)}</tspan></text>`
      return `<g><title>${escapeXml(`${longMonth(bar.month)}: ${valueText(bar)}`)}</title>${rect}${label}${month}</g>`
    })
    .join('')

  const description = `${title} by month: ${bars.map(b => `${longMonth(b.month)}, ${valueText(b)}`).join('; ')}`
  return { body: `${grid}${columns}`, description }
}

/**
 * A bar chart with one bar per month, as SVG markup. The month and value of each bar are in its tooltip and in the
 * chart's accessible name; values are also printed above the bars when there is room.
 */
export function barChartSvg(title: string, bars: Bar[], format: (value: number) => string, unit = 1): string {
  const { body, description } = chartParts(title, bars, format, unit)
  return `<svg class="app-bar-chart__svg" viewBox="0 0 ${WIDTH} ${HEIGHT}" role="img" aria-label="${escapeXml(description)}" focusable="false">${body}</svg>`
}

const HEADER = 56
const STANDALONE_STYLE =
  'text{font-family:"GDS Transport",arial,sans-serif}' +
  '.app-bar-chart__bar{fill:#1d70b8}.app-bar-chart__grid{stroke:#b1b4b6;stroke-width:1}' +
  '.app-bar-chart__tick,.app-bar-chart__label{font-size:11px;fill:#505a5f}' +
  '.app-bar-chart__value{font-size:11px;font-weight:700;fill:#0b0c0c}' +
  '.app-bar-chart__heading{font-size:15px;font-weight:700;fill:#0b0c0c}.app-bar-chart__subheading{font-size:12px;fill:#505a5f}'

/** The month range of a chart as words, for example "July 2025 to June 2026". */
export const monthRangeText = (bars: Bar[]) => {
  if (!bars.length) return ''
  const first = longMonth(bars[0].month)
  const last = longMonth(bars[bars.length - 1].month)
  return first === last ? first : `${first} to ${last}`
}

/**
 * A self-contained SVG file of a chart, with its heading and month range, for saving outside the dashboard. It
 * carries its own styles because the dashboard's stylesheet isn't available once downloaded.
 */
export function standaloneChartSvg(heading: string, bars: Bar[], format: (value: number) => string, unit = 1) {
  const { body, description } = chartParts(heading, bars, format, unit)
  const height = HEIGHT + HEADER
  return (
    `<?xml version="1.0" encoding="UTF-8"?>` +
    `<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH * 2}" height="${height * 2}" viewBox="0 ${-HEADER} ${WIDTH} ${height}" role="img" aria-label="${escapeXml(description)}">` +
    `<style>${STANDALONE_STYLE}</style>` +
    `<rect x="0" y="${-HEADER}" width="${WIDTH}" height="${height}" fill="#ffffff"/>` +
    `<text class="app-bar-chart__heading" x="8" y="${-HEADER + 22}">${escapeXml(heading)}</text>` +
    `<text class="app-bar-chart__subheading" x="8" y="${-HEADER + 40}">${escapeXml(monthRangeText(bars))}</text>` +
    `${body}</svg>`
  )
}
