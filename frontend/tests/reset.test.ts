import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { clearBrowserData } from '../src/data/reset'
import { localDatabaseName, openLocalDatabase } from '../src/local/db'

beforeEach(() => {
  localStorage.clear()
  sessionStorage.clear()
})

afterEach(() => {
  localStorage.clear()
  sessionStorage.clear()
})

describe('clearBrowserData', () => {
  it('removes OdoJournal storage and databases but keeps Clerk keys', async () => {
    const db = await openLocalDatabase(localDatabaseName())
    await db.put('meta', { key: 'hello', value: 'world' })
    localStorage.setItem('odojournal.units', 'imperial')
    localStorage.setItem('mawter.theme', 'carbon')
    localStorage.setItem('mawter.workspace', 'local')
    localStorage.setItem('clerk-keep', 'yes')
    sessionStorage.setItem('odojournal.tabPath', '[]')
    sessionStorage.setItem('mawter.tabPath', '[]')
    sessionStorage.setItem('keep', 'yes')

    await clearBrowserData()

    expect(localStorage.getItem('odojournal.units')).toBeNull()
    expect(localStorage.getItem('mawter.theme')).toBeNull()
    expect(localStorage.getItem('mawter.workspace')).toBeNull()
    expect(localStorage.getItem('clerk-keep')).toBe('yes')
    expect(sessionStorage.getItem('odojournal.tabPath')).toBeNull()
    expect(sessionStorage.getItem('mawter.tabPath')).toBeNull()
    expect(sessionStorage.getItem('keep')).toBe('yes')

    const names = (
      await (
        indexedDB as IDBFactory & {
          databases: () => Promise<IDBDatabaseInfo[]>
        }
      ).databases()
    ).map((database) => database.name)
    expect(names).not.toContain(localDatabaseName())
  })
})
