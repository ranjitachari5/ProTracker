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
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'protracker-step2-'))
  const dbPath = path.join(tempDir, 'protracker.sqlite')
  const db = openDatabase(dbPath)
  const app = { getPath: () => tempDir }
  return { tempDir, db, app }
}

test('lessonsRepo: add/list/toggle/delete, duration-weighted progress, history, sync_queue, duplicate session guard, isolation, rollback', () => {
  const { tempDir, db, app } = setupTempEnv()

  try {
    const auth = createAuthStorage({
      app,
      safeStorage: createMockSafeStorage(),
      database: db,
    })
    const coursesRepo = createCoursesRepository(db)
    const lessonsRepo = createLessonsRepository(db)

    auth.saveSession({
      user: { id: 1, username: 'alice', email: 'alice@example.com' },
      access: 'acc-a',
      refresh: 'ref-a',
      apiBaseUrl: 'http://127.0.0.1:8000/api',
    })
    const userA = auth.getActiveUserLocalId()

    const course = coursesRepo.createCourse(userA, {
      title: 'YouTube Python Course',
      platform: 'Youtube',
      course_url: 'https://www.youtube.com/playlist?list=PL123',
      progress: 0,
    })

    // 1. Add lessons (120s and 300s -> duration-weighted 120/420 = 29%)
    const added1 = lessonsRepo.addLesson(userA, course.id, {
      title: 'Intro',
      video_id: 'v1',
      duration_seconds: 120,
      order: 1,
    })
    const added2 = lessonsRepo.addLesson(userA, course.id, {
      title: 'Deep Dive',
      video_id: 'v2',
      duration_seconds: 300,
      order: 2,
    })
    assert.equal(added2.course.lesson_count, 2)
    assert.equal(added2.course.total_duration_seconds, 420)

    const list = lessonsRepo.getLessons(userA, course.id)
    assert.equal(list.length, 2)
    assert.equal(list[0].title, 'Intro')

    // 2. Toggle False -> True
    const toggledOn = lessonsRepo.toggleLesson(userA, course.id, added1.lesson.id, true)
    assert.equal(toggledOn.lesson.is_completed, true)
    assert.equal(toggledOn.course.progress, 29)
    assert.equal(toggledOn.course.status, 'in_progress')
    assert.equal(toggledOn.course.watched_duration_seconds, 120)
    assert.equal(toggledOn.logged_minutes, 2)

    // Verify local learning_session created, and NO duplicate learning_session queued
    const sessionCount = db
      .prepare('SELECT COUNT(*) AS c FROM learning_sessions WHERE owner_user_id = ?')
      .get(userA).c
    assert.equal(sessionCount, 1)

    const queuedSessionCreates = db
      .prepare("SELECT COUNT(*) AS c FROM sync_queue WHERE owner_user_id = ? AND entity_type = 'learning_session'")
      .get(userA).c
    assert.equal(queuedSessionCreates, 0)

    // 3. Toggle True -> False -> True (must not create duplicate local learning_session)
    const toggledOff = lessonsRepo.toggleLesson(userA, course.id, added1.lesson.id, false)
    assert.equal(toggledOff.lesson.is_completed, false)
    assert.equal(toggledOff.course.progress, 0)
    assert.equal(toggledOff.course.status, 'not_started')
    assert.equal(toggledOff.logged_minutes, 0)

    const reToggledOn = lessonsRepo.toggleLesson(userA, course.id, added1.lesson.id, true)
    assert.equal(reToggledOn.logged_minutes, 0)
    const sessionCountAfter = db
      .prepare('SELECT COUNT(*) AS c FROM learning_sessions WHERE owner_user_id = ?')
      .get(userA).c
    assert.equal(sessionCountAfter, 1)

    // Complete second lesson -> 100% completed
    const completedAll = lessonsRepo.toggleLesson(userA, course.id, added2.lesson.id, true)
    assert.equal(completedAll.course.progress, 100)
    assert.equal(completedAll.course.status, 'completed')
    assert.ok(completedAll.course.completed_at)

    // Progress history recorded (1 create + 4 progress changes = 5)
    const historyCount = db
      .prepare('SELECT COUNT(*) AS c FROM progress_history WHERE course_local_id = ?')
      .get(course.id).c
    assert.equal(historyCount, 5)

    // 4. Soft delete lesson -> recalculates progress
    const afterDelete = lessonsRepo.deleteLesson(userA, course.id, added2.lesson.id)
    assert.equal(afterDelete.course.lesson_count, 1)
    assert.equal(afterDelete.course.progress, 100)

    const softDeleted = db
      .prepare('SELECT is_deleted FROM lessons WHERE local_id = ?')
      .get(added2.lesson.id)
    assert.equal(softDeleted.is_deleted, 1)

    // Sync queue has lesson create/update/delete entries
    const lessonQueueCount = db
      .prepare("SELECT COUNT(*) AS c FROM sync_queue WHERE owner_user_id = ? AND entity_type = 'lesson'")
      .get(userA).c
    assert.equal(lessonQueueCount, 7) // 2 creates + 4 toggles + 1 delete

    // 5. User isolation
    auth.saveSession({
      user: { id: 2, username: 'bob', email: 'bob@example.com' },
      access: 'acc-b',
      refresh: 'ref-b',
      apiBaseUrl: 'http://127.0.0.1:8000/api',
    })
    const userB = auth.getActiveUserLocalId()
    assert.throws(() => lessonsRepo.getLessons(userB, course.id), /not found/i)
    assert.throws(
      () => lessonsRepo.addLesson(userB, course.id, { title: 'Hack' }),
      /not found/i
    )
    assert.throws(
      () => lessonsRepo.toggleLesson(userB, course.id, added1.lesson.id, false),
      /not found/i
    )
    assert.throws(
      () => lessonsRepo.deleteLesson(userB, course.id, added1.lesson.id),
      /not found/i
    )

    // 6. Transaction rollback on failure (simulate DB trigger failure on sync_queue insert)
    db.exec(`
      CREATE TRIGGER fail_sync_insert BEFORE INSERT ON sync_queue
      WHEN NEW.entity_type = 'lesson' AND NEW.operation = 'create'
      BEGIN
        SELECT RAISE(ABORT, 'Simulated sync queue failure');
      END;
    `)
    assert.throws(
      () => lessonsRepo.addLesson(userA, course.id, { title: 'Should Rollback' }),
      /Simulated sync queue failure/
    )
    const countAfterRollback = lessonsRepo.getLessons(userA, course.id).length
    assert.equal(countAfterRollback, 1)
  } finally {
    db.close()
    fs.rmSync(tempDir, { recursive: true, force: true })
  }
})

