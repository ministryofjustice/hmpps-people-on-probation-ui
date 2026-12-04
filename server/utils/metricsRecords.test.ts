import { inviteRecordsTable, isRecordListKey, recordList, recordsPagination, userRecordsTable } from './metricsRecords'
import { inviteDetailsFixture, userDetailsFixture } from '../testutils/metrics'

describe('metrics records', () => {
  const href = (n: number) => `?page=${n}`

  it('knows which lists exist and maps invite lists to API groups', () => {
    expect(isRecordListKey('failed')).toBe(true)
    expect(isRecordListKey('constructor')).toBe(false)
    expect(recordList('awaiting-response')).toMatchObject({ tab: 'invites', group: 'AWAITING_RESPONSE' })
    expect(recordList('users-logged-in')).toMatchObject({ tab: 'logins' })
  })

  it('formats user rows with yes/no flags and readable missing values', () => {
    const table = userRecordsTable('Registered users', userDetailsFixture().content)
    expect(table.rows[0].map(cell => cell.text)).toEqual([
      'X000001',
      'Active',
      'PRACTITIONER1',
      '15 June 2026',
      '16 June 2026',
      '1,250',
      '3',
      '20 July 2026',
      '20 July 2026',
      '1',
      '1 July 2026',
      'Yes',
      'No',
    ])
    expect(table.rows[1].map(cell => cell.text)).toEqual(expect.arrayContaining(['Not recorded', 'None', 'No', 'Yes']))
  })

  it('leaves out period login columns for all time', () => {
    const table = userRecordsTable('Registered users', userDetailsFixture().content, true)
    expect(table.head.map(cell => cell.text)).toContain('Total logins')
    expect(table.head.map(cell => cell.text)).not.toContain('Logins in period')
    expect(table.rows[0]).toHaveLength(table.head.length)
  })

  it('formats invite rows', () => {
    const table = inviteRecordsTable('Failed invites', inviteDetailsFixture().content)
    expect(table.head.map(cell => cell.text)).toContain('Expires')
    expect(table.rows[0].map(cell => cell.text).slice(0, 3)).toEqual(['X000003', 'Failed', 'PRACTITIONER2'])
  })

  it('has no pagination for a single page', () => {
    expect(recordsPagination({ page: 0, size: 20, totalElements: 5, totalPages: 1 }, 1, href)).toBeUndefined()
  })

  it('shows first, last and neighbouring pages with ellipses', () => {
    const pagination = recordsPagination({ page: 4, size: 20, totalElements: 200, totalPages: 10 }, 5, href)
    expect(pagination.items).toEqual([
      { number: 1, href: '?page=1', current: false },
      { ellipsis: true },
      { number: 4, href: '?page=4', current: false },
      { number: 5, href: '?page=5', current: true },
      { number: 6, href: '?page=6', current: false },
      { ellipsis: true },
      { number: 10, href: '?page=10', current: false },
    ])
    expect(pagination.previous).toEqual({ href: '?page=4' })
    expect(pagination.next).toEqual({ href: '?page=6' })
  })

  it('links back to the last page when the requested page is beyond it', () => {
    const pagination = recordsPagination({ page: 11, size: 20, totalElements: 60, totalPages: 3 }, 12, href)
    expect(pagination.previous).toEqual({ href: '?page=3' })
    expect(pagination.next).toBeUndefined()
  })
})
