import { deviceFromRequestHeaders, withoutDeviceProperties } from './analyticsDevice'

const WINDOWS_CHROME_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/145.0.0.0 Safari/537.36'

describe('deviceFromRequestHeaders', () => {
  it('reads the OS version and model from Client Hints', () => {
    expect(
      deviceFromRequestHeaders({
        'user-agent': WINDOWS_CHROME_UA,
        'sec-ch-ua-platform': '"Windows"',
        'sec-ch-ua-platform-version': '"15.0.0"',
        'sec-ch-ua-model': '""',
      }),
    ).toEqual({ deviceType: 'desktop', os: { name: 'Windows', version: '11' }, browser: { name: 'Chrome' } })
  })

  it('falls back to the user agent when Client Hints are missing or malformed', () => {
    expect(
      deviceFromRequestHeaders({
        'user-agent': WINDOWS_CHROME_UA,
        'sec-ch-ua-platform': 'Windows',
        'sec-ch-ua-platform-version': '15.0.0',
      }),
    ).toEqual({ deviceType: 'desktop', os: { name: 'Windows' }, browser: { name: 'Chrome' } })
  })

  it('unescapes quoted Client Hints and limits their length', () => {
    const device = deviceFromRequestHeaders({
      'user-agent': 'Mozilla/5.0 (Linux; Android 10; K) Chrome/145.0.0.0 Mobile Safari/537.36',
      'sec-ch-ua-platform': '"Android"',
      'sec-ch-ua-platform-version': '"16"',
      'sec-ch-ua-model': `"Pixel \\"9\\" ${'x'.repeat(200)}"`,
    })
    expect(device.deviceModel).toHaveLength(100)
    expect(device.deviceModel.startsWith('Pixel "9" x')).toBe(true)
  })

  it('reads an iPad in desktop mode as a Mac, since touch points are not sent in headers', () => {
    expect(
      deviceFromRequestHeaders({
        'user-agent':
          'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15',
      }),
    ).toEqual({ deviceType: 'desktop', os: { name: 'macOS' }, browser: { name: 'Safari' } })
  })

  it('records an unknown device when there is no user agent', () => {
    expect(deviceFromRequestHeaders({})).toEqual({ deviceType: 'unknown' })
  })
})

describe('withoutDeviceProperties', () => {
  it('removes device fields and keeps everything else', () => {
    expect(withoutDeviceProperties({ os: { name: 'Android' }, screenWidth: 400, durationSeconds: 3 })).toEqual({
      durationSeconds: 3,
    })
  })
})
