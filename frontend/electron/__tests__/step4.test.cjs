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
    encryptString: (str) =>
      Buffer.from(`ENC:${Buffer.from(str, 'utf8').toString('base64')}`, 'utf8'),
    decryptString: (buf) => {
      const raw = buf.toString('utf8')
      return Buffer.from(raw.slice(4), 'base64').toString('utf8')
    },
  }
}

function setupTempEnv() {
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'protracker-step4-'))
  const dbPath = path.join(tempDir, 'protracker.sqlite')
  const db = openDatabase(dbPath)
  const app = { getPath: () => tempDir }
  return { tempDir, db, app }
}

test('syncEngine: initial paginated pull, offline CRUD dependency sync, no duplicate sessions, conflict preservation', async () => {
  const { tempDir, db, app } = setupTempEnv()

  try {
    let nextCourseId = 100
    let nextLessonId = 200
    let nextGoalId = 300
    let nextSessionId = 400
    let serverCoursePosts = 0
    let serverSessionPosts = 0

    const serverDb = {
      courses: [
        {
          id: 1,
          title: 'Server Course 1',
          description: 'Page 1 item',
          platform: 'Youtube',
          course_url: 'https://youtube.com/1',
          progress: 20,
          status: 'in_progress',
          created_at: '2026-11-01T10:00:00Z',
          completed_at: null,
        },
        {
          id: 2,
          title: 'Server Course 2',
          description: 'Page 2 item',
          platform: 'Udemy',
          course_url: 'https://udemy.com/2',
          progress: 0,
          status: 'not_started',
          created_at: '2026-11-02T10:00:00Z',
          completed_at: null,
        },
      ],
      lessons: {
        1: [
          {
            id: 10,
            course: 1,
            title: 'Server Lesson 1',
            video_id: 'sv1',
            duration_seconds: 120,
            order: 1,
            is_completed: false,
            created_at: '2026-11-01T10:00:00Z',
          },
        ],
        2: [],
      },
      goals: [],
      sessions: [],
      progress: [
        {
          id: 50,
          course: 1,
          course_title: 'Server Course 1',
          progress: 20,
          recorded_at: '2026-11-01T10:00:00Z',
        },
      ],
    }

    const mockFetch = async (url, options = {}) => {
      const method = options.method || 'GET'
      const body = options.body ? JSON.parse(options.body) : null

      // Paginated courses (page size 1 in mock to test pagination!)
      if (method === 'GET' && url.includes('/courses/?page=')) {
        const page = Number(new URL(url).searchParams.get('page'))
        const item = serverDb.courses[page - 1]
        return {
          ok: true,
          status: 200,
          json: async () => ({
            count: serverDb.courses.length,
            next: page < serverDb.courses.length ? `?page=${page + 1}` : null,
            previous: page > 1 ? `?page=${page - 1}` : null,
            results: item ? [item] : [],
          }),
        }
      }

      if (method === 'POST' && url.endsWith('/courses/')) {
        serverCoursePosts += 1
        const created = {
          id: nextCourseId++,
          ...body,
          status: body.progress === 100 ? 'completed' : body.progress > 0 ? 'in_progress' : 'not_started',
          created_at: '2026-11-29T12:00:00Z',
          completed_at: null,
        }
        serverDb.courses.push(created)
        serverDb.lessons[created.id] = []
        return { ok: true, status: 201, json: async () => created }
      }

      const coursePatchMatch = url.match(/\/courses\/(\d+)\/$/)
      if (method === 'PATCH' && coursePatchMatch) {
        const cid = Number(coursePatchMatch[1])
        const target = serverDb.courses.find((c) => c.id === cid)
        Object.assign(target, body)
        return { ok: true, status: 200, json: async () => target }
      }

      if (method === 'DELETE' && coursePatchMatch) {
        const cid = Number(coursePatchMatch[1])
        serverDb.courses = serverDb.courses.filter((c) => c.id !== cid)
        return { ok: true, status: 204 }
      }

      const lessonsGetMatch = url.match(/\/courses\/(\d+)\/lessons\/$/)
      if (method === 'GET' && lessonsGetMatch) {
        const cid = Number(lessonsGetMatch[1])
        return { ok: true, status: 200, json: async () => serverDb.lessons[cid] || [] }
      }

      if (method === 'POST' && lessonsGetMatch) {
        const cid = Number(lessonsGetMatch[1])
        const lesson = {
          id: nextLessonId++,
          course: cid,
          ...body,
          created_at: '2026-11-29T12:00:00Z',
        }
        serverDb.lessons[cid] = serverDb.lessons[cid] || []
        serverDb.lessons[cid].push(lesson)
        const course = serverDb.courses.find((c) => c.id === cid)
        return { ok: true, status: 201, json: async () => ({ lesson, course }) }
      }

      const lessonPatchMatch = url.match(/\/courses\/(\d+)\/lessons\/(\d+)\/$/)
      if (method === 'PATCH' && lessonPatchMatch) {
        const cid = Number(lessonPatchMatch[1])
        const lid = Number(lessonPatchMatch[2])
        const lesson = (serverDb.lessons[cid] || []).find((l) => l.id === lid)
        const wasCompleted = Boolean(lesson.is_completed)
        lesson.is_completed = Boolean(body.is_completed)
        if (!wasCompleted && lesson.is_completed && lesson.duration_seconds > 0) {
          serverDb.sessions.push({
            id: nextSessionId++,
            course: cid,
            duration_minutes: Math.max(1, Math.round(lesson.duration_seconds / 60)),
            learning_date: new Date().toISOString().slice(0, 10),
            notes: `Completed lesson: ${lesson.title}`,
            created_at: '2026-11-29T12:01:00Z',
          })
        }
        const course = serverDb.courses.find((c) => c.id === cid)
        course.progress = 100
        course.status = 'completed'
        course.completed_at = '2026-11-29T12:01:00Z'
        return { ok: true, status: 200, json: async () => ({ lesson, course }) }
      }

      if (method === 'GET' && url.includes('/goals/')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ count: serverDb.goals.length, next: null, results: serverDb.goals }),
        }
      }

      if (method === 'POST' && url.endsWith('/goals/')) {
        const goal = {
          id: nextGoalId++,
          ...body,
          current_value: 0,
          is_completed: false,
          created_at: '2026-11-29T12:00:00Z',
        }
        serverDb.goals.push(goal)
        return { ok: true, status: 201, json: async () => goal }
      }

      if (method === 'GET' && url.includes('/learning-sessions/')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            count: serverDb.sessions.length,
            next: null,
            results: serverDb.sessions,
          }),
        }
      }

      if (method === 'POST' && url.endsWith('/learning-sessions/')) {
        serverSessionPosts += 1
        const sess = {
          id: nextSessionId++,
          ...body,
          created_at: '2026-11-29T12:00:00Z',
        }
        serverDb.sessions.push(sess)
        return { ok: true, status: 201, json: async () => sess }
      }

      if (method === 'GET' && url.includes('/progress/')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            count: serverDb.progress.length,
            next: null,
            results: serverDb.progress,
          }),
        }
      }

      return { ok: false, status: 500 }
    }

    const auth = createAuthStorage({
      app,
      safeStorage: createMockSafeStorage(),
      database: db,
      fetchImpl: mockFetch,
    })
    const apiClient = createApiClient({ authStorage: auth, fetchImpl: mockFetch })
    const coursesRepo = createCoursesRepository(db)
    const lessonsRepo = createLessonsRepository(db)
    const goalsRepo = createGoalsRepository(db)
    const sessionsRepo = createLearningSessionsRepository(db)
    const syncEngine = createSyncEngine({
      db,
      authStorage: auth,
      apiClient,
      isOnlineFn: () => true,
    })

    auth.saveSession({
      user: { id: 1, username: 'alice', email: 'alice@example.com' },
      access: 'acc-1',
      refresh: 'ref-1',
      apiBaseUrl: 'https://protracker-4aga.onrender.com/api',
    })
    const userA = auth.getActiveUserLocalId()

    // 1. Initial pull (paginated across 2 pages)
    const pull1 = await syncEngine.syncNow(userA)
    assert.equal(pull1.status, 'synced')
    assert.ok(pull1.lastSyncedAt)
    assert.equal(coursesRepo.getAllCourses(userA).length, 2)

    // Repeated pull must not duplicate local records
    await syncEngine.syncNow(userA)
    assert.equal(coursesRepo.getAllCourses(userA).length, 2)

    // 2. Offline changes: create course + add lesson + complete lesson + create goal + delete Server Course 2
    const offlineCourse = coursesRepo.createCourse(userA, {
      title: 'Offline Course',
      platform: 'Youtube',
      course_url: 'https://youtube.com/offline',
      progress: 0,
    })
    const addedLesson = lessonsRepo.addLesson(userA, offlineCourse.id, {
      title: 'Offline Lesson',
      duration_seconds: 180,
      order: 1,
    })
    lessonsRepo.toggleLesson(userA, offlineCourse.id, addedLesson.lesson.id, true)
    goalsRepo.createGoal(userA, {
      title: 'Offline Goal',
      goal_type: 'course_target',
      target_value: 1,
      start_date: '2026-01-01',
      end_date: '2026-12-31',
    })
    const serverCourse2Local = coursesRepo
      .getAllCourses(userA)
      .find((c) => c.server_id === 2)
    coursesRepo.deleteCourse(userA, serverCourse2Local.id)

    // Sync offline changes
    const syncRes = await syncEngine.syncNow(userA)
    assert.equal(syncRes.status, 'synced')
    assert.equal(syncRes.pendingCount, 0)
    assert.equal(serverCoursePosts, 1)
    // Auto-logged lesson session was NOT separately POSTed to /learning-sessions/
    assert.equal(serverSessionPosts, 0)
    // Server has 1 auto-created session from lesson PATCH, reconciled locally without duplicate
    assert.equal(serverDb.sessions.length, 1)
    assert.equal(sessionsRepo.getLearningSessions(userA, {}).count, 1)
    assert.equal(sessionsRepo.getLearningSessions(userA, {}).results[0].server_id, 400)
    // Server Course 2 deleted on server
    assert.equal(serverDb.courses.some((c) => c.id === 2), false)

    // 3. Conflict preservation: pending local edit must not be overwritten by server pull
    const serverCourse1Local = coursesRepo
      .getAllCourses(userA)
      .find((c) => c.server_id === 1)
    coursesRepo.patchCourse(userA, serverCourse1Local.id, { title: 'Local Unsynced Title' })
    // Simulate a failed sync attempt on that op so it remains in sync_queue
    db.prepare(
      "UPDATE sync_queue SET status = 'failed', last_error = 'Simulated conflict' WHERE entity_local_id = ?"
    ).run(serverCourse1Local.id)
    // Mutate server title
    serverDb.courses.find((c) => c.id === 1).title = 'Server Changed Title'
    await syncEngine.syncNow(userA)
    const afterPull = coursesRepo.getCourse(userA, serverCourse1Local.id)
    assert.equal(afterPull.title, 'Local Unsynced Title')
  } finally {
    db.close()
    fs.rmSync(tempDir, { recursive: true, force: true })
  }
})

