import fs from 'node:fs'
import path from 'node:path'
import { getReleaseNotes, parseReleaseNotes } from './releaseNotes'

const header = '| Prod date | Feature | Description | Feature flag | Pages | PR |'
const separator = '|---|---|---|---|---|---|'
const validRow = '| 2026-07-27 | AI assistant | Chat with the assistant | FEATURE_CHATBOT | /chat, / | #53 |'
const table = (row = validRow): string => `${header}\n${separator}\n${row}`

describe('parseReleaseNotes', () => {
  it('parses the fixed columns and comma-separated page paths', () => {
    expect(parseReleaseNotes(`# Release notes\n\nSome introduction.\n\n${table()}\n`)).toEqual([
      {
        prodDate: '2026-07-27',
        feature: 'AI assistant',
        description: 'Chat with the assistant',
        featureFlag: 'FEATURE_CHATBOT',
        pages: ['/chat', '/'],
        pr: '#53',
      },
    ])
  })

  it('ignores blank optional cells and blank entries in the pages cell', () => {
    expect(parseReleaseNotes(table('| 2026-07-27 | Feature | Description | | , /chat, , /, | |'))).toEqual([
      { prodDate: '2026-07-27', feature: 'Feature', description: 'Description', pages: ['/chat', '/'] },
    ])
    expect(parseReleaseNotes(table('| 2026-07-27 | Feature | Description | | | |'))[0].pages).toEqual([])
  })

  it('accepts CRLF line endings and surrounding whitespace', () => {
    expect(parseReleaseNotes(`  ${table().replace(/\n/g, '\r\n  ')}  `)).toHaveLength(1)
  })

  it('accepts aligned Markdown separators', () => {
    expect(parseReleaseNotes(table().replace(separator, '|:---|---:|:---:|---|---|---|'))).toHaveLength(1)
  })

  it('preserves release order and accepts multiple releases on the same day', () => {
    expect(parseReleaseNotes(`${table()}\n${validRow}`)).toHaveLength(2)
  })

  it('allows prose after a table separated by a blank line', () => {
    expect(parseReleaseNotes(`${table()}\n\nHistorical evidence.`)).toHaveLength(1)
  })

  it.each(['2024-02-29', '2000-02-29', '2026-12-31'])('accepts the real date %s', date => {
    expect(parseReleaseNotes(table(validRow.replace('2026-07-27', date)))[0].prodDate).toBe(date)
  })

  it.each([
    '2026-02-29',
    '1900-02-29',
    '2026-02-30',
    '2026-04-31',
    '2026-13-01',
    '2026-00-01',
    '2026-01-00',
    '2026-01-32',
    '2026-7-27',
    '26-07-27',
    '27/07/2026',
    '2026-07-27T00:00:00Z',
    '',
  ])('rejects invalid production date "%s" with a line number', date => {
    expect(() => parseReleaseNotes(table(validRow.replace('2026-07-27', date)))).toThrow(
      'Invalid RELEASE_NOTES.md at line 3: invalid production date',
    )
  })

  it.each([
    ['missing column', '| 2026-07-27 | Feature | Description | | |'],
    ['extra column', `${validRow} extra |`],
    ['missing opening pipe', validRow.slice(1)],
    ['missing closing pipe', validRow.slice(0, -1)],
    ['unescaped pipe in description', validRow.replace('Chat with the assistant', 'Chat | assistant')],
    ['blank feature', validRow.replace('AI assistant', '')],
    ['blank description', validRow.replace('Chat with the assistant', '')],
    ['non-table row', 'A malformed release row'],
  ])('rejects a malformed row: %s', (_label, row) => {
    expect(() => parseReleaseNotes(table(row))).toThrow('Invalid RELEASE_NOTES.md at line 3:')
  })

  it('rejects an incorrect or reordered header', () => {
    expect(() => parseReleaseNotes(table().replace('Prod date | Feature', 'Feature | Prod date'))).toThrow(
      'expected header:',
    )
  })

  it('rejects a missing table', () => {
    expect(() => parseReleaseNotes('# Release notes\n\nNo releases yet.')).toThrow('missing release notes table')
  })

  it.each([header, `${header}\n`, `${header}\n${validRow}`])('rejects a missing or invalid separator', markdown => {
    expect(() => parseReleaseNotes(markdown)).toThrow(/(missing|invalid) table separator/)
  })

  it('rejects an empty table', () => {
    expect(() => parseReleaseNotes(`${header}\n${separator}`)).toThrow('release notes table has no releases')
  })

  it('rejects multiple tables', () => {
    expect(() => parseReleaseNotes(`${table()}\n\n${table()}`)).toThrow('expected exactly one release notes table')
  })
})

describe('getReleaseNotes', () => {
  afterEach(() => jest.restoreAllMocks())

  it('parses the real release notes and keeps them newest first', () => {
    const markdown = fs.readFileSync(path.resolve(process.cwd(), 'RELEASE_NOTES.md'), 'utf8')
    const releaseNotes = getReleaseNotes()
    expect(releaseNotes).toEqual(parseReleaseNotes(markdown))
    expect(releaseNotes.length).toBeGreaterThan(0)
    const dates = releaseNotes.map(release => release.prodDate)
    expect(dates).toEqual([...dates].sort().reverse())
  })

  it('reads nothing on import and caches the first successful load', () => {
    const readFile = jest.spyOn(fs, 'readFileSync')
    const filePath = path.resolve(process.cwd(), 'RELEASE_NOTES.md')
    jest.isolateModules(() => {
      const first = jest.requireActual<typeof import('./releaseNotes')>('./releaseNotes')
      const second = jest.requireActual<typeof import('./releaseNotes')>('./releaseNotes')
      first.parseReleaseNotes(table())
      expect(readFile.mock.calls.filter(([file]) => file === filePath)).toEqual([])
      expect(second.getReleaseNotes()).toBe(first.getReleaseNotes())
    })
    const reads = readFile.mock.calls.filter(([file]) => file === filePath)
    expect(reads).toEqual([[filePath, 'utf8']])
  })

  it.each(['missing', 'malformed'])('defers %s file errors until loading and allows retry', failure => {
    const filePath = path.resolve(process.cwd(), 'RELEASE_NOTES.md')
    const originalReadFile = fs.readFileSync
    let broken = true
    jest.spyOn(fs, 'readFileSync').mockImplementation((file, options) => {
      if (file === filePath) {
        if (!broken) return table()
        if (failure === 'missing') throw new Error('Release notes file is missing')
        return 'Malformed release notes'
      }
      return originalReadFile(file, options)
    })
    jest.isolateModules(() => {
      const module = jest.requireActual<typeof import('./releaseNotes')>('./releaseNotes')
      expect(() => module.getReleaseNotes()).toThrow(
        failure === 'missing' ? 'Release notes file is missing' : 'missing release notes table',
      )
      broken = false
      expect(module.getReleaseNotes()).toEqual(parseReleaseNotes(table()))
    })
  })
})
