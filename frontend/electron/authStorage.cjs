const crypto = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')

function createAuthStorage({ app, safeStorage, database, fetchImpl = fetch }) {
  const authFilePath = path.join(app.getPath('userData'), 'auth.enc')

  function assertEncryptionAvailable() {
    if (!safeStorage || !safeStorage.isEncryptionAvailable()) {
      throw new Error(
        'Secure credential encryption (safeStorage) is unavailable on this system.'
      )
    }
  }

  function readEncryptedPayload() {
    if (!fs.existsSync(authFilePath)) {
      return null
    }
    assertEncryptionAvailable()
    const encryptedBuffer = fs.readFileSync(authFilePath)
    const decrypted = safeStorage.decryptString(encryptedBuffer)
    return JSON.parse(decrypted)
  }

  function writeEncryptedPayload(payload) {
    assertEncryptionAvailable()
    fs.mkdirSync(path.dirname(authFilePath), { recursive: true })
    const encryptedBuffer = safeStorage.encryptString(JSON.stringify(payload))
    fs.writeFileSync(authFilePath, encryptedBuffer)
  }

  function clearEncryptedPayload() {
    if (fs.existsSync(authFilePath)) {
      fs.unlinkSync(authFilePath)
    }
  }

  function upsertLocalUser(user) {
    if (!user || typeof user.id === 'undefined' || !user.username) {
      throw new Error('Valid user profile is required.')
    }

    const existing = database
      .prepare('SELECT local_id FROM users WHERE server_id = ?')
      .get(user.id)

    const displayName =
      [user.first_name, user.last_name].filter(Boolean).join(' ') ||
      user.username
    const email = (user.email || '').trim()
    const profileJson = JSON.stringify(user)

    if (existing) {
      database
        .prepare(
          `UPDATE users
           SET email = ?,
               display_name = ?,
               profile_json = ?,
               last_authenticated_at = datetime('now'),
               updated_at = datetime('now')
           WHERE local_id = ?`
        )
        .run(email, displayName, profileJson, existing.local_id)
      return existing.local_id
    }

    const localId = crypto.randomUUID()
    database
      .prepare(
        `INSERT INTO users (
           local_id, server_id, email, display_name, profile_json, last_authenticated_at
         ) VALUES (?, ?, ?, ?, ?, datetime('now'))`
      )
      .run(localId, user.id, email, displayName, profileJson)

    return localId
  }

  function getCachedUserByLocalId(localId) {
    const row = database
      .prepare('SELECT * FROM users WHERE local_id = ?')
      .get(localId)
    if (!row) return null
    try {
      return JSON.parse(row.profile_json)
    } catch {
      return {
        id: row.server_id,
        username: row.display_name || row.email,
        email: row.email,
        first_name: '',
        last_name: '',
      }
    }
  }

  function saveSession({ user, access, refresh, apiBaseUrl }) {
    if (!access || !refresh) {
      throw new Error('Access and refresh tokens are required.')
    }
    if (!apiBaseUrl || typeof apiBaseUrl !== 'string') {
      throw new Error('API base URL is required.')
    }
    assertEncryptionAvailable()

    const saveTx = database.transaction(() => {
      const userLocalId = upsertLocalUser(user)
      writeEncryptedPayload({
        access,
        refresh,
        userLocalId,
        apiBaseUrl: apiBaseUrl.replace(/\/+$/, ''),
      })
      return { userLocalId, user }
    })

    const result = saveTx()
    return {
      authenticated: true,
      user: result.user,
    }
  }

  function getSession() {
    const payload = readEncryptedPayload()
    if (!payload || !payload.userLocalId) {
      return null
    }
    const user = getCachedUserByLocalId(payload.userLocalId)
    if (!user) {
      return null
    }
    return {
      authenticated: true,
      user,
    }
  }

  function getActiveUserLocalId() {
    const payload = readEncryptedPayload()
    if (!payload || !payload.userLocalId) {
      throw new Error('Not authenticated.')
    }
    const row = database
      .prepare('SELECT local_id FROM users WHERE local_id = ?')
      .get(payload.userLocalId)
    if (!row) {
      throw new Error('Authenticated local user not found.')
    }
    return row.local_id
  }

  async function validateSession() {
    const payload = readEncryptedPayload()
    if (!payload || !payload.userLocalId || !payload.access) {
      return { status: 'unauthenticated', user: null }
    }

    const cachedUser = getCachedUserByLocalId(payload.userLocalId)
    if (!cachedUser) {
      clearEncryptedPayload()
      return { status: 'unauthenticated', user: null }
    }

    const baseUrl = (payload.apiBaseUrl || '').replace(/\/+$/, '')
    if (!baseUrl) {
      return { status: 'offline', user: cachedUser }
    }

    try {
      const meResponse = await fetchImpl(`${baseUrl}/auth/me/`, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${payload.access}`,
          'Content-Type': 'application/json',
        },
      })

      if (meResponse.ok) {
        const freshUser = await meResponse.json()
        upsertLocalUser(freshUser)
        return { status: 'valid', user: freshUser }
      }

      if (meResponse.status === 401 && payload.refresh) {
        const refreshResponse = await fetchImpl(`${baseUrl}/auth/refresh/`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refresh: payload.refresh }),
        })

        if (refreshResponse.ok) {
          const refreshData = await refreshResponse.json()
          const nextAccess = refreshData.access
          const nextRefresh = refreshData.refresh || payload.refresh
          writeEncryptedPayload({
            ...payload,
            access: nextAccess,
            refresh: nextRefresh,
          })

          const retryMe = await fetchImpl(`${baseUrl}/auth/me/`, {
            method: 'GET',
            headers: {
              Authorization: `Bearer ${nextAccess}`,
              'Content-Type': 'application/json',
            },
          })

          if (retryMe.ok) {
            const freshUser = await retryMe.json()
            upsertLocalUser(freshUser)
            return { status: 'refreshed', user: freshUser }
          }

          if (retryMe.status === 401 || retryMe.status === 403) {
            clearEncryptedPayload()
            return { status: 'revoked', user: null }
          }

          return { status: 'offline', user: cachedUser }
        }

        if (refreshResponse.status === 401 || refreshResponse.status === 403) {
          clearEncryptedPayload()
          return { status: 'revoked', user: null }
        }

        return { status: 'offline', user: cachedUser }
      }

      if (meResponse.status === 401 || meResponse.status === 403) {
        clearEncryptedPayload()
        return { status: 'revoked', user: null }
      }

      // Temporary server error (e.g. 5xx) should not wipe valid offline session
      return { status: 'offline', user: cachedUser }
    } catch {
      // Network error / offline: keep encrypted credentials and cached user
      return { status: 'offline', user: cachedUser }
    }
  }

  function logout() {
    clearEncryptedPayload()
    return true
  }

  // Internal main-process-only helper for apiClient.cjs (never exposed via preload)
  function getAuthorizedContext() {
    const payload = readEncryptedPayload()
    if (!payload || !payload.access || !payload.apiBaseUrl) {
      throw new Error('Not authenticated.')
    }
    return payload
  }

  function updateEncryptedTokens({ access, refresh }) {
    const payload = readEncryptedPayload()
    if (!payload) {
      throw new Error('No active session to update.')
    }
    writeEncryptedPayload({
      ...payload,
      access: access || payload.access,
      refresh: refresh || payload.refresh,
    })
  }

  return {
    saveSession,
    getSession,
    getActiveUserLocalId,
    validateSession,
    logout,
    getAuthorizedContext,
    updateEncryptedTokens,
  }
}

module.exports = { createAuthStorage }
