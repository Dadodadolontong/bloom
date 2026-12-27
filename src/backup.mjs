import { DatabaseSync } from 'node:sqlite'
import {
  mkdirSync,
  chmodSync,
  copyFileSync,
  constants,
  unlinkSync,
  existsSync,
  readdirSync,
} from 'node:fs'
import { join, basename, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

export function verifyDatabase(file) {
  const db = new DatabaseSync(file, { readOnly: true })
  try {
    const result = db.prepare('PRAGMA integrity_check').all()
    if (result.length !== 1 || result[0].integrity_check !== 'ok')
      throw Error('SQLite integrity check failed')
    const state = JSON.parse(
      db.prepare('SELECT data FROM crm WHERE id=1').get()?.data,
    )
    if (
      typeof state.demo !== 'boolean' ||
      !['customers', 'orders', 'products'].every((key) =>
        Array.isArray(state[key]),
      )
    )
      throw Error('Invalid Bloom state')
    for (const table of ['unit_images', 'cs_users', 'agent_keys'])
      db.prepare('SELECT count(*) FROM ' + table).get()
    return {
      demo: state.demo,
      customers: state.customers.length,
      orders: state.orders.length,
    }
  } finally {
    db.close()
  }
}

export function restore(source, target) {
  if (
    !source ||
    !target ||
    ['', '-journal', '-wal', '-shm'].some((suffix) =>
      existsSync(target + suffix),
    )
  )
    throw Error('Choose an unused restore destination')
  verifyDatabase(source)
  copyFileSync(source, target, constants.COPYFILE_EXCL)
  try {
    chmodSync(target, 0o600)
    return verifyDatabase(target)
  } catch (err) {
    unlinkSync(target)
    throw err
  }
}

export function backup(
  db,
  file,
  now = Date.now(),
  directory = file + '.backups',
) {
  if (file === ':memory:') throw Error('Use a persistent database for backups')
  mkdirSync(directory, { recursive: true, mode: 0o700 })
  const name = now + '-' + crypto.randomUUID().slice(0, 8) + '.sqlite'
  const target = join(directory, name)
  db.prepare('VACUUM INTO ?').run(target)
  chmodSync(target, 0o600)
  const verified = verifyDatabase(target)
  return { name, at: now, ...verified }
}

export function dailyBackup(db, file, state, now = Date.now()) {
  if (file === ':memory:' || now - (state.lastBackup?.at || 0) < 86400000)
    return
  const directory = file + '.backups'
  state.lastBackup = backup(db, file, now)
  // Rotate only scheduled snapshots created by this database.
  const managed = (state.scheduledBackups ??= [])
  managed.push(state.lastBackup.name)
  while (managed.length > 7) {
    const name = managed[0]
    if (
      basename(name) === name &&
      /^\d+-[a-f0-9]{8}\.sqlite$/.test(name) &&
      readdirSync(directory).includes(name)
    )
      unlinkSync(join(directory, name))
    managed.shift()
  }
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  const [operation, source, target] = process.argv.slice(2)
  if (operation === 'restore') console.log(restore(source, target))
  else if (operation === 'verify') console.log(verifyDatabase(source))
  else throw Error('Use verify SNAPSHOT or restore SNAPSHOT NEW_DATABASE')
}
