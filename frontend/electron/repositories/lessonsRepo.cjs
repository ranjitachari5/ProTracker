const crypto = require('node:crypto')
const { createCoursesRepository } = require('./coursesRepo.cjs')

function computeStatus(progress) {
  if (progress === 0) return 'not_started'
  if (progress > 0 && progress < 100) return 'in_progress'
  return 'completed'
}

function formatLessonRow(row) {
  return {
    id: row.local_id,
    server_id: row.server_id,
    course: row.course_local_id,
    title: row.title,
    video_id: row.video_id || '',
    duration_seconds: row.duration_seconds || 0,
    order: row.order_index,
    is_completed: Boolean(row.is_completed),
    created_at: row.remote_created_at || row.created_at,
  }
}

function validateLessonInput(data, { partial = false } = {}) {
  const errors = {}

  if (!partial || Object.prototype.hasOwnProperty.call(data, 'title')) {
    const title = typeof data.title === 'string' ? data.title.trim() : ''
    if (!title) {
      errors.title = ['This field may not be blank.']
    } else if (title.length > 200) {
      errors.title = ['Ensure this field has no more than 200 characters.']
    }
  }

  if (Object.prototype.hasOwnProperty.call(data, 'duration_seconds')) {
    const duration = Number(data.duration_seconds)
    if (!Number.isInteger(duration) || duration < 0) {
      errors.duration_seconds = ['Ensure this value is greater than or equal to 0.']
    }
  }

  if (Object.prototype.hasOwnProperty.call(data, 'order')) {
    const order = Number(data.order)
    if (!Number.isInteger(order) || order < 0) {
      errors.order = ['Ensure this value is greater than or equal to 0.']
    }
  }

  if (Object.keys(errors).length > 0) {
    const err = new Error('Validation failed')
    err.validationErrors = errors
    throw err
  }
}

