import nunjucks from 'nunjucks'

describe('layout analytics script', () => {
  const environment = new nunjucks.Environment(
    new nunjucks.FileSystemLoader([
      'server/views',
      'node_modules/govuk-frontend/dist',
      'node_modules/@ministryofjustice/frontend',
    ]),
    { autoescape: true },
  )
  environment.addFilter('assetMap', value => value)

  function render(context: Record<string, unknown> = {}) {
    return environment.render('partials/layout.njk', {
      analyticsEnabled: true,
      feedbackBanner: { enabled: false },
      features: {},
      ...context,
    })
  }

  it('loads signed-out device detection before One Login redirects', () => {
    expect(render()).toContain('id="pop-analytics" data-signed-in="false"')
  })

  it('loads normal device-free tracking when signed in', () => {
    expect(render({ user: { id: 'citizen-session' } })).toContain('id="pop-analytics" data-signed-in="true"')
  })

  it.each([
    { analyticsEnabled: false },
    { user: { previewedByAdmin: 'admin', adminPreviewSubject: { personReference: 'X123456' } } },
    { adminUser: { username: 'admin' } },
    { adminArea: true },
  ])('does not load analytics when disabled or in an admin context: %j', context => {
    expect(render(context)).not.toContain('id="pop-analytics"')
  })
})
