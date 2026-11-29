const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

const { openDatabase } = require('../database.cjs')
const { createAuthStorage } = require('../authStorage.cjs')
const { createCoursesRepository } = require('../repositories/coursesRepo.cjs')

function createMockSafeStorage({ available = true } = {}) {
  return {
    isEncryptionAvailable: () => available,
    encryptString: (str) => Buffer.from(`ENC:${Buffer.from(str, 'utf8').toString('base64')}`, 'utf8'),
    decryptString: (buf) => {
      const raw = buf.toString('utf8')
      assert.ok(raw.startsWith('ENC:'), 'Expected encrypted payload prefix')
      return Buffer.from(raw.slice(4), 'base64').toString('utf8')
    },
  }
}

function setupTempEnv() {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'protracker-step1-'))
  const dbPath = path.join(tempDir, 'protracker.sqlite')
  const db = openDatabase(dbPath)
  const app = { getPath: () => tempDir }
  return { tempDir, dbPath, db, app }
}

test('authStorage: encrypted session persistence, fail-closed encryption, offline startup, refresh, 401/403 revoke, logout', async () => {
  const { tempDir, db, app } = setupTempEnv()

  try {
    // 1. Fail securely when encryption is unavailable
    const unavailableAuth = createAuthStorage({
      app,
      safeStorage: createMockSafeStorage({ available: false }),
      database: db,
    })
    assert.throws(
      () =>
        unavailableAuth.saveSession({
          user: { id: 1, username: 'alice', email: 'alice@example.com' },
          access: 'acc-1',
          refresh: 'ref-1',
          apiBaseUrl: 'http://127.0.0.1:8000/api',
        }),
      /unavailable/i
    )
    assert.equal(fs.existsSync(path.join(tempDir, 'auth.enc')), false)

    // 2. Save session with safeStorage
    let fetchMode = 'offline'
    const mockFetch = async (url, options = {}) => {
      if (fetchMode === 'offline') {
        throw new Error('Network unreachable')
      }
      if (fetchMode === 'refresh-ok') {
        if (url.endsWith('/auth/me/')) {
          if (options.headers.Authorization === 'Bearer acc-1') {
            return { ok: false, status: 401 }
          }
          if (options.headers.Authorization === 'Bearer acc-2') {
            return {
              ok: true,
              status: 200,
              json: async () => ({
                id: 1,
                username: 'alice',
                email: 'alice@example.com',
                first_name: 'Alice',
                last_name: 'Updated',
              }),
            }
          }
        }
        if (url.endsWith('/auth/refresh/')) {
          return {
            ok: true,
            status: 200,
            json: async () => ({ access: 'acc-2' }),
          }
        }
      }
      if (fetchMode === 'revoked') {
        return { ok: false, status: 401 }
      }
      return { ok: false, status: 500 }
    }

    const auth = createAuthStorage({
      app,
      safeStorage: createMockSafeStorage({ available: true }),
      database: db,
      fetchImpl: mockFetch,
    })

    const saved = auth.saveSession({
      user: { id: 1, username: 'alice', email: 'alice@example.com' },
      access: 'acc-1',
      refresh: 'ref-1',
      apiBaseUrl: 'http://127.0.0.1:8000/api',
    })
    assert.equal(saved.authenticated, true)
    assert.equal(saved.user.username, 'alice')

    // Ensure raw token is not stored in plaintext in auth.enc or SQLite
    const encRaw = fs.readFileSync(path.join(tempDir, 'auth.enc'), 'utf8')
    assert.equal(encRaw.includes('acc-1'), false)
    assert.equal(encRaw.includes('ref-1'), false)

    // getSession must never expose raw tokens
    const session = auth.getSession()
    assert.equal(session.authenticated, true)
    assert.equal(session.user.username, 'alice')
    assert.equal('access' in session, false)
    assert.equal('refresh' in session, false)

    // 3. Restart while offline: network error keeps session and cached user unlocked
    fetchMode = 'offline'
    const offlineValidation = await auth.validateSession()
    assert.equal(offlineValidation.status, 'offline')
    assert.equal(offlineValidation.user.username, 'alice')
    assert.ok(auth.getSession(), 'Session must remain after offline check')

    // 4. Online token refresh: 401 -> refresh -> 200 updates encrypted token and user
    fetchMode = 'refresh-ok'
    const refreshed = await auth.validateSession()
    assert.equal(refreshed.status, 'refreshed')
    assert.equal(refreshed.user.last_name, 'Updated')

    // 5. Confirmed 401/403 clears session
    fetchMode = 'revoked'
    const revoked = await auth.validateSession()
    assert.equal(revoked.status, 'revoked')
    assert.equal(revoked.user, null)
    assert.equal(auth.getSession(), null)

    // 6. Explicit logout clears session
    auth.saveSession({
      user: { id: 1, username: 'alice', email: 'alice@example.com' },
      access: 'acc-3',
      refresh: 'ref-3',
      apiBaseUrl: 'http://127.0.0.1:8000/api',
    })
    assert.ok(auth.getSession())
    auth.logout()
    assert.equal(auth.getSession(), null)
  } finally {
    db.close()
    fs.rmSync(tempDir, { recursive: true, force: true })
  }
})

