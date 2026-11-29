const crypto = require('node:crypto')
const http = require('node:http')

const GOOGLE_AUTH_ENDPOINT = 'https://accounts.google.com/o/oauth2/v2/auth'
const DEFAULT_TIMEOUT_MS = 120000

let activeLoginPromise = null

function base64UrlEncode(buffer) {
  return buffer
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '')
}

function generatePkcePair() {
  const codeVerifier = base64UrlEncode(crypto.randomBytes(32))
  const codeChallenge = base64UrlEncode(
    crypto.createHash('sha256').update(codeVerifier).digest()
  )
  const state = base64UrlEncode(crypto.randomBytes(24))
  const nonce = base64UrlEncode(crypto.randomBytes(24))

  return {
    codeVerifier,
    codeChallenge,
    state,
    nonce,
  }
}

function buildHtmlResponse({ title, message, success }) {
  const accent = success ? '#16a34a' : '#dc2626'
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>${title}</title>
  <style>
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      background: #0f172a;
      color: #f8fafc;
      display: flex;
      align-items: center;
      justify-content: center;
      min-height: 100vh;
      margin: 0;
    }
    .card {
      background: #1e293b;
      border: 1px solid #334155;
      border-radius: 12px;
      padding: 32px;
      max-width: 420px;
      text-align: center;
      box-shadow: 0 20px 25px -5px rgba(0, 0, 0, 0.3);
    }
    .badge {
      display: inline-block;
      width: 12px;
      height: 12px;
      border-radius: 9999px;
      background: ${accent};
      margin-bottom: 12px;
    }
    h1 {
      font-size: 20px;
      margin: 0 0 10px;
    }
    p {
      font-size: 14px;
      color: #cbd5e1;
      margin: 0;
      line-height: 1.5;
    }
  </style>
</head>
<body>
  <div class="card">
    <div class="badge"></div>
    <h1>${title}</h1>
    <p>${message}</p>
  </div>
</body>
</html>`
}

function createLoopbackServer({ expectedState, timeoutMs = DEFAULT_TIMEOUT_MS }) {
  return new Promise((resolveStart, rejectStart) => {
    let settled = false
    let resolveCallback
    let rejectCallback

    const callbackPromise = new Promise((resolve, reject) => {
      resolveCallback = resolve
      rejectCallback = reject
    })

    const server = http.createServer((req, res) => {
      const requestUrl = new URL(req.url || '/', 'http://127.0.0.1')

      if (requestUrl.pathname === '/favicon.ico') {
        res.writeHead(204)
        res.end()
        return
      }

      if (requestUrl.pathname !== '/callback' && requestUrl.pathname !== '/') {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
        res.end('Not found')
        return
      }

      if (settled) {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
        res.end(
          buildHtmlResponse({
            title: 'Request Already Handled',
            message: 'You can close this browser tab and return to ProTracker.',
            success: true,
          })
        )
        return
      }

      const returnedState = requestUrl.searchParams.get('state') || ''
      const errorParam = requestUrl.searchParams.get('error') || ''
      const errorDescription = requestUrl.searchParams.get('error_description') || ''
      const code = requestUrl.searchParams.get('code') || ''

      if (!returnedState || returnedState !== expectedState) {
        settled = true
        clearTimeout(timer)
        res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' })
        res.end(
          buildHtmlResponse({
            title: 'Authentication Rejected',
            message: 'Invalid OAuth state parameter. Please return to ProTracker and try again.',
            success: false,
          })
        )
        cleanup()
        rejectCallback(new Error('Invalid OAuth state parameter.'))
        return
      }

      if (errorParam) {
        settled = true
        clearTimeout(timer)
        const isCancelled = errorParam === 'access_denied'
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
        res.end(
          buildHtmlResponse({
            title: isCancelled ? 'Sign-In Cancelled' : 'Sign-In Failed',
            message: isCancelled
              ? 'Google sign-in was cancelled. You can close this tab and return to ProTracker.'
              : errorDescription || 'Google sign-in could not be completed.',
            success: false,
          })
        )
        cleanup()
        const err = new Error(
          isCancelled
            ? 'Google sign-in was cancelled.'
            : errorDescription || `Google sign-in failed (${errorParam}).`
        )
        err.code = isCancelled ? 'OAUTH_CANCELLED' : 'OAUTH_ERROR'
        rejectCallback(err)
        return
      }

      if (!code) {
        settled = true
        clearTimeout(timer)
        res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' })
        res.end(
          buildHtmlResponse({
            title: 'Missing Authorization Code',
            message: 'Google did not return an authorization code. Please try again in ProTracker.',
            success: false,
          })
        )
        cleanup()
        rejectCallback(new Error('Google did not return an authorization code.'))
        return
      }

      settled = true
      clearTimeout(timer)
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
      res.end(
        buildHtmlResponse({
          title: 'Sign-In Complete',
          message: 'You are signed in to ProTracker. You can close this tab and return to the app.',
          success: true,
        })
      )
      cleanup()
      resolveCallback({ code })
    })

    function cleanup() {
      server.close(() => {})
    }

    const timer = setTimeout(() => {
      if (settled) return
      settled = true
      cleanup()
      const err = new Error('Google sign-in timed out. Please try again.')
      err.code = 'OAUTH_TIMEOUT'
      rejectCallback(err)
    }, timeoutMs)

    if (typeof timer.unref === 'function') {
      timer.unref()
    }

    server.on('error', (err) => {
      clearTimeout(timer)
      if (!settled) {
        settled = true
        rejectStart(err)
        rejectCallback(err)
      }
    })

    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      const port = typeof address === 'object' && address ? address.port : null
      if (!port) {
        clearTimeout(timer)
        cleanup()
        rejectStart(new Error('Failed to bind local OAuth callback server.'))
        return
      }

      resolveStart({
        redirectUri: `http://127.0.0.1:${port}/callback`,
        waitForCode: () => callbackPromise,
        close: () => {
          clearTimeout(timer)
          if (!settled) {
            settled = true
          }
          cleanup()
        },
      })
    })
  })
}

