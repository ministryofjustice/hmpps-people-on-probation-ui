import { readFileSync } from 'node:fs'
import path from 'node:path'

export interface ReleaseNote {
  prodDate: string
  feature: string
  description: string
  featureFlag?: string
  pages: string[]
  pr?: string
}

const columns = ['Prod date', 'Feature', 'Description', 'Feature flag', 'Pages', 'PR']

export function parseReleaseNotes(markdown: string): ReleaseNote[] {
  const lines = markdown.split(/\r?\n/)
  const releases: ReleaseNote[] = []
  let state: 'before' | 'separator' | 'rows' | 'after' = 'before'

  const fail = (line: number, message: string): never => {
    throw new Error(`Invalid RELEASE_NOTES.md at line ${line}: ${message}`)
  }

  const cellsAt = (line: string, lineNumber: number): string[] => {
    if (!line.startsWith('|') || !line.endsWith('|')) {
      fail(lineNumber, 'table rows must start and end with |')
    }
    const cells = line
      .slice(1, -1)
      .split('|')
      .map(cell => cell.trim())
    if (cells.length !== columns.length) {
      fail(lineNumber, `expected ${columns.length} columns, received ${cells.length}`)
    }
    return cells
  }

  for (const [index, source] of lines.entries()) {
    const line = source.trim()
    const lineNumber = index + 1

    if (!line) {
      if (state === 'separator') fail(lineNumber, 'missing table separator')
      if (state === 'rows') state = 'after'
    } else if (state === 'before') {
      if (line.includes('|')) {
        const cells = cellsAt(line, lineNumber)
        if (cells.some((cell, column) => cell !== columns[column])) {
          fail(lineNumber, `expected header: ${columns.join(' | ')}`)
        }
        state = 'separator'
      }
    } else if (state === 'separator') {
      const cells = cellsAt(line, lineNumber)
      if (cells.some(cell => !/^:?-{3,}:?$/.test(cell))) fail(lineNumber, 'invalid table separator')
      state = 'rows'
    } else if (state === 'after') {
      if (line.includes('|')) fail(lineNumber, 'expected exactly one release notes table')
    } else {
      const [prodDate, feature, description, featureFlag, pages, pr] = cellsAt(line, lineNumber)
      const date = new Date(`${prodDate}T00:00:00Z`)
      if (
        !/^\d{4}-\d{2}-\d{2}$/.test(prodDate) ||
        Number.isNaN(date.getTime()) ||
        date.toISOString().slice(0, 10) !== prodDate
      ) {
        fail(lineNumber, `invalid production date "${prodDate}"; expected a real yyyy-MM-dd date`)
      }
      if (!feature || !description) fail(lineNumber, 'feature and description must not be blank')

      releases.push({
        prodDate,
        feature,
        description,
        ...(featureFlag ? { featureFlag } : {}),
        pages: pages
          .split(',')
          .map(page => page.trim())
          .filter(Boolean),
        ...(pr ? { pr } : {}),
      })
    }
  }

  if (state === 'before') fail(1, 'missing release notes table')
  if (state === 'separator') fail(lines.length, 'missing table separator')
  if (!releases.length) fail(lines.length, 'release notes table has no releases')
  return releases
}

let releaseNotes: ReleaseNote[] | undefined

export function getReleaseNotes(): ReleaseNote[] {
  if (!releaseNotes) {
    releaseNotes = parseReleaseNotes(readFileSync(path.resolve(process.cwd(), 'RELEASE_NOTES.md'), 'utf8'))
  }
  return releaseNotes
}
