function createDashboardRepository(db) {
  function getDashboardStats(ownerUserId) {
    const row = db
      .prepare(
        `SELECT
           COUNT(*) AS total_courses,
           COALESCE(SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END), 0) AS completed_courses,
           COALESCE(SUM(CASE WHEN status = 'in_progress' THEN 1 ELSE 0 END), 0) AS in_progress_courses,
           COALESCE(SUM(CASE WHEN status = 'not_started' THEN 1 ELSE 0 END), 0) AS not_started_courses,
           AVG(progress) AS overall_progress
         FROM courses
         WHERE owner_user_id = ? AND is_deleted = 0`
      )
      .get(ownerUserId)

    return {
      total_courses: row?.total_courses || 0,
      completed_courses: row?.completed_courses || 0,
      in_progress_courses: row?.in_progress_courses || 0,
      not_started_courses: row?.not_started_courses || 0,
      overall_progress: Math.round(row?.overall_progress || 0),
    }
  }

  function getDashboardAnalytics(ownerUserId) {
    const distRow = db
      .prepare(
        `SELECT
           COALESCE(SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END), 0) AS completed,
           COALESCE(SUM(CASE WHEN status = 'in_progress' THEN 1 ELSE 0 END), 0) AS in_progress,
           COALESCE(SUM(CASE WHEN status = 'not_started' THEN 1 ELSE 0 END), 0) AS not_started,
           AVG(progress) AS overall_progress
         FROM courses
         WHERE owner_user_id = ? AND is_deleted = 0`
      )
      .get(ownerUserId)

    const courseProgress = db
      .prepare(
        `SELECT
           local_id AS id,
           title,
           platform,
           progress,
           status
         FROM courses
         WHERE owner_user_id = ? AND is_deleted = 0
         ORDER BY COALESCE(remote_created_at, created_at) DESC, rowid DESC`
      )
      .all(ownerUserId)

    const history = db
      .prepare(
        `SELECT
           substr(p.recorded_at, 1, 10) AS date,
           AVG(p.progress) AS average_progress,
           COUNT(*) AS updates
         FROM progress_history p
         INNER JOIN courses c
           ON c.local_id = p.course_local_id
          AND c.owner_user_id = p.owner_user_id
          AND c.is_deleted = 0
         WHERE p.owner_user_id = ?
         GROUP BY substr(p.recorded_at, 1, 10)
         ORDER BY date ASC`
      )
      .all(ownerUserId)

    return {
      distribution: {
        completed: distRow?.completed || 0,
        in_progress: distRow?.in_progress || 0,
        not_started: distRow?.not_started || 0,
      },
      course_progress: courseProgress,
      history,
      overall_progress: Math.round(distRow?.overall_progress || 0),
    }
  }

  return {
    getDashboardStats,
    getDashboardAnalytics,
  }
}

module.exports = { createDashboardRepository }