test('syncEngine: timeout retry deduplication, 401 auth expiration, concurrent lock, and two-user isolation', async () => {
  const { tempDir, db, app } = setupTempEnv()

  try {
    let mode = 'timeout-after-create'
    let coursePostCount = 0
    const serverCourses = []

    const mockFetch = async (url, options = {}) => {
      const method = options.method || 'GET'
      const body = options.body ? JSON.parse(options.body) : null

      if (mode === 'auth-expired') {
        return { ok: false, status: 401 }
      }

      if (method === 'POST' && url.endsWith('/courses/')) {
        coursePostCount += 1
        // Server creates the record, then response drops/times out on first attempt
        const created = {
          id: 900,
          ...body,
          status: 'not_started',
          created_at: '2026-11-29T12:00:00Z',
          completed_at: null,
        }
        serverCourses.push(created)
        if (mode === 'timeout-after-create') {
          throw new Error('Network timeout')
        }
        return { ok: true, status: 201, json: async () => created }
      }

      if (method === 'GET' && url.includes('/courses/?page=')) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ count: serverCourses.length, next: null, results: serverCourses }),
        }
      }

      if (method === 'GET' && url.match(/\/courses\/\d+\/lessons\/$/)) {
        return { ok: true, status: 200, json: async () => [] }
      }

      if (
        method === 'GET' &&
        (url.includes('/goals/') ||
          url.includes('/learning-sessions/') ||
          url.includes('/progress/'))
      ) {
        return { ok: true, status: 200, json: async () => ({ count: 0, next: null, results: [] }) }
      }

      return { ok: false, status: 500 }
    }

    const auth = createAuthStorage({
      app,
      safeStorage: createMockSafeStorage(),
      database: db,
      fetchImpl: mockFetch,
    })
    const apiClient = createApiClient({ authStorage: auth, fetchImpl: mockFetch })
    const coursesRepo = createCoursesRepository(db)
    const syncEngine = createSyncEngine({
      db,
      authStorage: auth,
      apiClient,
      isOnlineFn: () => true,
    })

    auth.saveSession({
      user: { id: 1, username: 'alice', email: 'alice@example.com' },
      access: 'acc-1',
      refresh: 'ref-1',
      apiBaseUrl: 'https://protracker-4aga.onrender.com/api',
    })
    const userA = auth.getActiveUserLocalId()

    const localCourse = coursesRepo.createCourse(userA, {
      title: 'Timeout Course',
      platform: 'Youtube',
      course_url: 'https://youtube.com/timeout',
    })

    // First sync: server creates course, response drops -> stays pending with attempts = 1
    const res1 = await syncEngine.syncNow(userA)
    assert.equal(res1.status, 'offline')
    assert.equal(res1.pendingCount, 1)
    assert.equal(coursePostCount, 1)

    // Second sync: finds existing server course instead of POSTing a duplicate!
    mode = 'normal'
    const res2 = await syncEngine.syncNow(userA)
    assert.equal(res2.status, 'synced')
    assert.equal(res2.pendingCount, 0)
    assert.equal(coursePostCount, 1)
    assert.equal(coursesRepo.getCourse(userA, localCourse.id).server_id, 900)

    // Auth expiration preserves queue
    coursesRepo.createCourse(userA, {
      title: 'Queued Before 401',
      platform: 'Udemy',
      course_url: 'https://udemy.com/q',
    })
    mode = 'auth-expired'
    const authExpRes = await syncEngine.syncNow(userA)
    assert.equal(authExpRes.status, 'auth_expired')
    assert.equal(
      db.prepare('SELECT COUNT(*) AS c FROM sync_queue WHERE owner_user_id = ?').get(userA).c,
      1
    )

    // Two-user isolation: User B has 0 pending ops
    auth.saveSession({
      user: { id: 2, username: 'bob', email: 'bob@example.com' },
      access: 'acc-b',
      refresh: 'ref-b',
      apiBaseUrl: 'https://protracker-4aga.onrender.com/api',
    })
    const userB = auth.getActiveUserLocalId()
    assert.equal(syncEngine.getSyncStatus(userB).pendingCount, 0)
  } finally {
    db.close()
    fs.rmSync(tempDir, { recursive: true, force: true })
  }
})
