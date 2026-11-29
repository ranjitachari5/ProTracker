const crypto = require('node:crypto')

const PAGE_SIZE = 5

function validateSessionInput(db, ownerUserId, data, { partial = false } = {}) {
  const errors = {}

  if (!partial || Object.prototype.hasOwnProperty.call(data, 'duration_minutes')) {
    const duration = Number(data.duration_minutes)
    if (!Number.isInteger(duration) || duration < 1) {
      errors.duration_minutes = ['Ensure this value is greater than or equal to 1.']
    }
  }

  if (!partial || Object.prototype.hasOwnProperty.call(data, 'learning_date')) {
    const dateStr = String(data.learning_date || '')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
      errors.learning_date = ['Date has wrong format. Use YYYY-MM-DD.']
    }
  }

  if (
    Object.prototype.hasOwnProperty.call(data, 'course') &&
    data.course !== null &&
    data.course !== ''
  ) {
    const ownedCourse = db
      .prepare(
        'SELECT local_id FROM courses WHERE local_id = ? AND owner_user_id = ? AND is_deleted = 0'
      )
      .get(String(data.course), ownerUserId)
    if (!ownedCourse) {
      errors.course = ['You can only select your own courses.']
    }
  }

  if (Object.keys(errors).length > 0) {
    const err = new Error('Validation failed')
    err.validationErrors = errors
    throw err
  }
}

function formatSessionRow(row) {
  return {
    id: row.local_id,
    server_id: row.server_id,
    course: row.course_local_id || null,
    course_title: row.course_title || null,
    duration_minutes: row.duration_minutes,
    learning_date: row.learning_date,
    notes: row.notes || '',
    created_at: row.remote_created_at || row.created_at,
  }
}