test('apiClient.importYouTubeLessons: offline guard, online main-process request with 401 refresh, local cache', async () => {
  const { tempDir, db, app } = setupTempEnv()

  try {
    let fetchCalls = 0
    const mockFetch = async (url, options = {}) => {
      fetchCalls += 1
      if (url.endsWith('/integrations/youtube/import/')) {
        if (options.headers.Authorization === 'Bearer acc-1') {
          return { ok: false, status: 401 }
        }
        if (options.headers.Authorization === 'Bearer acc-2') {
          return {
            ok: true,
            status: 200,
            json: async () => ({
              imported_count: 2,
              lessons: [
                {
                  id: 101,
                  title: 'YT Video 1',
                  video_id: 'yt1',
                  duration_seconds: 180,
                  order: 1,
                  is_completed: false,
                },
                {
                  id: 102,
                  title: 'YT Video 2',
                  video_id: 'yt2',
                  duration_seconds: 180,
                  order: 2,
                  is_completed: false,
                },
              ],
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

    auth.saveSession({
      user: { id: 1, username: 'alice', email: 'alice@example.com' },
      access: 'acc-1',
      refresh: 'ref-1',
      apiBaseUrl: 'http://127.0.0.1:8000/api',
    })
    const userA = auth.getActiveUserLocalId()
    const course = coursesRepo.createCourse(userA, {
      title: 'YouTube Playlist',
      platform: 'Youtube',
      course_url: 'https://www.youtube.com/playlist?list=PLtest',
    })
    // Simulate synced server_id on course
    db.prepare('UPDATE courses SET server_id = 9 WHERE local_id = ?').run(course.id)

    // Offline guard must block before calling fetch
    await assert.rejects(
      () =>
        apiClient.importYouTubeLessons({
          ownerUserId: userA,
          courseId: course.id,
          url: course.course_url,
          isOnline: false,
          coursesRepo,
          lessonsRepo,
        }),
      /requires an internet connection/i
    )
    assert.equal(fetchCalls, 0)

    // Online import refreshes 401 -> 200 and caches lessons locally
    const imported = await apiClient.importYouTubeLessons({
      ownerUserId: userA,
      courseId: course.id,
      url: course.course_url,
      isOnline: true,
      coursesRepo,
      lessonsRepo,
    })
    assert.equal(imported.imported_count, 2)
    assert.equal(imported.lessons.length, 2)
    assert.equal(imported.lessons[0].server_id, 101)
    assert.equal(imported.course.total_duration_seconds, 360)
  } finally {
    db.close()
    fs.rmSync(tempDir, { recursive: true, force: true })
  }
})