function buildGoogleAuthUrl({ clientId, redirectUri, codeChallenge, state, nonce }) {
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    scope: 'openid email profile',
    code_challenge: codeChallenge,
    code_challenge_method: 'S256',
    state,
    nonce,
    access_type: 'offline',
    prompt: 'select_account',
  })
  return `${GOOGLE_AUTH_ENDPOINT}?${params.toString()}`
}

async function runDesktopGoogleLogin({
  clientId,
  apiBaseUrl,
  openExternal,
  authStorage,
  syncEngine = null,
  isOnlineFn = null,
  fetchImpl = globalThis.fetch,
  timeoutMs = DEFAULT_TIMEOUT_MS,
}) {
  if (typeof isOnlineFn === 'function' && !isOnlineFn()) {
    throw new Error('Google sign-in requires an internet connection.')
  }

  const trimmedClientId = String(clientId || '').trim()
  if (!trimmedClientId) {
    throw new Error(
      'Google desktop client ID is not configured (VITE_GOOGLE_DESKTOP_CLIENT_ID).'
    )
  }

  const normalizedBaseUrl = String(apiBaseUrl || '').trim().replace(/\/+$/, '')
  if (!normalizedBaseUrl) {
    throw new Error('Backend API URL is not configured.')
  }

  if (typeof openExternal !== 'function') {
    throw new Error('External browser launcher is unavailable.')
  }

  if (typeof fetchImpl !== 'function') {
    throw new Error('HTTP client is unavailable for Google token exchange.')
  }

  const { codeVerifier, codeChallenge, state, nonce } = generatePkcePair()
  const loopback = await createLoopbackServer({ expectedState: state, timeoutMs })

  try {
    const authUrl = buildGoogleAuthUrl({
      clientId: trimmedClientId,
      redirectUri: loopback.redirectUri,
      codeChallenge,
      state,
      nonce,
    })

    const codePromise = loopback.waitForCode()
    // Prevent premature unhandled rejection if callback arrives before openExternal resolves
    codePromise.catch(() => {})
    await openExternal(authUrl)
    const { code } = await codePromise

    let response
    try {
      response = await fetchImpl(`${normalizedBaseUrl}/auth/google/desktop/`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          code,
          code_verifier: codeVerifier,
          redirect_uri: loopback.redirectUri,
          nonce,
        }),
      })
    } catch {
      throw new Error('Could not reach ProTracker authentication server. Check your internet connection.')
    }

    let data = null
    try {
      data = await response.json()
    } catch {
      data = null
    }

    if (!response.ok) {
      const detail =
        data?.detail ||
        data?.non_field_errors?.[0] ||
        `Google authentication failed (${response.status}).`
      throw new Error(detail)
    }

    if (!data?.access || !data?.refresh || !data?.user) {
      throw new Error('Authentication server returned an incomplete session.')
    }

    const saved = authStorage.saveSession({
      user: data.user,
      access: data.access,
      refresh: data.refresh,
      apiBaseUrl: normalizedBaseUrl,
    })

    const activeUserId = authStorage.getActiveUserLocalId()
    if (syncEngine && activeUserId) {
      Promise.resolve(syncEngine.syncNow(activeUserId)).catch(() => {})
    }

    return {
      authenticated: true,
      user: saved.user || data.user,
    }
  } finally {
    loopback.close()
  }
}

function startDesktopGoogleLogin(options) {
  if (activeLoginPromise) {
    return Promise.reject(
      new Error('Google sign-in is already in progress in your browser.')
    )
  }

  const promise = runDesktopGoogleLogin(options).finally(() => {
    if (activeLoginPromise === promise) {
      activeLoginPromise = null
    }
  })

  activeLoginPromise = promise
  return promise
}

module.exports = {
  generatePkcePair,
  createLoopbackServer,
  buildGoogleAuthUrl,
  startDesktopGoogleLogin,
}
