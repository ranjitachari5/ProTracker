const crypto = require('node:crypto')

const ALLOWED_GOAL_TYPES = ['course_target', 'daily_learning']
const PAGE_SIZE = 5

function localDateISO() {
  const now = new Date()
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function validateGoalInput(data, existing = null) {
  const errors = {}
  const partial = Boolean(existing)

  if (!partial || Object.prototype.hasOwnProperty.call(data, 'title')) {
    const title = typeof data.title === 'string' ? data.title.trim() : ''
    if (!title) {
      errors.title = ['This field may not be blank.']
    } else if (title.length > 100) {
      errors.title = ['Ensure this field has no more than 100 characters.']
    }
  }

  if (!partial || Object.prototype.hasOwnProperty.call(data, 'goal_type')) {
    if (!ALLOWED_GOAL_TYPES.includes(data.goal_type)) {
      errors.goal_type = [`"${data.goal_type}" is not a valid choice.`]
    }
  }

  if (!partial || Object.prototype.hasOwnProperty.call(data, 'target_value')) {
    const target = Number(data.target_value)
    if (!Number.isInteger(target) || target < 1) {
      errors.target_value = ['Ensure this value is greater than or equal to 1.']
    }
  }

  const startDate = Object.prototype.hasOwnProperty.call(data, 'start_date')
    ? data.start_date
    : existing?.start_date
  const endDate = Object.prototype.hasOwnProperty.call(data, 'end_date')
    ? data.end_date
    : existing?.end_date

  if (!startDate || !/^\d{4}-\d{2}-\d{2}$/.test(String(startDate))) {
    errors.start_date = ['Date has wrong format. Use YYYY-MM-DD.']
  }
  if (!endDate || !/^\d{4}-\d{2}-\d{2}$/.test(String(endDate))) {
    errors.end_date = ['Date has wrong format. Use YYYY-MM-DD.']
  }
  if (
    startDate &&
    endDate &&
    /^\d{4}-\d{2}-\d{2}$/.test(String(startDate)) &&
    /^\d{4}-\d{2}-\d{2}$/.test(String(endDate)) &&
    String(endDate) < String(startDate)
  ) {
    errors.end_date = ['End date cannot be before start date.']
  }

  if (Object.keys(errors).length > 0) {
    const err = new Error('Validation failed')
    err.validationErrors = errors
    throw err
  }
}

function formatGoalRow(db, row) {
  let currentValue = row.current_value || 0
  let isCompleted = Boolean(row.is_completed)

  if (row.goal_type === 'course_target') {
    const countRow = db
      .prepare(
        `SELECT COUNT(*) AS total
         FROM courses
         WHERE owner_user_id = ?
           AND is_deleted = 0
           AND status = 'completed'
           AND completed_at IS NOT NULL
           AND substr(completed_at, 1, 10) >= ?
           AND substr(completed_at, 1, 10) <= ?`
      )
      .get(row.owner_user_id, row.start_date, row.end_date)

    currentValue = countRow?.total || 0
    isCompleted = currentValue >= row.target_value
  } else if (row.goal_type === 'daily_learning') {
    const today = localDateISO()
    if (row.start_date <= today && today <= row.end_date) {
      const sumRow = db
        .prepare(
          `SELECT COALESCE(SUM(duration_minutes), 0) AS total
           FROM learning_sessions
           WHERE owner_user_id = ?
             AND is_deleted = 0
             AND learning_date = ?`
        )
        .get(row.owner_user_id, today)
      currentValue = sumRow?.total || 0
    } else {
      currentValue = 0
    }
    isCompleted = Boolean(row.is_completed)
  }

  return {
    id: row.local_id,
    server_id: row.server_id,
    title: row.title,
    description: row.description || '',
    goal_type: row.goal_type,
    target_value: row.target_value,
    current_value: currentValue,
    start_date: row.start_date,
    end_date: row.end_date,
    is_completed: isCompleted,
    created_at: row.remote_created_at || row.created_at,
  }
}

function createGoalsRepository(db) {
  function getGoals(ownerUserId, params = {}) {
    const conditions = ['owner_user_id = ?', 'is_deleted = 0']
    const values = [ownerUserId]

    if (params.goal_type) {
      conditions.push('goal_type = ?')
      values.push(params.goal_type)
    }

    if (params.search && String(params.search).trim()) {
      const pattern = `%${String(params.search).trim()}%`
      conditions.push('(title LIKE ? COLLATE NOCASE OR description LIKE ? COLLATE NOCASE)')
      values.push(pattern, pattern)
    }

    const orderingMap = {
      created_at: 'COALESCE(remote_created_at, created_at) ASC, rowid ASC',
      '-created_at': 'COALESCE(remote_created_at, created_at) DESC, rowid DESC',
      end_date: 'end_date ASC, rowid DESC',
      '-end_date': 'end_date DESC, rowid DESC',
      title: 'title COLLATE NOCASE ASC, rowid DESC',
    }
    const orderSql = orderingMap[params.ordering] || orderingMap['-created_at']

    const whereSql = conditions.join(' AND ')
    const count = db
      .prepare(`SELECT COUNT(*) AS count FROM goals WHERE ${whereSql}`)
      .get(...values).count

    const page = Math.max(1, Number(params.page) || 1)
    const offset = (page - 1) * PAGE_SIZE

    const rows = db
      .prepare(
        `SELECT * FROM goals WHERE ${whereSql} ORDER BY ${orderSql} LIMIT ? OFFSET ?`
      )
      .all(...values, PAGE_SIZE, offset)

    const results = rows.map((row) => formatGoalRow(db, row))
    return {
      count,
      next: offset + rows.length < count ? `?page=${page + 1}` : null,
      previous: page > 1 ? `?page=${page - 1}` : null,
      results,
    }
  }

  function getGoal(ownerUserId, goalId) {
    const row = db
      .prepare(
        'SELECT * FROM goals WHERE local_id = ? AND owner_user_id = ? AND is_deleted = 0'
      )
      .get(String(goalId), ownerUserId)
    if (!row) {
      throw new Error('Goal not found.')
    }
    return formatGoalRow(db, row)
  }

  function createGoal(ownerUserId, goalData) {
    validateGoalInput(goalData, null)

    const localId = crypto.randomUUID()
    const title = goalData.title.trim()
    const description = (goalData.description || '').trim()
    const goalType = goalData.goal_type
    const targetValue = Number(goalData.target_value)
    const startDate = String(goalData.start_date)
    const endDate = String(goalData.end_date)
    const nowIso = new Date().toISOString()

    const tx = db.transaction(() => {
      db.prepare(
        `INSERT INTO goals (
           local_id, server_id, owner_user_id, title, description, goal_type,
           target_value, current_value, start_date, end_date, is_completed, created_at, updated_at
         ) VALUES (?, NULL, ?, ?, ?, ?, ?, 0, ?, ?, 0, ?, ?)`
      ).run(
        localId,
        ownerUserId,
        title,
        description,
        goalType,
        targetValue,
        startDate,
        endDate,
        nowIso,
        nowIso
      )

      db.prepare(
        `INSERT INTO sync_queue (
           operation_id, owner_user_id, entity_type, entity_local_id, operation, payload_json, status
         ) VALUES (?, ?, 'goal', ?, 'create', ?, 'pending')`
      ).run(
        crypto.randomUUID(),
        ownerUserId,
        localId,
        JSON.stringify({
          title,
          description,
          goal_type: goalType,
          target_value: targetValue,
          start_date: startDate,
          end_date: endDate,
        })
      )
    })

    tx()
    return getGoal(ownerUserId, localId)
  }

  function updateGoalInternal(ownerUserId, goalId, goalData, { partial }) {
    const tx = db.transaction(() => {
      const existing = db
        .prepare(
          'SELECT * FROM goals WHERE local_id = ? AND owner_user_id = ? AND is_deleted = 0'
        )
        .get(String(goalId), ownerUserId)

      if (!existing) {
        throw new Error('Goal not found.')
      }

      validateGoalInput(goalData, partial ? existing : null)

      const title = Object.prototype.hasOwnProperty.call(goalData, 'title')
        ? goalData.title.trim()
        : existing.title
      const description = Object.prototype.hasOwnProperty.call(
        goalData,
        'description'
      )
        ? (goalData.description || '').trim()
        : existing.description
      const goalType = Object.prototype.hasOwnProperty.call(
        goalData,
        'goal_type'
      )
        ? goalData.goal_type
        : existing.goal_type
      const targetValue = Object.prototype.hasOwnProperty.call(
        goalData,
        'target_value'
      )
        ? Number(goalData.target_value)
        : existing.target_value
      const startDate = Object.prototype.hasOwnProperty.call(
        goalData,
        'start_date'
      )
        ? String(goalData.start_date)
        : existing.start_date
      const endDate = Object.prototype.hasOwnProperty.call(goalData, 'end_date')
        ? String(goalData.end_date)
        : existing.end_date
      const nowIso = new Date().toISOString()

      db.prepare(
        `UPDATE goals
         SET title = ?,
             description = ?,
             goal_type = ?,
             target_value = ?,
             start_date = ?,
             end_date = ?,
             updated_at = ?
         WHERE local_id = ? AND owner_user_id = ?`
      ).run(
        title,
        description,
        goalType,
        targetValue,
        startDate,
        endDate,
        nowIso,
        existing.local_id,
        ownerUserId
      )

      const payload = partial
        ? goalData
        : {
            title,
            description,
            goal_type: goalType,
            target_value: targetValue,
            start_date: startDate,
            end_date: endDate,
          }

      db.prepare(
        `INSERT INTO sync_queue (
           operation_id, owner_user_id, entity_type, entity_local_id, operation, payload_json, status
         ) VALUES (?, ?, 'goal', ?, 'update', ?, 'pending')`
      ).run(
        crypto.randomUUID(),
        ownerUserId,
        existing.local_id,
        JSON.stringify(payload)
      )
    })

    tx()
    return getGoal(ownerUserId, goalId)
  }

  function updateGoal(ownerUserId, goalId, goalData) {
    return updateGoalInternal(ownerUserId, goalId, goalData, { partial: false })
  }

  function patchGoal(ownerUserId, goalId, goalData) {
    return updateGoalInternal(ownerUserId, goalId, goalData, { partial: true })
  }

  function deleteGoal(ownerUserId, goalId) {
    const tx = db.transaction(() => {
      const existing = db
        .prepare(
          'SELECT local_id FROM goals WHERE local_id = ? AND owner_user_id = ? AND is_deleted = 0'
        )
        .get(String(goalId), ownerUserId)

      if (!existing) {
        throw new Error('Goal not found.')
      }

      const nowIso = new Date().toISOString()
      db.prepare(
        `UPDATE goals
         SET is_deleted = 1,
             updated_at = ?
         WHERE local_id = ? AND owner_user_id = ?`
      ).run(nowIso, existing.local_id, ownerUserId)

      db.prepare(
        `INSERT INTO sync_queue (
           operation_id, owner_user_id, entity_type, entity_local_id, operation, payload_json, status
         ) VALUES (?, ?, 'goal', ?, 'delete', '{}', 'pending')`
      ).run(crypto.randomUUID(), ownerUserId, existing.local_id)
    })

    tx()
    return true
  }

  return {
    getGoals,
    getGoal,
    createGoal,
    updateGoal,
    patchGoal,
    deleteGoal,
  }
}

module.exports = { createGoalsRepository }
