const crypto = require('node:crypto')

const ALLOWED_PLATFORMS = ['Youtube', 'Udemy', 'Coursera', 'Others']
const PAGE_SIZE = 5

function computeStatus(progress) {
  if (progress === 0) return 'not_started'
  if (progress > 0 && progress < 100) return 'in_progress'
  return 'completed'
}

function validateCourseInput(data, { partial = false } = {}) {
  const errors = {}

  if (!partial || Object.prototype.hasOwnProperty.call(data, 'title')) {
    const title = typeof data.title === 'string' ? data.title.trim() : ''
    if (title.length < 6) {
      errors.title = ['Ensure this field has at least 6 characters.']
    } else if (title.length > 60) {
      errors.title = ['Ensure this field has no more than 60 characters.']
    }
  }

  if (!partial || Object.prototype.hasOwnProperty.call(data, 'description')) {
    const desc = typeof data.description === 'string' ? data.description : ''
    if (desc.length > 200) {
      errors.description = ['Ensure this field has no more than 200 characters.']
    }
  }

  if (!partial || Object.prototype.hasOwnProperty.call(data, 'platform')) {
    if (!ALLOWED_PLATFORMS.includes(data.platform)) {
      errors.platform = [`"${data.platform}" is not a valid choice.`]
    }
  }

  if (!partial || Object.prototype.hasOwnProperty.call(data, 'course_url')) {
    const url = typeof data.course_url === 'string' ? data.course_url.trim() : ''
    let validUrl = false
    try {
      const parsed = new URL(url)
      validUrl = parsed.protocol === 'http:' || parsed.protocol === 'https:'
    } catch {
      validUrl = false
    }
    if (!validUrl) {
      errors.course_url = ['Enter a valid URL.']
    }
  }

  if (Object.prototype.hasOwnProperty.call(data, 'progress')) {
    const progress = Number(data.progress)
    if (!Number.isInteger(progress) || progress < 0 || progress > 100) {
      errors.progress = ['Ensure this value is between 0 and 100.']
    }
  }

  if (Object.keys(errors).length > 0) {
    const err = new Error('Validation failed')
    err.validationErrors = errors
    throw err
  }
}

function formatCourseRow(db, row) {
  const lessonStats = db
    .prepare(
      `SELECT
         COUNT(*) AS lesson_count,
         COALESCE(SUM(duration_seconds), 0) AS total_duration_seconds,
         COALESCE(SUM(CASE WHEN is_completed = 1 THEN duration_seconds ELSE 0 END), 0) AS watched_duration_seconds
       FROM lessons
       WHERE course_local_id = ? AND owner_user_id = ? AND is_deleted = 0`
    )
    .get(row.local_id, row.owner_user_id)

  return {
    id: row.local_id,
    server_id: row.server_id,
    title: row.title,
    description: row.description || '',
    platform: row.platform,
    course_url: row.course_url || '',
    progress: row.progress,
    status: row.status,
    lesson_count: lessonStats?.lesson_count || 0,
    total_duration_seconds: lessonStats?.total_duration_seconds || 0,
    watched_duration_seconds: lessonStats?.watched_duration_seconds || 0,
    created_at: row.remote_created_at || row.created_at,
    completed_at: row.completed_at,
  }
}