function createLearningSessionsRepository(db) {
  function getLearningSessions(ownerUserId, params = {}) {
    const conditions = ['ls.owner_user_id = ?', 'ls.is_deleted = 0']
    const values = [ownerUserId]

    if (params.course) {
      conditions.push('ls.course_local_id = ?')
      values.push(String(params.course))
    }

    if (params.learning_date) {
      conditions.push('ls.learning_date = ?')
      values.push(String(params.learning_date))
    }

    const whereSql = conditions.join(' AND ')
    const count = db
      .prepare(`SELECT COUNT(*) AS count FROM learning_sessions ls WHERE ${whereSql}`)
      .get(...values).count

    const page = Math.max(1, Number(params.page) || 1)
    const offset = (page - 1) * PAGE_SIZE

    const rows = db
      .prepare(
        `SELECT ls.*, c.title AS course_title
         FROM learning_sessions ls
         LEFT JOIN courses c
           ON c.local_id = ls.course_local_id
          AND c.owner_user_id = ls.owner_user_id
          AND c.is_deleted = 0
         WHERE ${whereSql}
         ORDER BY ls.learning_date DESC, COALESCE(ls.remote_created_at, ls.created_at) DESC, ls.rowid DESC
         LIMIT ? OFFSET ?`
      )
      .all(...values, PAGE_SIZE, offset)

    const results = rows.map(formatSessionRow)
    return {
      count,
      next: offset + rows.length < count ? `?page=${page + 1}` : null,
      previous: page > 1 ? `?page=${page - 1}` : null,
      results,
    }
  }

  function getLearningSession(ownerUserId, sessionId) {
    const row = db
      .prepare(
        `SELECT ls.*, c.title AS course_title
         FROM learning_sessions ls
         LEFT JOIN courses c
           ON c.local_id = ls.course_local_id
          AND c.owner_user_id = ls.owner_user_id
          AND c.is_deleted = 0
         WHERE ls.local_id = ? AND ls.owner_user_id = ? AND ls.is_deleted = 0`
      )
      .get(String(sessionId), ownerUserId)

    if (!row) {
      throw new Error('Learning session not found.')
    }
    return formatSessionRow(row)
  }

  function createLearningSession(ownerUserId, sessionData) {
    validateSessionInput(db, ownerUserId, sessionData, { partial: false })

    const localId = crypto.randomUUID()
    const courseLocalId =
      sessionData.course !== null &&
      sessionData.course !== undefined &&
      sessionData.course !== ''
        ? String(sessionData.course)
        : null
    const durationMinutes = Number(sessionData.duration_minutes)
    const learningDate = String(sessionData.learning_date)
    const notes = (sessionData.notes || '').trim()
    const nowIso = new Date().toISOString()

    const tx = db.transaction(() => {
      db.prepare(
        `INSERT INTO learning_sessions (
           local_id, server_id, owner_user_id, course_local_id, duration_minutes,
           learning_date, notes, created_at, updated_at
         ) VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        localId,
        ownerUserId,
        courseLocalId,
        durationMinutes,
        learningDate,
        notes,
        nowIso,
        nowIso
      )

      db.prepare(
        `INSERT INTO sync_queue (
           operation_id, owner_user_id, entity_type, entity_local_id, operation, payload_json, status
         ) VALUES (?, ?, 'learning_session', ?, 'create', ?, 'pending')`
      ).run(
        crypto.randomUUID(),
        ownerUserId,
        localId,
        JSON.stringify({
          course_local_id: courseLocalId,
          duration_minutes: durationMinutes,
          learning_date: learningDate,
          notes,
        })
      )
    })

    tx()
    return getLearningSession(ownerUserId, localId)
  }

  function updateSessionInternal(
    ownerUserId,
    sessionId,
    sessionData,
    { partial }
  ) {
    validateSessionInput(db, ownerUserId, sessionData, { partial })

    const tx = db.transaction(() => {
      const existing = db
        .prepare(
          'SELECT * FROM learning_sessions WHERE local_id = ? AND owner_user_id = ? AND is_deleted = 0'
        )
        .get(String(sessionId), ownerUserId)

      if (!existing) {
        throw new Error('Learning session not found.')
      }

      const courseLocalId = Object.prototype.hasOwnProperty.call(
        sessionData,
        'course'
      )
        ? sessionData.course !== null &&
          sessionData.course !== undefined &&
          sessionData.course !== ''
          ? String(sessionData.course)
          : null
        : existing.course_local_id
      const durationMinutes = Object.prototype.hasOwnProperty.call(
        sessionData,
        'duration_minutes'
      )
        ? Number(sessionData.duration_minutes)
        : existing.duration_minutes
      const learningDate = Object.prototype.hasOwnProperty.call(
        sessionData,
        'learning_date'
      )
        ? String(sessionData.learning_date)
        : existing.learning_date
      const notes = Object.prototype.hasOwnProperty.call(sessionData, 'notes')
        ? (sessionData.notes || '').trim()
        : existing.notes
      const nowIso = new Date().toISOString()

      db.prepare(
        `UPDATE learning_sessions
         SET course_local_id = ?,
             duration_minutes = ?,
             learning_date = ?,
             notes = ?,
             updated_at = ?
         WHERE local_id = ? AND owner_user_id = ?`
      ).run(
        courseLocalId,
        durationMinutes,
        learningDate,
        notes,
        nowIso,
        existing.local_id,
        ownerUserId
      )

      db.prepare(
        `INSERT INTO sync_queue (
           operation_id, owner_user_id, entity_type, entity_local_id, operation, payload_json, status
         ) VALUES (?, ?, 'learning_session', ?, 'update', ?, 'pending')`
      ).run(
        crypto.randomUUID(),
        ownerUserId,
        existing.local_id,
        JSON.stringify({
          course_local_id: courseLocalId,
          duration_minutes: durationMinutes,
          learning_date: learningDate,
          notes,
        })
      )
    })

    tx()
    return getLearningSession(ownerUserId, sessionId)
  }

  function updateLearningSession(ownerUserId, sessionId, sessionData) {
    return updateSessionInternal(ownerUserId, sessionId, sessionData, {
      partial: false,
    })
  }

  function patchLearningSession(ownerUserId, sessionId, sessionData) {
    return updateSessionInternal(ownerUserId, sessionId, sessionData, {
      partial: true,
    })
  }

  function deleteLearningSession(ownerUserId, sessionId) {
    const tx = db.transaction(() => {
      const existing = db
        .prepare(
          'SELECT local_id FROM learning_sessions WHERE local_id = ? AND owner_user_id = ? AND is_deleted = 0'
        )
        .get(String(sessionId), ownerUserId)

      if (!existing) {
        throw new Error('Learning session not found.')
      }

      const nowIso = new Date().toISOString()
      db.prepare(
        `UPDATE learning_sessions
         SET is_deleted = 1,
             updated_at = ?
         WHERE local_id = ? AND owner_user_id = ?`
      ).run(nowIso, existing.local_id, ownerUserId)

      db.prepare(
        `INSERT INTO sync_queue (
           operation_id, owner_user_id, entity_type, entity_local_id, operation, payload_json, status
         ) VALUES (?, ?, 'learning_session', ?, 'delete', '{}', 'pending')`
      ).run(crypto.randomUUID(), ownerUserId, existing.local_id)
    })

    tx()
    return true
  }

  return {
    getLearningSessions,
    getLearningSession,
    createLearningSession,
    updateLearningSession,
    patchLearningSession,
    deleteLearningSession,
  }
}

module.exports = { createLearningSessionsRepository }
