import { AnalyticsClient } from './client'
import { buildDeviceInfo } from './deviceInfo'

jest.mock('./client')
jest.mock('./deviceInfo')

describe('browser analytics device collection', () => {
  const userAgent = 'Mozilla/5.0 (Android 16; Mobile) Chrome/145.0'
  let windowListeners: Record<string, (event: unknown) => void>
  let documentListeners: Record<string, (event: unknown) => void>
  let getHighEntropyValues: jest.Mock
  let signedIn: boolean

  beforeEach(() => {
    jest.clearAllMocks()
    windowListeners = {}
    documentListeners = {}
    signedIn = false
    getHighEntropyValues = jest.fn().mockResolvedValue({ platform: 'Android', platformVersion: '16', model: 'Pixel' })
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: {
        navigator: { userAgent, maxTouchPoints: 1, userAgentData: { getHighEntropyValues } },
        location: { pathname: '/', origin: 'https://example.com' },
        screen: { width: 400, height: 800 },
        innerWidth: 400,
        innerHeight: 800,
        devicePixelRatio: 2,
        scrollY: 0,
        addEventListener: jest.fn((name, listener) => {
          windowListeners[name] = listener
        }),
      },
    })
    Object.defineProperty(globalThis, 'document', {
      configurable: true,
      value: {
        referrer: '',
        visibilityState: 'hidden',
        documentElement: { scrollHeight: 1000 },
        getElementById: () => ({ dataset: { signedIn: String(signedIn) } }),
        addEventListener: jest.fn((name, listener) => {
          documentListeners[name] = listener
        }),
      },
    })
    window.document = document
    jest.mocked(buildDeviceInfo).mockReturnValue({
      os: { name: 'Android', version: '16' },
      browser: { name: 'Chrome', version: '145' },
      deviceModel: 'Pixel',
      screenWidth: 400,
      screenHeight: 800,
      pixelRatio: 2,
      viewportWidth: 400,
      viewportHeight: 800,
    })
  })

  afterEach(() => {
    Reflect.deleteProperty(globalThis, 'window')
    Reflect.deleteProperty(globalThis, 'document')
  })

  async function loadAnalytics() {
    jest.isolateModules(() => {
      jest.setMock('./client', { AnalyticsClient })
      jest.setMock('./deviceInfo', { buildDeviceInfo })
      jest.requireActual('../../analytics')
    })
    await new Promise(process.nextTick)
  }

  it('only sends allowlisted device categories on the signed-out detection event', async () => {
    await loadAnalytics()

    expect(getHighEntropyValues).toHaveBeenCalledTimes(1)
    expect(AnalyticsClient.prototype.send).toHaveBeenCalledTimes(1)
    expect(AnalyticsClient.prototype.send).toHaveBeenCalledWith(
      expect.objectContaining({
        eventName: 'page_viewed',
        deviceType: 'mobile',
        properties: {
          os: { name: 'Android', version: '16' },
          browser: { name: 'Chrome' },
          deviceModel: 'Pixel',
        },
      }),
    )
    expect(window.addEventListener).not.toHaveBeenCalled()
    expect(document.addEventListener).not.toHaveBeenCalled()
  })

  it('never detects or sends device details on signed-in page views, exits or bfcache restores', async () => {
    signedIn = true
    await loadAnalytics()
    documentListeners.visibilitychange({})
    windowListeners.pageshow({ persisted: true })
    windowListeners.pagehide({})

    expect(getHighEntropyValues).not.toHaveBeenCalled()
    expect(buildDeviceInfo).not.toHaveBeenCalled()
    const sentEvents = jest.mocked(AnalyticsClient.prototype.send).mock.calls.map(([event]) => event)
    expect(sentEvents.map(event => event.eventName)).toEqual([
      'page_viewed',
      'page_exited',
      'page_viewed',
      'page_exited',
    ])
    sentEvents.forEach(event => {
      expect(event).not.toHaveProperty('deviceType')
      expect(event.properties ?? {}).not.toHaveProperty('os')
      expect(event.properties ?? {}).not.toHaveProperty('deviceModel')
      expect(event.properties ?? {}).not.toHaveProperty('browser')
    })
  })

  it('still sends detection using the user-agent fallback if client hints fail', async () => {
    getHighEntropyValues.mockRejectedValue(new Error('unsupported'))
    await loadAnalytics()
    expect(buildDeviceInfo).toHaveBeenCalledWith(expect.objectContaining({ clientHints: undefined, userAgent }))
    expect(AnalyticsClient.prototype.send).toHaveBeenCalledTimes(1)
  })
})
