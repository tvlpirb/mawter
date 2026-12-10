import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { deleteDB, openDB } from 'idb'
import { del, get, set } from 'idb-keyval'

import {
  deleteAllLocalDatabases,
  openLocalDatabase,
} from '../src/local/db'
import {
  migrateLegacyQueryCache,
  migrateLegacyWebStorage,
} from '../src/local/legacy-migration'

const SUFFIX = Math.random().toString(36).slice(2)
const NEW_DB = `mawter.workspace.test-migration-${SUFFIX}`
const LEGACY_DB = `driveiq.workspace.test-migration-${SUFFIX}`

beforeEach(async () => {
  localStorage.clear()
  sessionStorage.clear()
  await deleteAllLocalDatabases()
  await deleteDB(LEGACY_DB).catch(() => {})
})

afterEach(async () => {
  localStorage.clear()
  sessionStorage.clear()
  await del('driveiq.queryCache.test')
  await del('mawter.queryCache.test')
  await deleteAllLocalDatabases()
})

describe('rename migration', () => {
  it('moves local and session storage keys to the new namespace', () => {
    localStorage.setItem('driveiq.workspace', 'local')
    localStorage.setItem('driveiq.theme', 'carbon')
    localStorage.setItem('driveiq.units', 'imperial')
    sessionStorage.setItem('driveiq.tabPath', '/vehicles')

    migrateLegacyWebStorage()

    expect(localStorage.getItem('mawter.workspace')).toBe('local')
    expect(localStorage.getItem('mawter.theme')).toBe('carbon')
    expect(localStorage.getItem('mawter.units')).toBe('imperial')
    expect(localStorage.getItem('driveiq.workspace')).toBeNull()
    expect(localStorage.getItem('driveiq.theme')).toBeNull()
    expect(sessionStorage.getItem('mawter.tabPath')).toBe('/vehicles')
    expect(sessionStorage.getItem('driveiq.tabPath')).toBeNull()
  })

  it('does not overwrite a value already written under the new name', () => {
    localStorage.setItem('driveiq.workspace', 'local')
    localStorage.setItem('mawter.workspace', 'account')

    migrateLegacyWebStorage()

    expect(localStorage.getItem('mawter.workspace')).toBe('account')
    expect(localStorage.getItem('driveiq.workspace')).toBeNull()
  })

  it('copies a legacy workspace database and deletes the old one', async () => {
    const legacy = await openDB(LEGACY_DB, 1, {
      upgrade(db) {
        db.createObjectStore('vehicles', { keyPath: 'id' })
      },
    })
    await legacy.put('vehicles', { id: 'v1', name: 'Legacy car' })
    legacy.close()

    const db = await openLocalDatabase(NEW_DB)

    expect(await db.get('vehicles', 'v1')).toMatchObject({
      name: 'Legacy car',
    })
    const names = (await indexedDB.databases()).map((database) => database.name)
    expect(names).not.toContain(LEGACY_DB)
    expect(names).toContain(NEW_DB)
  })

  it('copies the persisted query cache keys', async () => {
    await set('driveiq.queryCache.test', 'cached')

    await migrateLegacyQueryCache()

    expect(await get('mawter.queryCache.test')).toBe('cached')
    expect(await get('driveiq.queryCache.test')).toBeUndefined()
  })
})
