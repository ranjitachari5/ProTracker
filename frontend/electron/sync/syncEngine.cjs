const crypto = require('node:crypto')

const ENTITY_ORDER = ['course', 'lesson', 'goal', 'learning_session']

function createSyncEngine({ db, authStorage, apiClient, isOnlineFn, onStatusChange }) {
  let syncing = false
  let lastError = null

  function emitStatus(ownerUserId) {
    if (typeof onStatusChange === 'function' && ownerUserId) {
      try {
        onStatusChange(getSyncStatus(ownerUserId))
      } catch {
        // ignore listener errors
      }
    }
  }

  function getSyncStatus(ownerUserId) {
    const online = typeof isOnlineFn === 'function' ? Boolean(isOnlineFn()) : true
    const counts = db
      .prepare(
        `SELECT
           COALESCE(SUM(CASE WHEN status IN ('pending', 'processing') THEN 1 ELSE 0 END), 0) AS pending_count,
           COALESCE(SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END), 0) AS failed_count
         FROM sync_queue
         WHERE owner_user_id = ?`
      )
      .get(ownerUserId)

    const userRow = db
      .prepare('SELECT last_synced_at FROM users WHERE local_id = ?')
      .get(ownerUserId)

    return {
      online,
      syncing,
      lastSyncedAt: userRow?.last_synced_at || null,
      pendingCount: counts?.pending_count || 0,
      failedCount: counts?.failed_count || 0,
      lastError,
    }
  }

  function hasPendingOps(ownerUserId, entityLocalId) {
    const row = db
      .prepare(
        `SELECT 1 AS found FROM sync_queue
         WHERE owner_user_id = ? AND entity_local_id = ? AND status IN ('pending', 'processing', 'failed')
         LIMIT 1`
      )
      .get(ownerUserId, String(entityLocalId))
    return Boolean(row)
  }

  async function fetchAllPaginated(endpoint) {
    const items = []
    let page = 1
    let hasNext = true

    while (hasNext && page <= 100) {
      const separator = endpoint.includes('?') ? '&' : '?'
      const data = await apiClient.request(`${endpoint}${separator}page=${page}`)
      if (Array.isArray(data)) {
        return data
      }
      if (Array.isArray(data?.results)) {
        items.push(...data.results)
        hasNext = Boolean(data.next)
        page += 1
      } else {
        hasNext = false
      }
    }

    return items
  }

  async function findExistingServerCourse(payload) {
    const all = await fetchAllPaginated('/courses/')
    return (
      all.find(
        (c) =>
          c.title === payload.title &&
          c.platform === payload.platform &&
          c.course_url === payload.course_url
      ) || null
    )
  }

  async function findExistingServerLesson(courseServerId, payload) {
    const lessons = await apiClient.request(`/courses/${courseServerId}/lessons/`)
    if (!Array.isArray(lessons)) return null
    return (
      lessons.find(
        (l) =>
          (payload.video_id && l.video_id === payload.video_id) ||
          (l.title === payload.title && Number(l.order) === Number(payload.order || 0))
      ) || null
    )
  }

  async function findExistingServerGoal(payload) {
    const all = await fetchAllPaginated('/goals/')
    return (
      all.find(
        (g) =>
          g.title === payload.title &&
          g.goal_type === payload.goal_type &&
          g.start_date === payload.start_date &&
          g.end_date === payload.end_date
      ) || null
    )
  }

  async function findExistingServerSession(courseServerId, payload) {
    const all = await fetchAllPaginated('/learning-sessions/')
    return (
      all.find(
        (s) =>
          (s.course || null) === (courseServerId || null) &&
          s.learning_date === payload.learning_date &&
          Number(s.duration_minutes) === Number(payload.duration_minutes) &&
          (s.notes || '') === (payload.notes || '')
      ) || null
    )
  }

  async function processCourseOp(ownerUserId, op, payload) {
    const row = db
      .prepare('SELECT * FROM courses WHERE local_id = ? AND owner_user_id = ?')
      .get(op.entity_local_id, ownerUserId)

    if (op.operation === 'create') {
      if (!row || row.is_deleted) return
      if (row.server_id) return

      let serverCourse = null
      if (op.attempts > 0) {
        serverCourse = await findExistingServerCourse(payload)
      }
      if (!serverCourse) {
        serverCourse = await apiClient.request('/courses/', {
          method: 'POST',
          body: payload,
          headers: { 'Idempotency-Key': op.operation_id },
        })
      }

      db.prepare(
        `UPDATE courses
         SET server_id = ?,
             status = ?,
             completed_at = ?,
             remote_created_at = COALESCE(remote_created_at, ?)
         WHERE local_id = ? AND owner_user_id = ?`
      ).run(
        serverCourse.id,
        serverCourse.status,
        serverCourse.completed_at,
        serverCourse.created_at,
        row.local_id,
        ownerUserId
      )
      return
    }

    if (op.operation === 'update') {
      if (!row || row.is_deleted || !row.server_id) return
      const serverCourse = await apiClient.request(`/courses/${row.server_id}/`, {
        method: 'PATCH',
        body: payload,
      })
      db.prepare(
        `UPDATE courses
         SET status = ?,
             completed_at = ?
         WHERE local_id = ? AND owner_user_id = ?`
      ).run(serverCourse.status, serverCourse.completed_at, row.local_id, ownerUserId)
      return
    }

    if (op.operation === 'delete') {
      if (!row || !row.server_id) return
      try {
        await apiClient.request(`/courses/${row.server_id}/`, { method: 'DELETE' })
      } catch (err) {
        if (err.status !== 404) throw err
      }
    }
  }

  async function processLessonOp(ownerUserId, op, payload) {
    const row = db
      .prepare('SELECT * FROM lessons WHERE local_id = ? AND owner_user_id = ?')
      .get(op.entity_local_id, ownerUserId)

    const courseLocalId = payload.course_local_id || row?.course_local_id
    const courseRow = courseLocalId
      ? db
          .prepare('SELECT * FROM courses WHERE local_id = ? AND owner_user_id = ?')
          .get(courseLocalId, ownerUserId)
      : null

    if (!courseRow || !courseRow.server_id) {
      if (op.operation === 'delete') return
      const err = new Error('Parent course has not been synced to the server yet.')
      err.isRetryable = true
      throw err
    }

    if (op.operation === 'create') {
      if (!row || row.is_deleted) return
      if (row.server_id) return

      let serverLesson = null
      if (op.attempts > 0) {
        serverLesson = await findExistingServerLesson(courseRow.server_id, payload)
      }
      if (!serverLesson) {
        const res = await apiClient.request(
          `/courses/${courseRow.server_id}/lessons/`,
          {
            method: 'POST',
            body: {
              title: payload.title,
              video_id: payload.video_id || '',
              duration_seconds: payload.duration_seconds || 0,
              order: payload.order || 0,
              is_completed: Boolean(payload.is_completed),
            },
            headers: { 'Idempotency-Key': op.operation_id },
          }
        )
        serverLesson = res.lesson || res
      }

      db.prepare(
        `UPDATE lessons
         SET server_id = ?,
             remote_created_at = COALESCE(remote_created_at, ?)
         WHERE local_id = ? AND owner_user_id = ?`
      ).run(
        serverLesson.id,
        serverLesson.created_at || null,
        row.local_id,
        ownerUserId
      )
      return
    }

    if (op.operation === 'update') {
      if (!row || row.is_deleted || !row.server_id) return
      const res = await apiClient.request(
        `/courses/${courseRow.server_id}/lessons/${row.server_id}/`,
        {
          method: 'PATCH',
          body: { is_completed: Boolean(payload.is_completed) },
        }
      )
      if (res?.course) {
        db.prepare(
          `UPDATE courses
           SET progress = ?,
               status = ?,
               completed_at = ?
           WHERE local_id = ? AND owner_user_id = ?`
        ).run(
          res.course.progress,
          res.course.status,
          res.course.completed_at,
          courseRow.local_id,
          ownerUserId
        )
      }
      return
    }

    if (op.operation === 'delete') {
      if (!row || !row.server_id) return
      try {
        await apiClient.request(
          `/courses/${courseRow.server_id}/lessons/${row.server_id}/`,
          { method: 'DELETE' }
        )
      } catch (err) {
        if (err.status !== 404) throw err
      }
    }
  }

  async function processGoalOp(ownerUserId, op, payload) {
    const row = db
      .prepare('SELECT * FROM goals WHERE local_id = ? AND owner_user_id = ?')
      .get(op.entity_local_id, ownerUserId)

    if (op.operation === 'create') {
      if (!row || row.is_deleted) return
      if (row.server_id) return

      let serverGoal = null
      if (op.attempts > 0) {
        serverGoal = await findExistingServerGoal(payload)
      }
      if (!serverGoal) {
        serverGoal = await apiClient.request('/goals/', {
          method: 'POST',
          body: payload,
          headers: { 'Idempotency-Key': op.operation_id },
        })
      }

      db.prepare(
        `UPDATE goals
         SET server_id = ?,
             current_value = ?,
             is_completed = ?,
             remote_created_at = COALESCE(remote_created_at, ?)
         WHERE local_id = ? AND owner_user_id = ?`
      ).run(
        serverGoal.id,
        serverGoal.current_value || 0,
        serverGoal.is_completed ? 1 : 0,
        serverGoal.created_at || null,
        row.local_id,
        ownerUserId
      )
      return
    }

    if (op.operation === 'update') {
      if (!row || row.is_deleted || !row.server_id) return
      const serverGoal = await apiClient.request(`/goals/${row.server_id}/`, {
        method: 'PATCH',
        body: payload,
      })
      db.prepare(
        `UPDATE goals
         SET current_value = ?,
             is_completed = ?
         WHERE local_id = ? AND owner_user_id = ?`
      ).run(
        serverGoal.current_value || 0,
        serverGoal.is_completed ? 1 : 0,
        row.local_id,
        ownerUserId
      )
      return
    }

    if (op.operation === 'delete') {
      if (!row || !row.server_id) return
      try {
        await apiClient.request(`/goals/${row.server_id}/`, { method: 'DELETE' })
      } catch (err) {
        if (err.status !== 404) throw err
      }
    }
  }

  async function processSessionOp(ownerUserId, op, payload) {
    const row = db
      .prepare(
        'SELECT * FROM learning_sessions WHERE local_id = ? AND owner_user_id = ?'
      )
      .get(op.entity_local_id, ownerUserId)

    let courseServerId = null
    const courseLocalId =
      payload.course_local_id !== undefined
        ? payload.course_local_id
        : row?.course_local_id

    if (courseLocalId) {
      const courseRow = db
        .prepare('SELECT server_id FROM courses WHERE local_id = ? AND owner_user_id = ?')
        .get(courseLocalId, ownerUserId)
      if (!courseRow || !courseRow.server_id) {
        if (op.operation === 'delete') return
        const err = new Error('Parent course has not been synced to the server yet.')
        err.isRetryable = true
        throw err
      }
      courseServerId = courseRow.server_id
    }

    if (op.operation === 'create') {
      if (!row || row.is_deleted) return
      if (row.server_id) return

      let serverSession = null
      if (op.attempts > 0) {
        serverSession = await findExistingServerSession(courseServerId, payload)
      }
      if (!serverSession) {
        serverSession = await apiClient.request('/learning-sessions/', {
          method: 'POST',
          body: {
            course: courseServerId,
            duration_minutes: payload.duration_minutes,
            learning_date: payload.learning_date,
            notes: payload.notes || '',
          },
          headers: { 'Idempotency-Key': op.operation_id },
        })
      }

      db.prepare(
        `UPDATE learning_sessions
         SET server_id = ?,
             remote_created_at = COALESCE(remote_created_at, ?)
         WHERE local_id = ? AND owner_user_id = ?`
      ).run(
        serverSession.id,
        serverSession.created_at || null,
        row.local_id,
        ownerUserId
      )
      return
    }

    if (op.operation === 'update') {
      if (!row || row.is_deleted || !row.server_id) return
      await apiClient.request(`/learning-sessions/${row.server_id}/`, {
        method: 'PATCH',
        body: {
          course: courseServerId,
          duration_minutes: payload.duration_minutes,
          learning_date: payload.learning_date,
          notes: payload.notes || '',
        },
      })
      return
    }

    if (op.operation === 'delete') {
      if (!row || !row.server_id) return
      try {
        await apiClient.request(`/learning-sessions/${row.server_id}/`, {
          method: 'DELETE',
        })
      } catch (err) {
        if (err.status !== 404) throw err
      }
    }
  }

  async function pullFromServer(ownerUserId) {
    const [serverCourses, serverGoals, serverSessions, serverProgress] =
      await Promise.all([
        fetchAllPaginated('/courses/'),
        fetchAllPaginated('/goals/'),
        fetchAllPaginated('/learning-sessions/'),
        fetchAllPaginated('/progress/'),
      ])

    // Fetch lessons for each synced course outside the SQLite write transaction
    const lessonsByCourseServerId = new Map()
    for (const sc of serverCourses) {
      const lessons = await apiClient.request(`/courses/${sc.id}/lessons/`)
      lessonsByCourseServerId.set(sc.id, Array.isArray(lessons) ? lessons : [])
    }

    const nowIso = new Date().toISOString()

    const reconcileTx = db.transaction(() => {
      const courseServerToLocal = new Map()

      for (const sc of serverCourses) {
        const existing = db
          .prepare('SELECT * FROM courses WHERE server_id = ? AND owner_user_id = ?')
          .get(sc.id, ownerUserId)

        if (existing) {
          courseServerToLocal.set(sc.id, existing.local_id)
          if (!hasPendingOps(ownerUserId, existing.local_id)) {
            db.prepare(
              `UPDATE courses
               SET title = ?,
                   description = ?,
                   platform = ?,
                   course_url = ?,
                   progress = ?,
                   status = ?,
                   completed_at = ?,
                   remote_created_at = COALESCE(remote_created_at, ?),
                   is_deleted = 0,
                   updated_at = ?
               WHERE local_id = ? AND owner_user_id = ?`
            ).run(
              sc.title,
              sc.description || '',
              sc.platform,
              sc.course_url || '',
              sc.progress,
              sc.status,
              sc.completed_at,
              sc.created_at,
              nowIso,
              existing.local_id,
              ownerUserId
            )
          }
        } else {
          const localId = crypto.randomUUID()
          courseServerToLocal.set(sc.id, localId)
          db.prepare(
            `INSERT INTO courses (
               local_id, server_id, owner_user_id, title, description, platform,
               course_url, progress, status, completed_at, remote_created_at, is_deleted, created_at, updated_at
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`
          ).run(
            localId,
            sc.id,
            ownerUserId,
            sc.title,
            sc.description || '',
            sc.platform,
            sc.course_url || '',
            sc.progress,
            sc.status,
            sc.completed_at,
            sc.created_at,
            nowIso,
            nowIso
          )
        }
      }

      // Reconcile lessons
      for (const [courseServerId, serverLessons] of lessonsByCourseServerId.entries()) {
        const courseLocalId = courseServerToLocal.get(courseServerId)
        if (!courseLocalId) continue

        for (const sl of serverLessons) {
          const existing = db
            .prepare('SELECT * FROM lessons WHERE server_id = ? AND owner_user_id = ?')
            .get(sl.id, ownerUserId)

          if (existing) {
            if (!hasPendingOps(ownerUserId, existing.local_id)) {
              db.prepare(
                `UPDATE lessons
                 SET title = ?,
                     video_id = ?,
                     duration_seconds = ?,
                     order_index = ?,
                     is_completed = ?,
                     remote_created_at = COALESCE(remote_created_at, ?),
                     is_deleted = 0,
                     updated_at = ?
                 WHERE local_id = ? AND owner_user_id = ?`
              ).run(
                sl.title,
                sl.video_id || '',
                sl.duration_seconds || 0,
                sl.order || 0,
                sl.is_completed ? 1 : 0,
                sl.created_at || nowIso,
                nowIso,
                existing.local_id,
                ownerUserId
              )
            }
          } else {
            db.prepare(
              `INSERT INTO lessons (
                 local_id, server_id, owner_user_id, course_local_id, title, video_id,
                 duration_seconds, order_index, is_completed, remote_created_at, is_deleted, created_at, updated_at
               ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`
            ).run(
              crypto.randomUUID(),
              sl.id,
              ownerUserId,
              courseLocalId,
              sl.title,
              sl.video_id || '',
              sl.duration_seconds || 0,
              sl.order || 0,
              sl.is_completed ? 1 : 0,
              sl.created_at || nowIso,
              nowIso,
              nowIso
            )
          }
        }
      }

      // Reconcile goals
      for (const sg of serverGoals) {
        const existing = db
          .prepare('SELECT * FROM goals WHERE server_id = ? AND owner_user_id = ?')
          .get(sg.id, ownerUserId)

        if (existing) {
          if (!hasPendingOps(ownerUserId, existing.local_id)) {
            db.prepare(
              `UPDATE goals
               SET title = ?,
                   description = ?,
                   goal_type = ?,
                   target_value = ?,
                   current_value = ?,
                   start_date = ?,
                   end_date = ?,
                   is_completed = ?,
                   remote_created_at = COALESCE(remote_created_at, ?),
                   is_deleted = 0,
                   updated_at = ?
               WHERE local_id = ? AND owner_user_id = ?`
            ).run(
              sg.title,
              sg.description || '',
              sg.goal_type,
              sg.target_value,
              sg.current_value || 0,
              sg.start_date,
              sg.end_date,
              sg.is_completed ? 1 : 0,
              sg.created_at || nowIso,
              nowIso,
              existing.local_id,
              ownerUserId
            )
          }
        } else {
          db.prepare(
            `INSERT INTO goals (
               local_id, server_id, owner_user_id, title, description, goal_type,
               target_value, current_value, start_date, end_date, is_completed,
               remote_created_at, is_deleted, created_at, updated_at
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`
          ).run(
            crypto.randomUUID(),
            sg.id,
            ownerUserId,
            sg.title,
            sg.description || '',
            sg.goal_type,
            sg.target_value,
            sg.current_value || 0,
            sg.start_date,
            sg.end_date,
            sg.is_completed ? 1 : 0,
            sg.created_at || nowIso,
            nowIso,
            nowIso
          )
        }
      }

      // Reconcile learning sessions (including matching auto-logged lesson-completion sessions)
      for (const ss of serverSessions) {
        const courseLocalId = ss.course ? courseServerToLocal.get(ss.course) || null : null
        const existingByServer = db
          .prepare(
            'SELECT * FROM learning_sessions WHERE server_id = ? AND owner_user_id = ?'
          )
          .get(ss.id, ownerUserId)

        if (existingByServer) {
          if (!hasPendingOps(ownerUserId, existingByServer.local_id)) {
            db.prepare(
              `UPDATE learning_sessions
               SET course_local_id = ?,
                   duration_minutes = ?,
                   learning_date = ?,
                   notes = ?,
                   remote_created_at = COALESCE(remote_created_at, ?),
                   is_deleted = 0,
                   updated_at = ?
               WHERE local_id = ? AND owner_user_id = ?`
            ).run(
              courseLocalId,
              ss.duration_minutes,
              ss.learning_date,
              ss.notes || '',
              ss.created_at || nowIso,
              nowIso,
              existingByServer.local_id,
              ownerUserId
            )
          }
          continue
        }

        // Match local auto-logged lesson-completion session without server_id
        const matchedLocal =
          courseLocalId && ss.notes && ss.notes.startsWith('Completed lesson: ')
            ? db
                .prepare(
                  `SELECT local_id FROM learning_sessions
                   WHERE owner_user_id = ? AND server_id IS NULL AND course_local_id = ?
                     AND learning_date = ? AND notes = ? AND is_deleted = 0
                   LIMIT 1`
                )
                .get(ownerUserId, courseLocalId, ss.learning_date, ss.notes)
            : null

        if (matchedLocal) {
          db.prepare(
            `UPDATE learning_sessions
             SET server_id = ?,
                 remote_created_at = COALESCE(remote_created_at, ?),
                 updated_at = ?
             WHERE local_id = ? AND owner_user_id = ?`
          ).run(ss.id, ss.created_at || nowIso, nowIso, matchedLocal.local_id, ownerUserId)
        } else {
          db.prepare(
            `INSERT INTO learning_sessions (
               local_id, server_id, owner_user_id, course_local_id, duration_minutes,
               learning_date, notes, remote_created_at, is_deleted, created_at, updated_at
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`
          ).run(
            crypto.randomUUID(),
            ss.id,
            ownerUserId,
            courseLocalId,
            ss.duration_minutes,
            ss.learning_date,
            ss.notes || '',
            ss.created_at || nowIso,
            nowIso,
            nowIso
          )
        }
      }

      // Reconcile progress history (read-only cache)
      for (const sp of serverProgress) {
        const courseLocalId = courseServerToLocal.get(sp.course)
        if (!courseLocalId) continue

        const existingByServer = db
          .prepare(
            'SELECT local_id FROM progress_history WHERE server_id = ? AND owner_user_id = ?'
          )
          .get(sp.id, ownerUserId)
        if (existingByServer) continue

        const matchedLocal = db
          .prepare(
            `SELECT local_id FROM progress_history
             WHERE owner_user_id = ? AND server_id IS NULL AND course_local_id = ? AND progress = ?
             ORDER BY rowid DESC LIMIT 1`
          )
          .get(ownerUserId, courseLocalId, sp.progress)

        if (matchedLocal) {
          db.prepare(
            'UPDATE progress_history SET server_id = ?, recorded_at = ? WHERE local_id = ?'
          ).run(sp.id, sp.recorded_at, matchedLocal.local_id)
        } else {
          db.prepare(
            `INSERT INTO progress_history (
               local_id, server_id, owner_user_id, course_local_id, progress, recorded_at
             ) VALUES (?, ?, ?, ?, ?, ?)`
          ).run(
            crypto.randomUUID(),
            sp.id,
            ownerUserId,
            courseLocalId,
            sp.progress,
            sp.recorded_at
          )
        }
      }

      db.prepare('UPDATE users SET last_synced_at = ?, updated_at = ? WHERE local_id = ?').run(
        nowIso,
        nowIso,
        ownerUserId
      )
    })

    reconcileTx()
  }

  async function syncNow(ownerUserId) {
    if (syncing) {
      return { status: 'already_running', ...getSyncStatus(ownerUserId) }
    }

    if (typeof isOnlineFn === 'function' && !isOnlineFn()) {
      return { status: 'offline', ...getSyncStatus(ownerUserId) }
    }

    // Ensure session exists
    authStorage.getAuthorizedContext()

    syncing = true
    lastError = null
    emitStatus(ownerUserId)

    try {
      for (const entityType of ENTITY_ORDER) {
        const ops = db
          .prepare(
            `SELECT * FROM sync_queue
             WHERE owner_user_id = ? AND entity_type = ? AND status = 'pending'
             ORDER BY created_at ASC, rowid ASC`
          )
          .all(ownerUserId, entityType)

        for (const op of ops) {
          let payload = {}
          try {
            payload = JSON.parse(op.payload_json || '{}')
          } catch {
            payload = {}
          }

          try {
            if (entityType === 'course') {
              await processCourseOp(ownerUserId, op, payload)
            } else if (entityType === 'lesson') {
              await processLessonOp(ownerUserId, op, payload)
            } else if (entityType === 'goal') {
              await processGoalOp(ownerUserId, op, payload)
            } else if (entityType === 'learning_session') {
              await processSessionOp(ownerUserId, op, payload)
            }

            db.prepare('DELETE FROM sync_queue WHERE operation_id = ?').run(
              op.operation_id
            )
          } catch (err) {
            const isRecoverable = Boolean(
              err?.isOffline ||
                err?.isRetryable ||
                (err?.status && err.status >= 500)
            )
            const nextStatus = isRecoverable ? 'pending' : 'failed'

            db.prepare(
              `UPDATE sync_queue
               SET status = ?,
                   attempts = attempts + 1,
                   last_error = ?,
                   updated_at = datetime('now')
               WHERE operation_id = ?`
            ).run(nextStatus, err?.message || 'Sync error', op.operation_id)

            if (err?.status === 401) {
              lastError = 'Session expired. Please sign in again.'
              return { status: 'auth_expired', ...getSyncStatus(ownerUserId) }
            }

            if (err?.isOffline) {
              lastError = 'Connection lost during sync. Remaining changes will retry later.'
              return { status: 'offline', ...getSyncStatus(ownerUserId) }
            }
          }
        }
      }

      await pullFromServer(ownerUserId)
      return { status: 'synced', ...getSyncStatus(ownerUserId) }
    } catch (err) {
      lastError = err?.isOffline
        ? 'Offline: unable to reach server.'
        : err?.message || 'Synchronization failed.'
      return { status: 'error', ...getSyncStatus(ownerUserId) }
    } finally {
      syncing = false
      emitStatus(ownerUserId)
    }
  }

  function retryFailed(ownerUserId) {
    db.prepare(
      `UPDATE sync_queue
       SET status = 'pending',
           updated_at = datetime('now')
       WHERE owner_user_id = ? AND status = 'failed'`
    ).run(ownerUserId)
    lastError = null
    emitStatus(ownerUserId)
    return syncNow(ownerUserId)
  }

  return {
    getSyncStatus,
    syncNow,
    retryFailed,
  }
}

module.exports = { createSyncEngine }
