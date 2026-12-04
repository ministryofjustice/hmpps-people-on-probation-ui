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

  const user = { id: 'citizen-session' }

  it('loads analytics when signed in', () => {
    expect(render({ user })).toContain('id="pop-analytics"')
  })

  it.each([
    {},
    { user, analyticsEnabled: false },
    { user: { previewedByAdmin: 'admin', adminPreviewSubject: { personReference: 'X123456' } } },
    { user, adminUser: { username: 'admin' } },
    { user, adminArea: true },
  ])('does not load analytics when signed out, disabled or in an admin context: %j', context => {
    expect(render(context)).not.toContain('id="pop-analytics"')
  })
})
