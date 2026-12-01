function createApiClient({ authStorage, fetchImpl = fetch }) {
  async function request(
    endpoint,
    { method = 'GET', body, params, headers = {}, responseType = 'json' } = {}
  ) {
    const ctx = authStorage.getAuthorizedContext()
    const baseUrl = ctx.apiBaseUrl.replace(/\/+$/, '')
    let url = `${baseUrl}${endpoint.startsWith('/') ? endpoint : `/${endpoint}`}`

    if (params && typeof params === 'object') {
      const searchParams = new URLSearchParams()
      for (const [key, val] of Object.entries(params)) {
        if (val !== undefined && val !== null && val !== '') {
          searchParams.append(key, String(val))
        }
      }
      const qs = searchParams.toString()
      if (qs) {
        url += (url.includes('?') ? '&' : '?') + qs
      }
    }

    const isFormData = typeof FormData !== 'undefined' && body instanceof FormData
    const makeHeaders = (token) => {
      const next = {
        Authorization: `Bearer ${token}`,
        ...headers,
      }
      if (!isFormData && !next['Content-Type']) {
        next['Content-Type'] = 'application/json'
      }
      return next
    }

    const serializedBody =
      body === undefined ? undefined : isFormData ? body : JSON.stringify(body)

    let response
    try {
      response = await fetchImpl(url, {
        method,
        headers: makeHeaders(ctx.access),
        body: serializedBody,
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
            body: serializedBody,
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
        } else if (errBody && typeof errBody === 'object') {
          detail = JSON.stringify({ type: 'validation', errors: errBody })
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
    if (responseType === 'binary') {
      const arrayBuf = await response.arrayBuffer()
      return new Uint8Array(arrayBuf)
    }
    return response.json()
  }

  async function requestMultipart(endpoint, { method = 'POST', fields = {}, file = null } = {}) {
    const formData = new FormData()
    for (const [key, value] of Object.entries(fields || {})) {
      if (value !== undefined && value !== null) {
        formData.append(key, String(value))
      }
    }
    if (file && file.bytes) {
      const blob = new Blob([file.bytes], { type: file.type || 'application/pdf' })
      formData.append('resume', blob, file.name || 'resume.pdf')
    }
    return request(endpoint, { method, body: formData })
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

  return { request, requestMultipart, importYouTubeLessons }
}

module.exports = { createApiClient }
