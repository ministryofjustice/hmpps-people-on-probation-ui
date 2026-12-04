import { AnalyticsClient } from './client'

jest.mock('./client')

describe('browser analytics', () => {
  let windowListeners: Record<string, (event: unknown) => void>
  let documentListeners: Record<string, (event: unknown) => void>
  let getHighEntropyValues: jest.Mock

  beforeEach(() => {
    jest.clearAllMocks()
    windowListeners = {}
    documentListeners = {}
    getHighEntropyValues = jest.fn().mockResolvedValue({ platform: 'Android', platformVersion: '16', model: 'Pixel' })
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: {
        navigator: {
          userAgent: 'Mozilla/5.0 (Android 16; Mobile) Chrome/145.0',
          maxTouchPoints: 1,
          userAgentData: { getHighEntropyValues },
        },
        location: { pathname: '/', origin: 'https://example.com' },
        innerHeight: 800,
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
        addEventListener: jest.fn((name, listener) => {
          documentListeners[name] = listener
        }),
      },
    })
    window.document = document
  })

  afterEach(() => {
    Reflect.deleteProperty(globalThis, 'window')
    Reflect.deleteProperty(globalThis, 'document')
  })

  async function loadAnalytics() {
    jest.isolateModules(() => {
      jest.setMock('./client', { AnalyticsClient })
      jest.requireActual('../../analytics')
    })
    await new Promise(process.nextTick)
  }

  it('never collects or sends device details on page views, exits or bfcache restores', async () => {
    await loadAnalytics()
    documentListeners.visibilitychange({})
    windowListeners.pageshow({ persisted: true })
    windowListeners.pagehide({})

    expect(getHighEntropyValues).not.toHaveBeenCalled()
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
})
