function createApiClient({ authStorage, fetchImpl = fetch }) {
  async function request(endpoint, { method = 'GET', body, headers = {} } = {}) {
    const ctx = authStorage.getAuthorizedContext()
    const baseUrl = ctx.apiBaseUrl.replace(/\/+$/, '')
    const url = `${baseUrl}${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`

    const makeHeaders = (token) => ({
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...headers,
    })

    let response
    try {
      response = await fetchImpl(url, {
        method,
        headers: makeHeaders(ctx.access),
        body: body !== undefined ? JSON.stringify(body) : undefined,
      })
    } catch {
      const offlineErr = new Error(
        'Unable to reach the server. Check your internet connection.'
      )
      offlineErr.isOffline = true
      throw offlineErr
    }

    if (response.status === 401 && ctx.refresh) {
      let refreshResp
      try {
        refreshResp = await fetchImpl(`${baseUrl}/auth/refresh/`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refresh: ctx.refresh }),
        })
      } catch {
        const offlineErr = new Error(
          'Unable to reach the server. Check your internet connection.'
        )
        offlineErr.isOffline = true
        throw offlineErr
      }

      if (refreshResp.ok) {
        const refreshData = await refreshResp.json()
        authStorage.updateEncryptedTokens({
          access: refreshData.access,
          refresh: refreshData.refresh || ctx.refresh,
        })

        try {
          response = await fetchImpl(url, {
            method,
            headers: makeHeaders(refreshData.access),
            body: body !== undefined ? JSON.stringify(body) : undefined,
          })
        } catch {
          const offlineErr = new Error(
            'Unable to reach the server. Check your internet connection.'
          )
          offlineErr.isOffline = true
          throw offlineErr
        }
      } else if (refreshResp.status === 401 || refreshResp.status === 403) {
        authStorage.logout()
        const authErr = new Error('Session expired. Please sign in again.')
        authErr.status = 401
        throw authErr
      }
    }

    if (!response.ok) {
      let detail = `Request failed (${response.status}).`
      try {
        const errBody = await response.json()
        if (errBody?.detail) {
          detail = Array.isArray(errBody.detail)
            ? errBody.detail.join(' ')
            : String(errBody.detail)
        }
      } catch {
        // ignore non-JSON error body
      }
      const err = new Error(detail)
      err.status = response.status
      throw err
    }

    if (response.status === 204) {
      return null
    }
    return response.json()
  }

  async function importYouTubeLessons({
    ownerUserId,
    courseId,
    url,
    isOnline = true,
    coursesRepo,
    lessonsRepo,
  }) {
    if (!isOnline) {
      throw new Error(
        'YouTube import requires an internet connection. Previously imported lessons remain available offline.'
      )
    }

    const course = coursesRepo.getCourse(ownerUserId, courseId)
    if (!course.server_id) {
      throw new Error(
        'This course has not been synced to the server yet. Please sync online before importing YouTube lessons.'
      )
    }

    let result
    try {
      result = await request('/integrations/youtube/import/', {
        method: 'POST',
        body: {
          course_id: course.server_id,
          url: url || course.course_url,
        },
      })
    } catch (err) {
      if (err?.isOffline) {
        throw new Error(
          'YouTube import requires an internet connection. Previously imported lessons remain available offline.'
        )
      }
      throw err
    }

    const synced = lessonsRepo.upsertImportedLessons(
      ownerUserId,
      courseId,
      result.lessons || []
    )

    return {
      imported_count: result.imported_count || 0,
      course: synced.course,
      lessons: synced.lessons,
    }
  }

  return { request, importYouTubeLessons }
}

module.exports = { createApiClient }
