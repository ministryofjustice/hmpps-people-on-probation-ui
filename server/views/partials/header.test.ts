import path from 'path'
import nunjucks from 'nunjucks'

const env = nunjucks.configure([path.join(__dirname, '..', '..', 'views'), 'node_modules/govuk-frontend/dist/'], {
  autoescape: true,
})

function header(currentPage: string, documents = true, metricsDashboard = true) {
  return env.render('partials/header.njk', {
    adminUser: { username: 'admin' },
    currentPage,
    features: { documents, metricsDashboard },
  })
}

describe('admin service navigation', () => {
  it('shows each enabled destination with the existing service URL', () => {
    const html = header('admin-search')
    for (const href of ['/admin/search', '/admin/documents/upload', '/admin/metrics', '/admin/sign-out']) {
      expect(html).toContain(`href="${href}"`)
    }
    expect(html).toContain('Search for a person')
    expect(html).toContain('Upload a document')
    expect(html).toContain('Service metrics')
  })
  it.each([
    ['admin-search', '/admin/search'],
    ['admin-document-upload-search', '/admin/documents/upload'],
    ['admin-document-upload', '/admin/documents/upload'],
    ['admin-document-upload-confirmed', '/admin/documents/upload'],
    ['admin-metrics', '/admin/metrics'],
  ])('marks only the destination for %s active', (page, href) => {
    const html = header(page)
    expect(html.match(/govuk-service-navigation__item--active/g)).toHaveLength(1)
    expect(html).toMatch(new RegExp(`href="${href}"[^>]*aria-current="true"`))
  })
  it('hides feature-gated destinations', () => {
    const html = header('admin-search', false, false)
    expect(html).not.toContain('href="/admin/documents/upload"')
    expect(html).not.toContain('href="/admin/metrics"')
    expect(html).toContain('href="/admin/sign-out"')
  })
  it('shows no navigation items on the auth error page', () => {
    expect(header('admin-auth-error')).not.toContain('govuk-service-navigation__item')
  })
  it('preserves citizen and admin-preview navigation', () => {
    for (const preview of [false, true]) {
      const html = env.render('partials/header.njk', {
        user: { previewedByAdmin: preview ? 'admin' : undefined },
        adminUser: preview ? { username: 'admin' } : undefined,
        currentPage: 'home',
        features: { documents: true, metricsDashboard: true },
      })
      expect(html).toContain('Appointments and activities')
      expect(html).not.toContain('Service metrics')
      expect(html).toContain(`href="${preview ? '/admin/sign-out' : '/sign-out'}"`)
    }
  })
})
