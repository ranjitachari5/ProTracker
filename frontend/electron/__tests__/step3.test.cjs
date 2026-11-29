const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')

const { openDatabase } = require('../database.cjs')
const { createAuthStorage } = require('../authStorage.cjs')
const { createCoursesRepository } = require('../repositories/coursesRepo.cjs')
const { createLessonsRepository } = require('../repositories/lessonsRepo.cjs')
const { createGoalsRepository } = require('../repositories/goalsRepo.cjs')
const { createLearningSessionsRepository } = require('../repositories/learningSessionsRepo.cjs')
const { createProgressRepository } = require('../repositories/progressRepo.cjs')
const { createDashboardRepository } = require('../repositories/dashboardRepo.cjs')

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
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'protracker-step3-'))
  const dbPath = path.join(tempDir, 'protracker.sqlite')
  const db = openDatabase(dbPath)
  const app = { getPath: () => tempDir }
  return { tempDir, db, app }
}

function localToday() {
  const now = new Date()
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

test('goalsRepo & learningSessionsRepo: CRUD, dynamic goal calculations, filtering, pagination, duplicate prevention, rollback', () => {
  const { tempDir, db, app } = setupTempEnv()

  try {
    const auth = createAuthStorage({
      app,
      safeStorage: createMockSafeStorage(),
      database: db,
    })
    const coursesRepo = createCoursesRepository(db)
    const lessonsRepo = createLessonsRepository(db)
    const goalsRepo = createGoalsRepository(db)
    const sessionsRepo = createLearningSessionsRepository(db)

    auth.saveSession({
      user: { id: 1, username: 'alice', email: 'alice@example.com' },
      access: 'acc-a',
      refresh: 'ref-a',
      apiBaseUrl: 'http://127.0.0.1:8000/api',
    })
    const userA = auth.getActiveUserLocalId()
    const today = localToday()

    // Create a completed course + an in-progress course with a lesson
    const completedCourse = coursesRepo.createCourse(userA, {
      title: 'Completed Course',
      platform: 'Udemy',
      course_url: 'https://udemy.com/course/1',
      progress: 100,
    })
    const ytCourse = coursesRepo.createCourse(userA, {
      title: 'YouTube Course',
      platform: 'Youtube',
      course_url: 'https://youtube.com/playlist?list=PL1',
      progress: 0,
    })
    const lessonRes = lessonsRepo.addLesson(userA, ytCourse.id, {
      title: 'Lesson 1',
      duration_seconds: 600, // 10 min
      order: 1,
    })

    // 1. Goals CRUD + validation
    assert.throws(
      () =>
        goalsRepo.createGoal(userA, {
          title: 'Invalid dates',
          goal_type: 'course_target',
          target_value: 1,
          start_date: '2026-12-10',
          end_date: '2026-12-01',
        }),
      /Validation failed/
    )

    const courseGoal = goalsRepo.createGoal(userA, {
      title: 'Finish 2 Courses',
      goal_type: 'course_target',
      target_value: 2,
      start_date: '2020-01-01',
      end_date: '2099-12-31',
    })
    assert.equal(courseGoal.current_value, 1)
    assert.equal(courseGoal.is_completed, false)

    // Patch target_value to 1 -> is_completed becomes true
    const patchedGoal = goalsRepo.patchGoal(userA, courseGoal.id, { target_value: 1 })
    assert.equal(patchedGoal.is_completed, true)

    const dailyGoal = goalsRepo.createGoal(userA, {
      title: 'Daily Study 30m',
      goal_type: 'daily_learning',
      target_value: 30,
      start_date: today,
      end_date: today,
    })
    assert.equal(dailyGoal.current_value, 0)

    // 2. Learning Sessions CRUD + positive duration validation
    assert.throws(
      () =>
        sessionsRepo.createLearningSession(userA, {
          course: ytCourse.id,
          duration_minutes: 0,
          learning_date: today,
        }),
      /Validation failed/
    )

    // Complete lesson -> auto-logs 10 min session
    lessonsRepo.toggleLesson(userA, ytCourse.id, lessonRes.lesson.id, true)
    // Toggling off and on again must not duplicate session
    lessonsRepo.toggleLesson(userA, ytCourse.id, lessonRes.lesson.id, false)
    lessonsRepo.toggleLesson(userA, ytCourse.id, lessonRes.lesson.id, true)

    // Add 5 manual sessions (total 6 -> tests pagination PAGE_SIZE = 5)
    const manualSessions = []
    for (let i = 1; i <= 5; i += 1) {
      const s = sessionsRepo.createLearningSession(userA, {
        course: i % 2 === 0 ? completedCourse.id : null,
        duration_minutes: 5,
        learning_date: today,
        notes: `Manual session ${i}`,
      })
      manualSessions.push(s)
    }

    const page1 = sessionsRepo.getLearningSessions(userA, { page: 1 })
    assert.equal(page1.count, 6)
    assert.equal(page1.results.length, 5)
    assert.ok(page1.next)

    const page2 = sessionsRepo.getLearningSessions(userA, { page: 2 })
    assert.equal(page2.results.length, 1)
    assert.equal(page2.next, null)

    // Filter by course
    const ytSessions = sessionsRepo.getLearningSessions(userA, { course: ytCourse.id })
    assert.equal(ytSessions.count, 1)
    assert.equal(ytSessions.results[0].duration_minutes, 10)

    // Daily goal reflects 10 + 5*5 = 35 minutes today!
    const refreshedDailyGoal = goalsRepo.getGoal(userA, dailyGoal.id)
    assert.equal(refreshedDailyGoal.current_value, 35)

    // Update & soft-delete session
    const updatedSession = sessionsRepo.patchLearningSession(userA, manualSessions[0].id, {
      duration_minutes: 15,
    })
    assert.equal(updatedSession.duration_minutes, 15)
    sessionsRepo.deleteLearningSession(userA, manualSessions[0].id)
    assert.throws(
      () => sessionsRepo.getLearningSession(userA, manualSessions[0].id),
      /not found/i
    )

    // Soft-delete goal
    goalsRepo.deleteGoal(userA, dailyGoal.id)
    assert.throws(() => goalsRepo.getGoal(userA, dailyGoal.id), /not found/i)

    // Rollback on failure
    db.exec(`
      CREATE TRIGGER fail_goal_sync BEFORE INSERT ON sync_queue
      WHEN NEW.entity_type = 'goal' AND NEW.operation = 'create'
      BEGIN
        SELECT RAISE(ABORT, 'Simulated goal sync failure');
      END;
    `)
    assert.throws(
      () =>
        goalsRepo.createGoal(userA, {
          title: 'Should Rollback',
          goal_type: 'course_target',
          target_value: 1,
          start_date: today,
          end_date: today,
        }),
      /Simulated goal sync failure/
    )
    assert.equal(goalsRepo.getGoals(userA, {}).count, 1)
  } finally {
    db.close()
    fs.rmSync(tempDir, { recursive: true, force: true })
  }
})

test('progressRepo & dashboardRepo: ordering, course filtering, stats, analytics, and user isolation', () => {
  const { tempDir, db, app } = setupTempEnv()

  try {
    const auth = createAuthStorage({
      app,
      safeStorage: createMockSafeStorage(),
      database: db,
    })
    const coursesRepo = createCoursesRepository(db)
    const goalsRepo = createGoalsRepository(db)
    const sessionsRepo = createLearningSessionsRepository(db)
    const progressRepo = createProgressRepository(db)
    const dashboardRepo = createDashboardRepository(db)

    auth.saveSession({
      user: { id: 1, username: 'alice', email: 'alice@example.com' },
      access: 'acc-a',
      refresh: 'ref-a',
      apiBaseUrl: 'http://127.0.0.1:8000/api',
    })
    const userA = auth.getActiveUserLocalId()

    const c1 = coursesRepo.createCourse(userA, {
      title: 'Course One',
      platform: 'Youtube',
      course_url: 'https://youtube.com/1',
      progress: 0,
    })
    const c2 = coursesRepo.createCourse(userA, {
      title: 'Course Two',
      platform: 'Udemy',
      course_url: 'https://udemy.com/2',
      progress: 50,
    })
    const c3 = coursesRepo.createCourse(userA, {
      title: 'Course Three',
      platform: 'Coursera',
      course_url: 'https://coursera.org/3',
      progress: 100,
    })
    coursesRepo.patchCourse(userA, c1.id, { progress: 60 })

    // Progress history: 4 entries (c1: 0, c2: 50, c3: 100, c1: 60)
    const allProgress = progressRepo.getProgressHistory(userA, {})
    assert.equal(allProgress.count, 4)
    assert.equal(allProgress.results[0].progress, 60)

    const c1Progress = progressRepo.getProgressHistory(userA, { course: c1.id })
    assert.equal(c1Progress.count, 2)
    const detail = progressRepo.getProgressDetail(userA, c1Progress.results[0].id)
    assert.equal(detail.course_title, 'Course One')

    // Ensure progressRepo never creates sync_queue entries
    const progressQueue = db
      .prepare("SELECT COUNT(*) AS c FROM sync_queue WHERE entity_type = 'progress'")
      .get().c
    assert.equal(progressQueue, 0)

    // Dashboard stats: c1=60 (in_progress), c2=50 (in_progress), c3=100 (completed) -> avg 70%
    const stats = dashboardRepo.getDashboardStats(userA)
    assert.equal(stats.total_courses, 3)
    assert.equal(stats.completed_courses, 1)
    assert.equal(stats.in_progress_courses, 2)
    assert.equal(stats.not_started_courses, 0)
    assert.equal(stats.overall_progress, 70)

    const analytics = dashboardRepo.getDashboardAnalytics(userA)
    assert.deepEqual(analytics.distribution, {
      completed: 1,
      in_progress: 2,
      not_started: 0,
    })
    assert.equal(analytics.course_progress.length, 3)
    assert.equal(analytics.history.length, 1)
    assert.equal(analytics.history[0].updates, 4)
    assert.equal(analytics.overall_progress, 70)

    // User isolation across all Step 3 repositories
    const gA = goalsRepo.createGoal(userA, {
      title: 'Alice Goal',
      goal_type: 'course_target',
      target_value: 1,
      start_date: '2026-01-01',
      end_date: '2026-12-31',
    })
    const sA = sessionsRepo.createLearningSession(userA, {
      course: c1.id,
      duration_minutes: 25,
      learning_date: '2026-11-29',
    })

    auth.saveSession({
      user: { id: 2, username: 'bob', email: 'bob@example.com' },
      access: 'acc-b',
      refresh: 'ref-b',
      apiBaseUrl: 'http://127.0.0.1:8000/api',
    })
    const userB = auth.getActiveUserLocalId()

    assert.equal(goalsRepo.getGoals(userB, {}).count, 0)
    assert.throws(() => goalsRepo.getGoal(userB, gA.id), /not found/i)
    assert.equal(sessionsRepo.getLearningSessions(userB, {}).count, 0)
    assert.throws(() => sessionsRepo.getLearningSession(userB, sA.id), /not found/i)
    assert.equal(progressRepo.getProgressHistory(userB, {}).count, 0)
    assert.throws(() => progressRepo.getProgressDetail(userB, detail.id), /not found/i)

    const bobStats = dashboardRepo.getDashboardStats(userB)
    assert.equal(bobStats.total_courses, 0)
    assert.equal(bobStats.overall_progress, 0)
  } finally {
    db.close()
    fs.rmSync(tempDir, { recursive: true, force: true })
  }
})
