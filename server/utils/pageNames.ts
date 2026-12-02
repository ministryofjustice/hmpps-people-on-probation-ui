// Most specific patterns first: /your-probation/:slug would otherwise match the licence pages.
const PAGE_NAMES: [RegExp, string][] = [
  [/^\/$/, 'Home'],
  [/^\/welcome$/, 'Welcome'],
  [/^\/appointments$/, 'Appointments and activities'],
  [/^\/progress$/, 'Progress and achievements'],
  [/^\/goals$/, 'Goals'],
  [/^\/your-probation$/, 'Your probation'],
  [/^\/your-probation\/licence$/, 'Licence'],
  [/^\/your-probation\/standard-conditions$/, 'Standard licence conditions'],
  [/^\/your-probation\/specific-conditions$/, 'Additional and bespoke licence conditions'],
  [/^\/your-probation\/specific-conditions\/[^/]+$/, 'Licence condition group'],
  [/^\/your-probation\/orders\/[^/]+$/, 'Court order'],
  [/^\/your-probation\/[^/]+$/, 'Requirement'],
  [/^\/probation-officer$/, "Your probation officer's details"],
  [/^\/details$/, 'Your details'],
  [/^\/probation-agreement$/, 'Probation agreement'],
  [/^\/feedback$/, 'Feedback'],
  [/^\/documents$/, 'Documents'],
  [/^\/documents\/[^/]+(\/view)?$/, 'Document'],
  [/^\/chat$/, 'AI assistant'],
  [/^\/research(\/.*)?$/, 'Research guidance'],
  [/^\/cookies$/, 'Cookies'],
  [/^\/privacy$/, 'Privacy notice'],
  [/^\/accessibility$/, 'Accessibility statement'],
]

/** A readable name for a page path, for reports. Paths not listed here are reported as "Other page". */
export default function pageName(path: string): string {
  const normalised = path.length > 1 ? path.replace(/\/+$/, '') : path
  return PAGE_NAMES.find(([pattern]) => pattern.test(normalised))?.[1] ?? 'Other page'
}
