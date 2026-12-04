/**
 * Resolves a clicked/toggled element down to a stable elementId for
 * interaction_clicked events, or undefined if it isn't one we track.
 * Elements opt in via a `data-tracking-id` attribute (see the Nunjucks
 * templates that set it); any other link gets an automatic id (see
 * automaticLinkId), so new links and tabs are tracked without template changes. The chat icon is a special case: it's rendered by
 * a third-party widget (@justiceaiunit/chatbot-widget) that exposes no
 * attribute pass-through or click callback, so it's matched by its bundled
 * `chatbot-button` class instead — a soft dependency on that library's
 * internal markup that could break on a widget upgrade.
 *
 * Takes Element rather than HTMLElement: the chat icon's clickable area
 * includes inline <svg>/<path> markup, whose click targets are SVGElement,
 * not HTMLElement — narrowing to HTMLElement would silently drop those clicks.
 */
export function resolveInteractionElementId(target: Element): string | undefined {
  const tracked = target.closest<HTMLElement>('[data-tracking-id]')
  if (tracked) return tracked.dataset.trackingId
  if (target.closest('.chatbot-button')) return 'chat_icon'
  // "Use the website instead" is rendered from markdown inside the widget, so it
  // carries no data-tracking-id. Scope to the welcome intro's link with an exact
  // href, so assistant-response links to the homepage aren't counted. Soft
  // dependency on widget markup, same as the chat icon above.
  if (target.closest('#chatbot-root .chatbot-welcome-intro a[href="/"]')) {
    return 'chat_use_website_instead'
  }
  // Other chatbot links (e.g. in assistant responses) stay untracked.
  if (target.closest('#chatbot-root')) return undefined
  const link = target.closest('a[href]')
  if (!link) return undefined
  return automaticLinkId(target, link.getAttribute('href') ?? '')
}

const MAX_ID_LENGTH = 60

function linkPrefix(target: Element): string {
  if (target.closest('.govuk-pagination')) return 'pagination'
  if (target.closest('.govuk-service-navigation, .govuk-header')) return 'nav'
  if (target.closest('.govuk-footer')) return 'footer'
  if (target.closest('.moj-sub-navigation, .govuk-tabs')) return 'tab'
  return 'link'
}

// Pagination links are named by their position, not their page number, so
// all numbered pages share one id and Next/Previous stay distinguishable.
function paginationSuffix(target: Element): string {
  if (target.closest('.govuk-pagination__next')) return 'next'
  if (target.closest('.govuk-pagination__prev')) return 'previous'
  return 'page'
}

function sanitise(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
}

/**
 * Builds an elementId for links without a data-tracking-id, from where the link
 * sits (nav_, footer_, tab_, pagination_, link_) and its href. Only the path shape is kept:
 * id-like path segments become "id", query strings are dropped (except the
 * "tab" value), and external links keep only their hostname, so no visible
 * text, personal data or full URLs are sent.
 */
function automaticLinkId(target: Element, href: string): string | undefined {
  const prefix = linkPrefix(target)
  const trimmed = href.trim()
  let name: string
  if (trimmed.startsWith('#')) {
    const anchor = sanitise(trimmed.slice(1))
    name = prefix === 'tab' && anchor ? anchor : `anchor_${anchor || 'top'}`
  } else if (/^mailto:/i.test(trimmed)) {
    name = 'email'
  } else if (/^tel:/i.test(trimmed)) {
    name = 'phone'
  } else if (/^(https?:)?\/\//i.test(trimmed)) {
    const host = trimmed.replace(/^(https?:)?\/\//i, '').split(/[/?#:]/)[0]
    name = `external_${sanitise(host.replace(/^www\./i, '')) || 'site'}`
  } else if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed)) {
    name = 'other'
  } else {
    const [pathAndQuery] = trimmed.split('#')
    const [path, query = ''] = pathAndQuery.split('?')
    const segments = path
      .split('/')
      .filter(Boolean)
      .map(segment => (/\d/.test(segment) ? 'id' : sanitise(segment)))
      .filter(Boolean)
    const tab = new URLSearchParams(query).get('tab')
    name = [segments.length ? segments.join('_') : 'home', tab ? sanitise(tab) : ''].filter(Boolean).join('_')
  }
  if (prefix === 'pagination') {
    const suffix = `_${paginationSuffix(target)}`
    return `${`${prefix}_${name}`.slice(0, MAX_ID_LENGTH - suffix.length).replace(/_+$/, '')}${suffix}`
  }
  return `${prefix}_${name}`.slice(0, MAX_ID_LENGTH).replace(/_+$/, '')
}

/**
 * True when the click originated from a <summary> that's the disclosure
 * trigger of a <details> element (e.g. a tracked govukDetails). Those clicks
 * are tracked exclusively via the native 'toggle' event (see
 * assets/js/analytics.ts) — counting them here too would double-count a
 * single details expansion as two interaction_clicked events.
 */
export function isDetailsToggleClick(target: Element): boolean {
  return Boolean(target.closest('summary')?.closest('details'))
}

/**
 * True when the click's closest tracked element is a <details> itself, i.e. a
 * click on its open content (text, an image) rather than on a tracked link or
 * button inside it. Opening the details is already counted by the 'toggle'
 * listener, so counting these clicks under the same id would report the
 * section as opened again.
 */
export function isClickInsideTrackedDetails(target: Element): boolean {
  return target.closest('[data-tracking-id]')?.tagName === 'DETAILS'
}
