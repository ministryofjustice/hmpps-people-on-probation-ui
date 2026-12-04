import type { IncomingHttpHeaders } from 'http'
import type { AnalyticsDeviceType } from '../data/peopleOnProbationApiClient'
import { buildDeviceInfo } from './deviceInfo'
import { detectDeviceType } from './deviceType'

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

function sanitiseAnalyticsDevice(deviceType: unknown, properties: unknown): AnalyticsDevice | undefined {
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

// Client Hints arrive as structured-field strings, e.g. "Android" in quotes.
function clientHint(value: string | string[] | undefined): string | undefined {
  const match = typeof value === 'string' ? /^"((?:[^"\\]|\\.)*)"$/.exec(value.trim()) : null
  return match ? match[1].replace(/\\(.)/g, '$1') || undefined : undefined
}

// Client Hints that Chromium only sends once a response has asked for them.
export const ACCEPT_CLIENT_HINTS = 'Sec-CH-UA-Platform-Version, Sec-CH-UA-Model'

/**
 * Works out the device from the sign-in callback request, so nothing has to
 * be stored on the device or in a session before sign-in. maxTouchPoints
 * isn't sent in headers, so an iPad in desktop mode reads as a Mac.
 */
export function deviceFromRequestHeaders(headers: IncomingHttpHeaders): AnalyticsDevice | undefined {
  const userAgent = typeof headers['user-agent'] === 'string' ? headers['user-agent'] : undefined
  const { os, browser, deviceModel } = buildDeviceInfo({
    userAgent,
    maxTouchPoints: 0,
    clientHints: {
      platform: clientHint(headers['sec-ch-ua-platform']),
      platformVersion: clientHint(headers['sec-ch-ua-platform-version']),
      model: clientHint(headers['sec-ch-ua-model']),
    },
  })
  return sanitiseAnalyticsDevice(detectDeviceType(userAgent), {
    os,
    deviceModel,
    ...(browser ? { browser: { name: browser.name } } : {}),
  })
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
