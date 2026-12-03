const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

const { openDatabase } = require('../database.cjs')
const { createAuthStorage } = require('../authStorage.cjs')
const { createApiClient } = require('../apiClient.cjs')
const { createCoursesRepository } = require('../repositories/coursesRepo.cjs')
const { createLessonsRepository } = require('../repositories/lessonsRepo.cjs')
const { createGoalsRepository } = require('../repositories/goalsRepo.cjs')
const { createLearningSessionsRepository } = require('../repositories/learningSessionsRepo.cjs')
const { createSyncEngine } = require('../sync/syncEngine.cjs')

function createMockSafeStorage() {
  return {
    isEncryptionAvailable: () => true,
    encryptString: (str) => Buffer.from(`enc:${str}`, 'utf8'),
    decryptString: (buf) => {
      const raw = buf.toString('utf8')
      if (!raw.startsWith('enc:')) throw new Error('Invalid cipher')
      return raw.slice(4)
    },
  }
}

function setupTempEnv() {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'protracker-step6-'))
  const dbPath = path.join(tempDir, 'protracker.sqlite')
  const db = openDatabase(dbPath)
  const app = { getPath: () => tempDir }
  return { tempDir, db, app }
}

test('offline mutations queue cleanly and sync in dependency order when reconnected', async () => {
  const { tempDir, db, app } = setupTempEnv()

  try {
    let online = false
    const pushedEndpoints = []
    let nextServerId = 500

    const authStorage = createAuthStorage({
      app,
      safeStorage: createMockSafeStorage(),
      database: db,
    })
    authStorage.saveSession({
      user: { id: 10, username: 'offline_user', email: 'off@example.com' },
      access: 'token-user-10',
      refresh: 'refresh-user-10',
      apiBaseUrl: 'http://127.0.0.1:8000/api',
    })

    const coursesRepo = createCoursesRepository(db)
    const lessonsRepo = createLessonsRepository(db)
    const goalsRepo = createGoalsRepository(db)
    const sessionsRepo = createLearningSessionsRepository(db)

    const apiClient = createApiClient({
      authStorage,
      fetchImpl: async (url, init = {}) => {
        const method = (init.method || 'GET').toUpperCase()
        const pathname = new URL(url).pathname
        pushedEndpoints.push(`${method} ${pathname}`)

        if (method === 'GET') {
          return {
            ok: true,
            status: 200,
            json: async () => ({ count: 0, next: null, previous: null, results: [] }),
          }
        }

        const body = init.body ? JSON.parse(init.body) : {}
        const id = nextServerId++
        return {
          ok: true,
          status: 201,
          json: async () => ({ id, ...body, progress: body.progress ?? 0, status: body.status || 'not_started' }),
        }
      },
    })

    const syncEngine = createSyncEngine({
      db,
      authStorage,
      apiClient,
      isOnlineFn: () => online,
    })

    const ownerUserId = authStorage.getActiveUserLocalId()

    // Create course, lesson, and session while offline
    const course = coursesRepo.createCourse(ownerUserId, {
      title: 'Offline Course',
      platform: 'Others',
      course_url: 'https://example.com/offline',
    })
    const added = lessonsRepo.addLesson(ownerUserId, course.id, {
      title: 'Offline Lesson 1',
      duration_seconds: 600,
    })
    lessonsRepo.toggleLesson(ownerUserId, course.id, added.lesson.id, true)
    sessionsRepo.createLearningSession(ownerUserId, {
      course: course.id,
      duration_minutes: 20,
      learning_date: '2026-12-03',
    })

    const offlineSync = await syncEngine.syncNow(ownerUserId)
    assert.equal(offlineSync.status, 'offline')
    assert.equal(pushedEndpoints.length, 0)

    // Reconnect and sync
    online = true
    const onlineSync = await syncEngine.syncNow(ownerUserId)
    assert.equal(onlineSync.status, 'synced')
    assert.equal(onlineSync.pendingCount, 0)

    const coursePostIdx = pushedEndpoints.findIndex((e) => e === 'POST /api/courses/')
    const lessonPostIdx = pushedEndpoints.findIndex((e) => e.includes('/lessons/'))
    const sessionPostIdx = pushedEndpoints.findIndex((e) => e === 'POST /api/learning-sessions/')
    assert.ok(coursePostIdx !== -1)
    assert.ok(lessonPostIdx > coursePostIdx)
    assert.ok(sessionPostIdx > coursePostIdx)

    // Verify coursesRepo/goalsRepo remain clean
    assert.equal(coursesRepo.getCourses(ownerUserId).count, 1)
    assert.equal(goalsRepo.getGoals(ownerUserId).count, 0)
  } finally {
    db.close()
    fs.rmSync(tempDir, { recursive: true, force: true })
  }
})

test('two-user isolation: user B cannot see or sync user A offline data', async () => {
  const { tempDir, db, app } = setupTempEnv()

  try {
    const authStorage = createAuthStorage({
      app,
      safeStorage: createMockSafeStorage(),
      database: db,
    })
    const coursesRepo = createCoursesRepository(db)
    const goalsRepo = createGoalsRepository(db)
    const sessionsRepo = createLearningSessionsRepository(db)

    // User A creates offline records
    authStorage.saveSession({
      user: { id: 1, username: 'user_a', email: 'a@example.com' },
      access: 'token-a',
      refresh: 'refresh-a',
      apiBaseUrl: 'http://127.0.0.1:8000/api',
    })
    const userAId = authStorage.getActiveUserLocalId()
    coursesRepo.createCourse(userAId, {
      title: 'User A Secret Course',
      platform: 'Udemy',
      course_url: 'https://udemy.com/a',
    })
    goalsRepo.createGoal(userAId, {
      title: 'User A Goal',
      goal_type: 'course_target',
      target_value: 2,
      start_date: '2026-12-01',
      end_date: '2026-12-31',
    })
    sessionsRepo.createLearningSession(userAId, {
      duration_minutes: 30,
      learning_date: '2026-12-03',
    })

    // User A logs out, User B logs in
    authStorage.logout()
    authStorage.saveSession({
      user: { id: 2, username: 'user_b', email: 'b@example.com' },
      access: 'token-b',
      refresh: 'refresh-b',
      apiBaseUrl: 'http://127.0.0.1:8000/api',
    })
    const userBId = authStorage.getActiveUserLocalId()
    assert.notEqual(userAId, userBId)

    assert.equal(coursesRepo.getCourses(userBId).count, 0)
    assert.equal(goalsRepo.getGoals(userBId).count, 0)
    assert.equal(sessionsRepo.getLearningSessions(userBId).count, 0)

    const userBPushes = []
    const apiClient = createApiClient({
      authStorage,
      fetchImpl: async (url, init = {}) => {
        const method = (init.method || 'GET').toUpperCase()
        if (method !== 'GET') {
          userBPushes.push(`${method} ${url}`)
        }
        return {
          ok: true,
          status: 200,
          json: async () => ({ count: 0, next: null, previous: null, results: [] }),
        }
      },
    })
    const syncEngine = createSyncEngine({
      db,
      authStorage,
      apiClient,
      isOnlineFn: () => true,
    })

    await syncEngine.syncNow(userBId)
    assert.equal(userBPushes.length, 0)
  } finally {
    db.close()
    fs.rmSync(tempDir, { recursive: true, force: true })
  }
})
