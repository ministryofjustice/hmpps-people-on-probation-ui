import pageName from './pageNames'

describe('pageName', () => {
  it.each([
    ['/', 'Home'],
    ['/appointments', 'Appointments and activities'],
    ['/appointments/', 'Appointments and activities'],
    ['/your-probation', 'Your probation'],
    ['/your-probation/licence', 'Licence'],
    ['/your-probation/standard-conditions', 'Standard licence conditions'],
    ['/your-probation/specific-conditions', 'Additional and bespoke licence conditions'],
    ['/your-probation/specific-conditions/residence', 'Licence condition group'],
    ['/your-probation/orders/1', 'Court order'],
    ['/your-probation/unpaid-work', 'Requirement'],
    ['/probation-officer', "Your probation officer's details"],
    ['/documents', 'Documents'],
    ['/documents/3f2a1b4c-0000-4000-8000-000000000000', 'Document'],
    ['/documents/3f2a1b4c-0000-4000-8000-000000000000/view', 'Document'],
    ['/research/guide/step-2', 'Research guidance'],
    ['/chat', 'AI assistant'],
    ['/something-new', 'Other page'],
  ])('names %s as %s', (path, expected) => {
    expect(pageName(path)).toBe(expected)
  })
})