test('coursesRepo: transactional CRUD, filtering, searching, ordering, pagination, and two-user isolation', () => {
  const { tempDir, db, app } = setupTempEnv()

  try {
    const safeStorage = createMockSafeStorage({ available: true })
    const auth = createAuthStorage({ app, safeStorage, database: db })
    const repo = createCoursesRepository(db)

    // User A logs in
    auth.saveSession({
      user: { id: 10, username: 'user_a', email: 'a@example.com' },
      access: 'a-acc',
      refresh: 'a-ref',
      apiBaseUrl: 'http://127.0.0.1:8000/api',
    })
    const userALocalId = auth.getActiveUserLocalId()

    // Create 6 courses for User A (tests pagination page size = 5)
    const createdCourses = []
    for (let i = 1; i <= 6; i += 1) {
      const c = repo.createCourse(userALocalId, {
        title: `Course Number ${i}`,
        description: i === 2 ? 'Special Python Track' : `Desc ${i}`,
        platform: i % 2 === 0 ? 'Udemy' : 'Youtube',
        course_url: `https://example.com/course-${i}`,
        progress: i === 6 ? 100 : i * 10,
      })
      createdCourses.push(c)
    }

    assert.equal(createdCourses[5].status, 'completed')
    assert.ok(createdCourses[5].completed_at)
    assert.equal(createdCourses[0].status, 'in_progress')

    // Verify progress_history & sync_queue entries were created transactionally
    const histCount = db
      .prepare('SELECT COUNT(*) AS c FROM progress_history WHERE owner_user_id = ?')
      .get(userALocalId).c
    assert.equal(histCount, 6)

    const queueCount = db
      .prepare("SELECT COUNT(*) AS c FROM sync_queue WHERE owner_user_id = ? AND operation = 'create'")
      .get(userALocalId).c
    assert.equal(queueCount, 6)

    // Pagination
    const page1 = repo.getCourses(userALocalId, { page: 1 })
    assert.equal(page1.count, 6)
    assert.equal(page1.results.length, 5)
    assert.ok(page1.next)
    assert.equal(page1.previous, null)

    const page2 = repo.getCourses(userALocalId, { page: 2 })
    assert.equal(page2.results.length, 1)
    assert.equal(page2.next, null)
    assert.ok(page2.previous)

    // Filtering, Search, Ordering
    const udemyCompleted = repo.getCourses(userALocalId, {
      platform: 'Udemy',
      status: 'completed',
    })
    assert.equal(udemyCompleted.count, 1)
    assert.equal(udemyCompleted.results[0].title, 'Course Number 6')

    const searched = repo.getCourses(userALocalId, { search: 'python' })
    assert.equal(searched.count, 1)
    assert.equal(searched.results[0].title, 'Course Number 2')

    const orderedAsc = repo.getCourses(userALocalId, { ordering: 'progress' })
    assert.equal(orderedAsc.results[0].progress, 10)

    // Patch & Update
    const targetId = createdCourses[0].id
    const patched = repo.patchCourse(userALocalId, targetId, { progress: 100 })
    assert.equal(patched.status, 'completed')
    assert.ok(patched.completed_at)

    const updated = repo.updateCourse(userALocalId, targetId, {
      title: 'Course Number 1 Updated',
      description: 'Updated desc',
      platform: 'Coursera',
      course_url: 'https://coursera.org/learn/test',
      progress: 50,
    })
    assert.equal(updated.status, 'in_progress')
    assert.equal(updated.completed_at, null)

    // Two-user data isolation: User B logs in
    auth.saveSession({
      user: { id: 20, username: 'user_b', email: 'b@example.com' },
      access: 'b-acc',
      refresh: 'b-ref',
      apiBaseUrl: 'http://127.0.0.1:8000/api',
    })
    const userBLocalId = auth.getActiveUserLocalId()
    assert.notEqual(userALocalId, userBLocalId)

    const userBCourses = repo.getCourses(userBLocalId, {})
    assert.equal(userBCourses.count, 0)
    assert.throws(() => repo.getCourse(userBLocalId, targetId), /not found/i)
    assert.throws(
      () => repo.patchCourse(userBLocalId, targetId, { progress: 0 }),
      /not found/i
    )
    assert.throws(() => repo.deleteCourse(userBLocalId, targetId), /not found/i)

    // Soft delete by User A
    repo.deleteCourse(userALocalId, targetId)
    assert.throws(() => repo.getCourse(userALocalId, targetId), /not found/i)
    const afterDelete = repo.getCourses(userALocalId, {})
    assert.equal(afterDelete.count, 5)
    const softDeletedRow = db
      .prepare('SELECT is_deleted FROM courses WHERE local_id = ?')
      .get(targetId)
    assert.equal(softDeletedRow.is_deleted, 1)
  } finally {
    db.close()
    fs.rmSync(tempDir, { recursive: true, force: true })
  }
})
