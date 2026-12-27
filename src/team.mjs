import { randomUUID, scryptSync, timingSafeEqual } from 'node:crypto'
const admin = { id: 'admin', name: 'Admin', username: 'admin', role: 'admin' }
const profile = ({ id, username, name, phone, enabled, alerts }) => ({
  id,
  username,
  name,
  phone,
  enabled: !!enabled,
  alerts: !!alerts,
  role: 'cs',
})
const derive = (password, salt) =>
  scryptSync(password, salt, 64, {
    N: 32768,
    r: 8,
    p: 3,
    maxmem: 64 * 1024 * 1024,
  })
export function teamStore(db, password) {
  db.exec(
    'CREATE TABLE IF NOT EXISTS cs_users(id TEXT PRIMARY KEY,username TEXT UNIQUE,name TEXT,phone TEXT UNIQUE,enabled INTEGER,alerts INTEGER,salt TEXT,digest BLOB)',
  )
  const sessions = new Map(),
    failures = new Map()
  function invalidate(id) {
    for (const [token, v] of sessions) if (v.id === id) sessions.delete(token)
  }
  function list() {
    return db
      .prepare(
        'SELECT id,username,name,phone,enabled,alerts FROM cs_users ORDER BY name',
      )
      .all()
      .map(profile)
  }
  function saveUser(b) {
    const old =
      b.userId && db.prepare('SELECT * FROM cs_users WHERE id=?').get(b.userId)
    if (b.userId && !old) throw Error('Unknown account')
    const username = b.username.trim().toLowerCase(),
      name = b.name.trim(),
      phone = b.phone.trim().replace(/^\+/, '')
    if (
      !/^[a-z0-9_.-]{3,48}$/.test(username) ||
      username === 'admin' ||
      !name ||
      name.length > 80 ||
      !/^[1-9]\d{7,14}$/.test(phone)
    )
      throw Error(
        'Enter a name, unique username and WhatsApp number including country code.',
      )
    if (!old || b.password) {
      if (
        typeof b.password !== 'string' ||
        b.password.length < 12 ||
        b.password.length > 256
      )
        throw Error('Use a password of 12–256 characters')
    }
    if (
      list().some(
        (x) =>
          x.id !== old?.id && (x.username === username || x.phone === phone),
      )
    )
      throw Error('Username or WhatsApp number already assigned')
    const id = old?.id || randomUUID(),
      salt = b.password ? randomUUID() : old.salt
    const hash = b.password ? derive(b.password, salt) : old.digest
    db.prepare('INSERT OR REPLACE INTO cs_users VALUES(?,?,?,?,?,?,?,?)').run(
      id,
      username,
      name,
      phone,
      Number(b.enabled === 'on'),
      Number(b.alerts === 'on'),
      salt,
      hash,
    )
    invalidate(id)
  }
  function login(b) {
    const username = String(b.username || 'admin')
      .trim()
      .toLowerCase()
    if (
      username.length > 48 ||
      typeof b.password !== 'string' ||
      b.password.length > 256
    )
      return
    const now = Date.now()
    for (const [k, f] of failures) if (f.until <= now) failures.delete(k)
    const key = username === 'admin' ? 'admin' : 'staff:' + username
    const f = failures.get(key) || { until: now + 60000, count: 0 }
    if (f.count >= 8 || failures.size > 500) return
    let id
    if (username === 'admin') {
      if (password && b.password === password) id = 'admin'
    } else {
      const row = db
        .prepare('SELECT * FROM cs_users WHERE username=? AND enabled=1')
        .get(username)
      if (row && timingSafeEqual(derive(b.password, row.salt), row.digest))
        id = row.id
    }
    if (!id) {
      f.count++
      failures.set(key, f)
      return
    }
    failures.delete(key)
    for (const [k, v] of sessions) if (v.until <= now) sessions.delete(k)
    const token = randomUUID()
    sessions.set(token, { id, until: now + 12 * 3600000 })
    return token
  }
  function current(token) {
    if (!password) return admin
    const session = sessions.get(token)
    if (!session || session.until <= Date.now()) return
    return session.id === 'admin'
      ? admin
      : list().find((u) => u.enabled && u.id === session.id)
  }
  return {
    login,
    current,
    list,
    saveUser,
    logout: (token) => sessions.delete(token),
  }
}
