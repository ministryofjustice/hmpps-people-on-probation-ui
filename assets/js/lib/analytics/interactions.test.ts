import { resolveInteractionElementId, isDetailsToggleClick, isClickInsideTrackedDetails } from './interactions'

// No jsdom in this project's test environment (jest.config.mjs runs
// testEnvironment: 'node'), so these fakes implement just the `closest`
// surface resolveInteractionElementId actually calls, returning whichever
// ancestor (or undefined) each scenario needs. Native closest() traversal
// itself is standard DOM/browser behaviour and isn't what's under test here
// — this exercises the function's own lookup-and-fallback logic.
function fakeElement(closestResults: Partial<Record<string, { dataset?: Record<string, string> }>>): Element {
  return {
    closest: (selector: string) => closestResults[selector] ?? null,
  } as unknown as Element
}

describe('resolveInteractionElementId', () => {
  it('resolves the elementId from the closest data-tracking-id ancestor', () => {
    const target = fakeElement({
      '[data-tracking-id]': { dataset: { trackingId: 'add_to_calendar' } },
    })

    expect(resolveInteractionElementId(target)).toBe('add_to_calendar')
  })

  it('falls back to "chat_icon" when there is no data-tracking-id ancestor but there is a chatbot-button ancestor', () => {
    const target = fakeElement({
      '.chatbot-button': { dataset: {} },
    })

    expect(resolveInteractionElementId(target)).toBe('chat_icon')
  })

  it('falls back to "chat_use_website_instead" for the welcome intro\'s exact homepage link', () => {
    const target = fakeElement({
      '#chatbot-root .chatbot-welcome-intro a[href="/"]': { dataset: {} },
    })

    expect(resolveInteractionElementId(target)).toBe('chat_use_website_instead')
  })

  it('does not match a homepage link outside the welcome intro (e.g. an assistant response)', () => {
    // Only a broad widget homepage link matches — not the scoped welcome-intro
    // selector — so it must not be counted as "use the website instead".
    const target = fakeElement({
      '#chatbot-root a[href="/"]': { dataset: {} },
    })

    expect(resolveInteractionElementId(target)).toBeUndefined()
  })

  it('prefers a data-tracking-id ancestor over a chatbot-button ancestor when both match', () => {
    const target = fakeElement({
      '[data-tracking-id]': { dataset: { trackingId: 'add_to_calendar' } },
      '.chatbot-button': { dataset: {} },
    })

    expect(resolveInteractionElementId(target)).toBe('add_to_calendar')
  })

  it('returns undefined when neither a data-tracking-id nor a chatbot-button ancestor exists', () => {
    const target = fakeElement({})

    expect(resolveInteractionElementId(target)).toBeUndefined()
  })
})