function createLessonsRepository(db) {
  const coursesRepo = createCoursesRepository(db)

  function requireOwnedCourse(ownerUserId, courseLocalId) {
    const row = db
      .prepare(
        'SELECT * FROM courses WHERE local_id = ? AND owner_user_id = ? AND is_deleted = 0'
      )
      .get(String(courseLocalId), ownerUserId)
    if (!row) {
      throw new Error('Course not found.')
    }
    return row
  }

  function recalculateCourseProgressTx(ownerUserId, courseRow) {
    const stats = db
      .prepare(
        `SELECT
           COUNT(*) AS total_count,
           COALESCE(SUM(CASE WHEN is_completed = 1 THEN 1 ELSE 0 END), 0) AS completed_count,
           COALESCE(SUM(duration_seconds), 0) AS total_duration,
           COALESCE(SUM(CASE WHEN is_completed = 1 THEN duration_seconds ELSE 0 END), 0) AS watched_duration
         FROM lessons
         WHERE course_local_id = ? AND owner_user_id = ? AND is_deleted = 0`
      )
      .get(courseRow.local_id, ownerUserId)

    if (!stats || stats.total_count === 0) {
      return
    }

    const newProgress =
      stats.total_duration > 0
        ? Math.round((stats.watched_duration / stats.total_duration) * 100)
        : Math.round((stats.completed_count / stats.total_count) * 100)

    if (newProgress === courseRow.progress) {
      return
    }

    const nextStatus = computeStatus(newProgress)
    const nowIso = new Date().toISOString()
    let completedAt = null
    if (nextStatus === 'completed') {
      completedAt =
        courseRow.status === 'completed' && courseRow.completed_at
          ? courseRow.completed_at
          : nowIso
    }

    db.prepare(
      `UPDATE courses
       SET progress = ?,
           status = ?,
           completed_at = ?,
           updated_at = ?
       WHERE local_id = ? AND owner_user_id = ?`
    ).run(
      newProgress,
      nextStatus,
      completedAt,
      nowIso,
      courseRow.local_id,
      ownerUserId
    )

    db.prepare(
      `INSERT INTO progress_history (
         local_id, server_id, owner_user_id, course_local_id, progress, recorded_at
       ) VALUES (?, NULL, ?, ?, ?, ?)`
    ).run(
      crypto.randomUUID(),
      ownerUserId,
      courseRow.local_id,
      newProgress,
      nowIso
    )
  }

  function getLessons(ownerUserId, courseLocalId) {
    requireOwnedCourse(ownerUserId, courseLocalId)
    const rows = db
      .prepare(
        `SELECT * FROM lessons
         WHERE course_local_id = ? AND owner_user_id = ? AND is_deleted = 0
         ORDER BY order_index ASC, rowid ASC`
      )
      .all(String(courseLocalId), ownerUserId)
    return rows.map(formatLessonRow)
  }

  function addLesson(ownerUserId, courseLocalId, lessonData) {
    validateLessonInput(lessonData, { partial: false })

    const localId = crypto.randomUUID()
    const title = lessonData.title.trim()
    const videoId = (lessonData.video_id || '').trim()
    const durationSeconds =
      lessonData.duration_seconds === undefined
        ? 0
        : Number(lessonData.duration_seconds)
    const orderIndex =
      lessonData.order === undefined ? 0 : Number(lessonData.order)
    const isCompleted = lessonData.is_completed ? 1 : 0
    const nowIso = new Date().toISOString()

    const tx = db.transaction(() => {
      const courseRow = requireOwnedCourse(ownerUserId, courseLocalId)

      db.prepare(
        `INSERT INTO lessons (
           local_id, server_id, owner_user_id, course_local_id, title,
           video_id, duration_seconds, order_index, is_completed, created_at, updated_at
         ) VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        localId,
        ownerUserId,
        courseRow.local_id,
        title,
        videoId,
        durationSeconds,
        orderIndex,
        isCompleted,
        nowIso,
        nowIso
      )

      recalculateCourseProgressTx(ownerUserId, courseRow)

      db.prepare(
        `INSERT INTO sync_queue (
           operation_id, owner_user_id, entity_type, entity_local_id, operation, payload_json, status
         ) VALUES (?, ?, 'lesson', ?, 'create', ?, 'pending')`
      ).run(
        crypto.randomUUID(),
        ownerUserId,
        localId,
        JSON.stringify({
          course_local_id: courseRow.local_id,
          title,
          video_id: videoId,
          duration_seconds: durationSeconds,
          order: orderIndex,
          is_completed: Boolean(isCompleted),
        })
      )
    })

    tx()

    const lessonRow = db
      .prepare('SELECT * FROM lessons WHERE local_id = ? AND owner_user_id = ?')
      .get(localId, ownerUserId)

    return {
      lesson: formatLessonRow(lessonRow),
      course: coursesRepo.getCourse(ownerUserId, courseLocalId),
    }
  }

  function toggleLesson(ownerUserId, courseLocalId, lessonLocalId, isCompleted) {
    let loggedMinutes = 0

    const tx = db.transaction(() => {
      const courseRow = requireOwnedCourse(ownerUserId, courseLocalId)
      const lessonRow = db
        .prepare(
          `SELECT * FROM lessons
           WHERE local_id = ? AND course_local_id = ? AND owner_user_id = ? AND is_deleted = 0`
        )
        .get(String(lessonLocalId), courseRow.local_id, ownerUserId)

      if (!lessonRow) {
        throw new Error('Lesson not found.')
      }

      const wasCompleted = Boolean(lessonRow.is_completed)
      const nextCompleted = Boolean(isCompleted)
      const nowIso = new Date().toISOString()

      db.prepare(
        `UPDATE lessons
         SET is_completed = ?,
             updated_at = ?
         WHERE local_id = ? AND owner_user_id = ?`
      ).run(nextCompleted ? 1 : 0, nowIso, lessonRow.local_id, ownerUserId)

      // Match Django False -> True side effect locally without duplicate learning sessions
      // and without queueing a duplicate learning_session create (syncing the lesson PATCH
      // triggers Django's own LearningSession creation in Step 4).
      if (!wasCompleted && nextCompleted && lessonRow.duration_seconds > 0) {
        const minutes = Math.max(1, Math.round(lessonRow.duration_seconds / 60))
        const today = nowIso.slice(0, 10)
        const note = `Completed lesson: ${lessonRow.title}`

        const existingSession = db
          .prepare(
            `SELECT local_id FROM learning_sessions
             WHERE owner_user_id = ? AND course_local_id = ? AND learning_date = ? AND notes = ? AND is_deleted = 0
             LIMIT 1`
          )
          .get(ownerUserId, courseRow.local_id, today, note)

        if (!existingSession) {
          db.prepare(
            `INSERT INTO learning_sessions (
               local_id, server_id, owner_user_id, course_local_id, duration_minutes,
               learning_date, notes, created_at, updated_at
             ) VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?)`
          ).run(
            crypto.randomUUID(),
            ownerUserId,
            courseRow.local_id,
            minutes,
            today,
            note,
            nowIso,
            nowIso
          )
          loggedMinutes = minutes
        }
      }

      recalculateCourseProgressTx(ownerUserId, courseRow)

      db.prepare(
        `INSERT INTO sync_queue (
           operation_id, owner_user_id, entity_type, entity_local_id, operation, payload_json, status
         ) VALUES (?, ?, 'lesson', ?, 'update', ?, 'pending')`
      ).run(
        crypto.randomUUID(),
        ownerUserId,
        lessonRow.local_id,
        JSON.stringify({
          course_local_id: courseRow.local_id,
          is_completed: nextCompleted,
        })
      )
    })

    tx()

    const updatedLessonRow = db
      .prepare('SELECT * FROM lessons WHERE local_id = ? AND owner_user_id = ?')
      .get(String(lessonLocalId), ownerUserId)

    return {
      lesson: formatLessonRow(updatedLessonRow),
      course: coursesRepo.getCourse(ownerUserId, courseLocalId),
      logged_minutes: loggedMinutes,
    }
  }

  function deleteLesson(ownerUserId, courseLocalId, lessonLocalId) {
    const tx = db.transaction(() => {
      const courseRow = requireOwnedCourse(ownerUserId, courseLocalId)
      const lessonRow = db
        .prepare(
          `SELECT * FROM lessons
           WHERE local_id = ? AND course_local_id = ? AND owner_user_id = ? AND is_deleted = 0`
        )
        .get(String(lessonLocalId), courseRow.local_id, ownerUserId)

      if (!lessonRow) {
        throw new Error('Lesson not found.')
      }

      const nowIso = new Date().toISOString()
      db.prepare(
        `UPDATE lessons
         SET is_deleted = 1,
             updated_at = ?
         WHERE local_id = ? AND owner_user_id = ?`
      ).run(nowIso, lessonRow.local_id, ownerUserId)

      recalculateCourseProgressTx(ownerUserId, courseRow)

      db.prepare(
        `INSERT INTO sync_queue (
           operation_id, owner_user_id, entity_type, entity_local_id, operation, payload_json, status
         ) VALUES (?, ?, 'lesson', ?, 'delete', ?, 'pending')`
      ).run(
        crypto.randomUUID(),
        ownerUserId,
        lessonRow.local_id,
        JSON.stringify({ course_local_id: courseRow.local_id })
      )
    })

    tx()

    return {
      course: coursesRepo.getCourse(ownerUserId, courseLocalId),
    }
  }

  function upsertImportedLessons(ownerUserId, courseLocalId, serverLessons = []) {
    const nowIso = new Date().toISOString()

    const tx = db.transaction(() => {
      const courseRow = requireOwnedCourse(ownerUserId, courseLocalId)

      for (const item of serverLessons) {
        const existingByServer = item.id
          ? db
              .prepare(
                'SELECT local_id FROM lessons WHERE server_id = ? AND owner_user_id = ?'
              )
              .get(item.id, ownerUserId)
          : null

        const existingByVideo =
          !existingByServer && item.video_id
            ? db
                .prepare(
                  'SELECT local_id FROM lessons WHERE course_local_id = ? AND video_id = ? AND owner_user_id = ? AND is_deleted = 0'
                )
                .get(courseRow.local_id, item.video_id, ownerUserId)
            : null

        const target = existingByServer || existingByVideo
        if (target) {
          db.prepare(
            `UPDATE lessons
             SET server_id = COALESCE(server_id, ?),
                 title = ?,
                 duration_seconds = ?,
                 order_index = ?,
                 is_completed = ?,
                 updated_at = ?
             WHERE local_id = ? AND owner_user_id = ?`
          ).run(
            item.id || null,
            item.title,
            item.duration_seconds || 0,
            item.order || 0,
            item.is_completed ? 1 : 0,
            nowIso,
            target.local_id,
            ownerUserId
          )
        } else {
          db.prepare(
            `INSERT INTO lessons (
               local_id, server_id, owner_user_id, course_local_id, title,
               video_id, duration_seconds, order_index, is_completed, remote_created_at, created_at, updated_at
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          ).run(
            crypto.randomUUID(),
            item.id || null,
            ownerUserId,
            courseRow.local_id,
            item.title,
            item.video_id || '',
            item.duration_seconds || 0,
            item.order || 0,
            item.is_completed ? 1 : 0,
            item.created_at || nowIso,
            nowIso,
            nowIso
          )
        }
      }

      recalculateCourseProgressTx(ownerUserId, courseRow)
    })

    tx()

    return {
      course: coursesRepo.getCourse(ownerUserId, courseLocalId),
      lessons: getLessons(ownerUserId, courseLocalId),
    }
  }

  return {
    getLessons,
    addLesson,
    toggleLesson,
    deleteLesson,
    upsertImportedLessons,
  }
}

module.exports = { createLessonsRepository }
