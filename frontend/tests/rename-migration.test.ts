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
const NEW_DB = `odojournal.workspace.test-migration-${SUFFIX}`
const MAWTER_DB = `mawter.workspace.test-migration-${SUFFIX}`
const DRIVEIQ_DB = `driveiq.workspace.test-migration-${SUFFIX}`

async function makeLegacyDb(name: string, carName: string): Promise<void> {
  const legacy = await openDB(name, 1, {
    upgrade(db) {
      db.createObjectStore('vehicles', { keyPath: 'id' })
    },
  })
  await legacy.put('vehicles', { id: 'v1', name: carName })
  legacy.close()
}

beforeEach(async () => {
  localStorage.clear()
  sessionStorage.clear()
  await deleteAllLocalDatabases()
  await deleteDB(MAWTER_DB).catch(() => {})
  await deleteDB(DRIVEIQ_DB).catch(() => {})
  await deleteDB(NEW_DB).catch(() => {})
})

afterEach(async () => {
  localStorage.clear()
  sessionStorage.clear()
  await del('driveiq.queryCache.test')
  await del('mawter.queryCache.test')
  await del('odojournal.queryCache.test')
  await deleteAllLocalDatabases()
})

describe('rename migration', () => {
  it('moves both legacy storage namespaces forward', () => {
    localStorage.setItem('mawter.workspace', 'local')
    localStorage.setItem('mawter.theme', 'carbon')
    localStorage.setItem('driveiq.units', 'imperial')
    sessionStorage.setItem('mawter.tabPath', '/vehicles')
    sessionStorage.setItem('driveiq.tabPath', '/service')

    migrateLegacyWebStorage()

    expect(localStorage.getItem('odojournal.workspace')).toBe('local')
    expect(localStorage.getItem('odojournal.theme')).toBe('carbon')
    expect(localStorage.getItem('odojournal.units')).toBe('imperial')
    expect(localStorage.getItem('mawter.workspace')).toBeNull()
    expect(localStorage.getItem('driveiq.units')).toBeNull()
    // The newer mawter value wins when both legacy namespaces hold a key.
    expect(sessionStorage.getItem('odojournal.tabPath')).toBe('/vehicles')
    expect(sessionStorage.getItem('mawter.tabPath')).toBeNull()
    expect(sessionStorage.getItem('driveiq.tabPath')).toBeNull()
  })

  it('does not overwrite a value already written under the new name', () => {
    localStorage.setItem('mawter.workspace', 'local')
    localStorage.setItem('odojournal.workspace', 'account')

    migrateLegacyWebStorage()

    expect(localStorage.getItem('odojournal.workspace')).toBe('account')
    expect(localStorage.getItem('mawter.workspace')).toBeNull()
  })

  it('copies a legacy mawter workspace database and deletes the old one', async () => {
    await makeLegacyDb(MAWTER_DB, 'Legacy Mawter car')

    const db = await openLocalDatabase(NEW_DB)

    expect(await db.get('vehicles', 'v1')).toMatchObject({
      name: 'Legacy Mawter car',
    })
    const names = (await indexedDB.databases()).map((database) => database.name)
    expect(names).not.toContain(MAWTER_DB)
    expect(names).toContain(NEW_DB)
  })

  it('copies an older driveiq workspace database when no newer one exists', async () => {
    await makeLegacyDb(DRIVEIQ_DB, 'Legacy driveIQ car')

    const db = await openLocalDatabase(NEW_DB)

    expect(await db.get('vehicles', 'v1')).toMatchObject({
      name: 'Legacy driveIQ car',
    })
    const names = (await indexedDB.databases()).map((database) => database.name)
    expect(names).not.toContain(DRIVEIQ_DB)
    expect(names).toContain(NEW_DB)
  })

  it('prefers the newer mawter database when both legacy copies exist', async () => {
    await makeLegacyDb(DRIVEIQ_DB, 'Older car')
    await makeLegacyDb(MAWTER_DB, 'Newer car')

    const db = await openLocalDatabase(NEW_DB)

    expect(await db.get('vehicles', 'v1')).toMatchObject({
      name: 'Newer car',
    })
  })

  it('copies persisted query cache keys from both legacy prefixes', async () => {
    await set('mawter.queryCache.test', 'mawter-cached')
    await set('driveiq.queryCache.test', 'driveiq-cached')

    await migrateLegacyQueryCache()

    expect(await get('odojournal.queryCache.test')).toBe('mawter-cached')
    expect(await get('mawter.queryCache.test')).toBeUndefined()
    expect(await get('driveiq.queryCache.test')).toBeUndefined()
  })
})