describe('resolveInteractionElementId automatic link ids', () => {
  const NAV = '.govuk-service-navigation, .govuk-header'
  const FOOTER = '.govuk-footer'
  const TABS = '.moj-sub-navigation, .govuk-tabs'

  function linkTarget(href: string, ...containers: (string | undefined)[]): Element {
    const link = { getAttribute: (name: string) => (name === 'href' ? href : null) }
    return {
      closest: (selector: string) => {
        if (selector === 'a[href]') return link
        if (containers.includes(selector)) return {}
        return null
      },
    } as unknown as Element
  }

  it.each([
    ['/appointments', NAV, 'nav_appointments'],
    ['/', NAV, 'nav_home'],
    ['/privacy', FOOTER, 'footer_privacy'],
    ['/appointments?tab=past', TABS, 'tab_appointments_past'],
    ['#current-goals', TABS, 'tab_current_goals'],
    ['/your-probation/standard-conditions', undefined, 'link_your_probation_standard_conditions'],
    ['/documents/3f2a1b4c-0000-4000-8000-000000000000', undefined, 'link_documents_id'],
    ['/appointments/X123456?token=secret', undefined, 'link_appointments_id'],
    ['#main-content', undefined, 'link_anchor_main_content'],
    ['#', undefined, 'link_anchor_top'],
    ['mailto:someone@example.com', undefined, 'link_email'],
    ['tel:01234567890', undefined, 'link_phone'],
    ['https://www.google.com/maps/search/?query=1+High+Street', undefined, 'link_external_google_com'],
    ['sms:07700900000', undefined, 'link_other'],
  ])('maps %s to a privacy-safe id', (href, container, expected) => {
    expect(resolveInteractionElementId(linkTarget(href, container))).toBe(expected)
  })

  it.each([
    ['/appointments?tab=past&page=3', '.govuk-pagination__next', 'pagination_appointments_past_next'],
    ['/appointments?tab=past&page=1', '.govuk-pagination__prev', 'pagination_appointments_past_previous'],
    ['/appointments?tab=past&page=2', '.govuk-pagination__item', 'pagination_appointments_past_page'],
    ['/appointments?tab=upcoming&page=7', '.govuk-pagination__item', 'pagination_appointments_upcoming_page'],
  ])('names pagination link %s by position, not page number', (href, position, expected) => {
    expect(resolveInteractionElementId(linkTarget(href, '.govuk-pagination', position))).toBe(expected)
  })

  it('keeps the pagination position when capping long ids', () => {
    const target = linkTarget(`/${'a'.repeat(100)}`, '.govuk-pagination', '.govuk-pagination__next')
    const id = resolveInteractionElementId(target)
    expect(id).toHaveLength(60)
    expect(id).toMatch(/_next$/)
  })

  it('caps generated ids at 60 characters', () => {
    const id = resolveInteractionElementId(linkTarget(`/${'a'.repeat(100)}`))
    expect(id).toHaveLength(60)
  })

  it('prefers an explicit data-tracking-id over the automatic id', () => {
    const target = {
      closest: (selector: string) => {
        if (selector === '[data-tracking-id]') return { dataset: { trackingId: 'documents_view' } }
        if (selector === 'a[href]') return { getAttribute: () => '/documents/123' }
        return null
      },
    } as unknown as Element

    expect(resolveInteractionElementId(target)).toBe('documents_view')
  })

  it('does not track other links inside the chatbot widget', () => {
    const target = {
      closest: (selector: string) =>
        selector === '#chatbot-root' || selector === 'a[href]' ? { getAttribute: () => '/' } : null,
    } as unknown as Element

    expect(resolveInteractionElementId(target)).toBeUndefined()
  })
})

describe('isDetailsToggleClick', () => {
  // isDetailsToggleClick chains two closest() calls (summary, then details
  // from that summary), so - unlike fakeElement above - the fake returned
  // for 'summary' needs its own closest() method too.
  function fakeChainElement(closestResults: Record<string, Element | null>): Element {
    return {
      closest: (selector: string) => closestResults[selector] ?? null,
    } as unknown as Element
  }

  it('returns true when the click target is inside a <summary> that is inside a <details>', () => {
    const details = fakeChainElement({})
    const summary = fakeChainElement({ details })
    const target = fakeChainElement({ summary })

    expect(isDetailsToggleClick(target)).toBe(true)
  })

  it('returns false when the <summary> ancestor has no <details> ancestor of its own', () => {
    const summary = fakeChainElement({ details: null })
    const target = fakeChainElement({ summary })

    expect(isDetailsToggleClick(target)).toBe(false)
  })

  it('returns false when the click target has no <summary> ancestor at all', () => {
    const target = fakeChainElement({ summary: null })

    expect(isDetailsToggleClick(target)).toBe(false)
  })
})

describe('isClickInsideTrackedDetails', () => {
  const fakeTarget = (tracked: { tagName: string } | null): Element =>
    ({ closest: (selector: string) => (selector === '[data-tracking-id]' ? tracked : null) }) as unknown as Element

  it('returns true when the closest tracked element is a <details>, such as a click on a map inside it', () => {
    expect(isClickInsideTrackedDetails(fakeTarget({ tagName: 'DETAILS' }))).toBe(true)
  })

  it('returns false when the closest tracked element is a link inside the <details>', () => {
    expect(isClickInsideTrackedDetails(fakeTarget({ tagName: 'A' }))).toBe(false)
  })

  it('returns false when nothing tracked contains the click', () => {
    expect(isClickInsideTrackedDetails(fakeTarget(null))).toBe(false)
  })
})