function createCoursesRepository(db) {
  function getCourses(ownerUserId, params = {}) {
    const conditions = ['owner_user_id = ?', 'is_deleted = 0']
    const values = [ownerUserId]

    if (params.platform) {
      conditions.push('platform = ?')
      values.push(params.platform)
    }

    if (params.status) {
      conditions.push('status = ?')
      values.push(params.status)
    }

    if (params.search && String(params.search).trim()) {
      const pattern = `%${String(params.search).trim()}%`
      conditions.push('(title LIKE ? COLLATE NOCASE OR description LIKE ? COLLATE NOCASE)')
      values.push(pattern, pattern)
    }

    const orderingMap = {
      created_at: 'COALESCE(remote_created_at, created_at) ASC, rowid ASC',
      '-created_at': 'COALESCE(remote_created_at, created_at) DESC, rowid DESC',
      progress: 'progress ASC, rowid DESC',
      '-progress': 'progress DESC, rowid DESC',
      title: 'title COLLATE NOCASE ASC, rowid DESC',
      '-title': 'title COLLATE NOCASE DESC, rowid DESC',
    }
    const orderSql = orderingMap[params.ordering] || orderingMap['-created_at']

    const whereSql = conditions.join(' AND ')
    const countRow = db
      .prepare(`SELECT COUNT(*) AS count FROM courses WHERE ${whereSql}`)
      .get(...values)
    const count = countRow.count

    const page = Math.max(1, Number(params.page) || 1)
    const offset = (page - 1) * PAGE_SIZE

    const rows = db
      .prepare(
        `SELECT * FROM courses WHERE ${whereSql} ORDER BY ${orderSql} LIMIT ? OFFSET ?`
      )
      .all(...values, PAGE_SIZE, offset)

    const results = rows.map((row) => formatCourseRow(db, row))
    const hasNext = offset + rows.length < count
    const hasPrevious = page > 1

    return {
      count,
      next: hasNext ? `?page=${page + 1}` : null,
      previous: hasPrevious ? `?page=${page - 1}` : null,
      results,
    }
  }

  function getAllCourses(ownerUserId) {
    const rows = db
      .prepare(
        `SELECT * FROM courses
         WHERE owner_user_id = ? AND is_deleted = 0
         ORDER BY COALESCE(remote_created_at, created_at) DESC, rowid DESC`
      )
      .all(ownerUserId)
    return rows.map((row) => formatCourseRow(db, row))
  }

  function getCourse(ownerUserId, courseId) {
    const row = db
      .prepare(
        'SELECT * FROM courses WHERE local_id = ? AND owner_user_id = ? AND is_deleted = 0'
      )
      .get(String(courseId), ownerUserId)

    if (!row) {
      throw new Error('Course not found.')
    }
    return formatCourseRow(db, row)
  }

  function createCourse(ownerUserId, courseData) {
    validateCourseInput(courseData, { partial: false })

    const localId = crypto.randomUUID()
    const title = courseData.title.trim()
    const description = (courseData.description || '').trim()
    const platform = courseData.platform
    const courseUrl = courseData.course_url.trim()
    const progress =
      courseData.progress === undefined ? 0 : Number(courseData.progress)
    const status = computeStatus(progress)
    const nowIso = new Date().toISOString()
    const completedAt = status === 'completed' ? nowIso : null

    const tx = db.transaction(() => {
      db.prepare(
        `INSERT INTO courses (
           local_id, server_id, owner_user_id, title, description,
           platform, course_url, progress, status, completed_at, created_at, updated_at
         ) VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        localId,
        ownerUserId,
        title,
        description,
        platform,
        courseUrl,
        progress,
        status,
        completedAt,
        nowIso,
        nowIso
      )

      db.prepare(
        `INSERT INTO progress_history (
           local_id, server_id, owner_user_id, course_local_id, progress, recorded_at
         ) VALUES (?, NULL, ?, ?, ?, ?)`
      ).run(crypto.randomUUID(), ownerUserId, localId, progress, nowIso)

      db.prepare(
        `INSERT INTO sync_queue (
           operation_id, owner_user_id, entity_type, entity_local_id, operation, payload_json, status
         ) VALUES (?, ?, 'course', ?, 'create', ?, 'pending')`
      ).run(
        crypto.randomUUID(),
        ownerUserId,
        localId,
        JSON.stringify({
          title,
          description,
          platform,
          course_url: courseUrl,
          progress,
        })
      )
    })

    tx()
    return getCourse(ownerUserId, localId)
  }

  function updateCourseInternal(ownerUserId, courseId, courseData, { partial }) {
    validateCourseInput(courseData, { partial })

    const tx = db.transaction(() => {
      const existing = db
        .prepare(
          'SELECT * FROM courses WHERE local_id = ? AND owner_user_id = ? AND is_deleted = 0'
        )
        .get(String(courseId), ownerUserId)

      if (!existing) {
        throw new Error('Course not found.')
      }

      const title = Object.prototype.hasOwnProperty.call(courseData, 'title')
        ? courseData.title.trim()
        : existing.title
      const description = Object.prototype.hasOwnProperty.call(
        courseData,
        'description'
      )
        ? (courseData.description || '').trim()
        : existing.description
      const platform = Object.prototype.hasOwnProperty.call(
        courseData,
        'platform'
      )
        ? courseData.platform
        : existing.platform
      const courseUrl = Object.prototype.hasOwnProperty.call(
        courseData,
        'course_url'
      )
        ? courseData.course_url.trim()
        : existing.course_url
      const progress = Object.prototype.hasOwnProperty.call(
        courseData,
        'progress'
      )
        ? Number(courseData.progress)
        : existing.progress

      const status = computeStatus(progress)
      const nowIso = new Date().toISOString()
      let completedAt = null
      if (status === 'completed') {
        completedAt =
          existing.status === 'completed' && existing.completed_at
            ? existing.completed_at
            : nowIso
      }

      db.prepare(
        `UPDATE courses
         SET title = ?,
             description = ?,
             platform = ?,
             course_url = ?,
             progress = ?,
             status = ?,
             completed_at = ?,
             updated_at = ?
         WHERE local_id = ? AND owner_user_id = ?`
      ).run(
        title,
        description,
        platform,
        courseUrl,
        progress,
        status,
        completedAt,
        nowIso,
        existing.local_id,
        ownerUserId
      )

      if (progress !== existing.progress) {
        db.prepare(
          `INSERT INTO progress_history (
             local_id, server_id, owner_user_id, course_local_id, progress, recorded_at
           ) VALUES (?, NULL, ?, ?, ?, ?)`
        ).run(
          crypto.randomUUID(),
          ownerUserId,
          existing.local_id,
          progress,
          nowIso
        )
      }

      const payload = partial
        ? courseData
        : {
            title,
            description,
            platform,
            course_url: courseUrl,
            progress,
          }

      db.prepare(
        `INSERT INTO sync_queue (
           operation_id, owner_user_id, entity_type, entity_local_id, operation, payload_json, status
         ) VALUES (?, ?, 'course', ?, 'update', ?, 'pending')`
      ).run(
        crypto.randomUUID(),
        ownerUserId,
        existing.local_id,
        JSON.stringify(payload)
      )
    })

    tx()
    return getCourse(ownerUserId, courseId)
  }

  function updateCourse(ownerUserId, courseId, courseData) {
    return updateCourseInternal(ownerUserId, courseId, courseData, {
      partial: false,
    })
  }

  function patchCourse(ownerUserId, courseId, courseData) {
    return updateCourseInternal(ownerUserId, courseId, courseData, {
      partial: true,
    })
  }

  function deleteCourse(ownerUserId, courseId) {
    const tx = db.transaction(() => {
      const existing = db
        .prepare(
          'SELECT local_id FROM courses WHERE local_id = ? AND owner_user_id = ? AND is_deleted = 0'
        )
        .get(String(courseId), ownerUserId)

      if (!existing) {
        throw new Error('Course not found.')
      }

      const nowIso = new Date().toISOString()
      db.prepare(
        `UPDATE courses
         SET is_deleted = 1,
             updated_at = ?
         WHERE local_id = ? AND owner_user_id = ?`
      ).run(nowIso, existing.local_id, ownerUserId)

      db.prepare(
        `INSERT INTO sync_queue (
           operation_id, owner_user_id, entity_type, entity_local_id, operation, payload_json, status
         ) VALUES (?, ?, 'course', ?, 'delete', '{}', 'pending')`
      ).run(crypto.randomUUID(), ownerUserId, existing.local_id)
    })

    tx()
    return true
  }

  return {
    getCourses,
    getAllCourses,
    getCourse,
    createCourse,
    updateCourse,
    patchCourse,
    deleteCourse,
  }
}

module.exports = { createCoursesRepository }
