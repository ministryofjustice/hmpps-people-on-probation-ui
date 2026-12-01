import type { AnalyticsDeviceType } from '../data/peopleOnProbationApiClient'

export type AnalyticsDevice = {
  deviceType?: AnalyticsDeviceType
  os?: { name?: string; version?: string }
  deviceModel?: string
  browser?: { name: string }
}

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {}
}

function text(value: unknown, maxLength: number): string | undefined {
  if (typeof value !== 'string') return undefined
  return (
    value
      .replace(/\p{Cc}/gu, '')
      .trim()
      .slice(0, maxLength) || undefined
  )
}

export function sanitiseAnalyticsDevice(deviceType: unknown, properties: unknown): AnalyticsDevice | undefined {
  const source = record(properties)
  const os = record(source.os)
  const browser = record(source.browser)
  const name = text(os.name, 100)
  const version = text(os.version, 50)
  const browserName = text(browser.name, 100)
  const deviceModel = text(source.deviceModel, 100)
  const device: AnalyticsDevice = {
    ...(['desktop', 'tablet', 'mobile', 'unknown'].includes(deviceType as string)
      ? { deviceType: deviceType as AnalyticsDeviceType }
      : {}),
    ...(name || version ? { os: { ...(name ? { name } : {}), ...(version ? { version } : {}) } } : {}),
    ...(deviceModel ? { deviceModel } : {}),
    ...(browserName ? { browser: { name: browserName } } : {}),
  }
  return Object.keys(device).length ? device : undefined
}

const DEVICE_FIELDS = new Set([
  'deviceType',
  'os',
  'deviceModel',
  'browser',
  'screenWidth',
  'screenHeight',
  'pixelRatio',
  'viewportWidth',
  'viewportHeight',
  'connectionType',
  'saveData',
])

export function withoutDeviceProperties(properties: unknown): Record<string, unknown> | undefined {
  if (!properties || typeof properties !== 'object' || Array.isArray(properties)) return undefined
  return Object.fromEntries(Object.entries(properties).filter(([key]) => !DEVICE_FIELDS.has(key)))
}
