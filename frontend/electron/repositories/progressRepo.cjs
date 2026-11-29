const PAGE_SIZE = 5

function formatProgressRow(row) {
  return {
    id: row.local_id,
    server_id: row.server_id,
    course: row.course_local_id,
    course_title: row.course_title,
    progress: row.progress,
    recorded_at: row.recorded_at,
  }
}

function createProgressRepository(db) {
  function getProgressHistory(ownerUserId, params = {}) {
    const conditions = [
      'p.owner_user_id = ?',
      'c.owner_user_id = ?',
      'c.is_deleted = 0',
    ]
    const values = [ownerUserId, ownerUserId]

    if (params.course) {
      conditions.push('p.course_local_id = ?')
      values.push(String(params.course))
    }

    const whereSql = conditions.join(' AND ')
    const count = db
      .prepare(
        `SELECT COUNT(*) AS count
         FROM progress_history p
         INNER JOIN courses c ON c.local_id = p.course_local_id
         WHERE ${whereSql}`
      )
      .get(...values).count

    const page = Math.max(1, Number(params.page) || 1)
    const offset = (page - 1) * PAGE_SIZE

    const rows = db
      .prepare(
        `SELECT p.*, c.title AS course_title
         FROM progress_history p
         INNER JOIN courses c ON c.local_id = p.course_local_id
         WHERE ${whereSql}
         ORDER BY p.recorded_at DESC, p.rowid DESC
         LIMIT ? OFFSET ?`
      )
      .all(...values, PAGE_SIZE, offset)

    const results = rows.map(formatProgressRow)
    return {
      count,
      next: offset + rows.length < count ? `?page=${page + 1}` : null,
      previous: page > 1 ? `?page=${page - 1}` : null,
      results,
    }
  }

  function getProgressDetail(ownerUserId, progressId) {
    const row = db
      .prepare(
        `SELECT p.*, c.title AS course_title
         FROM progress_history p
         INNER JOIN courses c
           ON c.local_id = p.course_local_id
          AND c.owner_user_id = p.owner_user_id
          AND c.is_deleted = 0
         WHERE p.local_id = ? AND p.owner_user_id = ?`
      )
      .get(String(progressId), ownerUserId)

    if (!row) {
      throw new Error('Progress entry not found.')
    }
    return formatProgressRow(row)
  }

  return {
    getProgressHistory,
    getProgressDetail,
  }
}

module.exports = { createProgressRepository }
