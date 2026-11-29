const test = require('node:test')
const assert = require('node:assert/strict')
const crypto = require('node:crypto')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const http = require('node:http')

const { openDatabase } = require('../database.cjs')
const { createAuthStorage } = require('../authStorage.cjs')
const {
  generatePkcePair,
  startDesktopGoogleLogin,
} = require('../googleOAuthDesktop.cjs')

function createMockSafeStorage() {
  return {
    isEncryptionAvailable: () => true,
    encryptString: (text) => Buffer.from(`enc:${text}`, 'utf8'),
    decryptString: (buf) => {
      const str = buf.toString('utf8')
      if (!str.startsWith('enc:')) throw new Error('Invalid cipher')
      return str.slice(4)
    },
  }
}

function createTempContext() {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'protracker-step5-'))
  const dbPath = path.join(tmpDir, 'protracker.sqlite')
  const database = openDatabase(dbPath)
  const safeStorage = createMockSafeStorage()
  const authStorage = createAuthStorage({
    app: { getPath: () => tmpDir },
    safeStorage,
    database,
  })
  return {
    tmpDir,
    database,
    authStorage,
    cleanup: () => {
      database.close()
      fs.rmSync(tmpDir, { recursive: true, force: true })
    },
  }
}

function sendCallbackRequest(urlString) {
  return new Promise((resolve, reject) => {
    http
      .get(urlString, (res) => {
        let body = ''
        res.on('data', (chunk) => {
          body += chunk
        })
        res.on('end', () => resolve({ statusCode: res.statusCode, body }))
      })
      .on('error', reject)
  })
}

test('generatePkcePair produces valid S256 code_challenge, state, and nonce', () => {
  const pair = generatePkcePair()
  assert.ok(pair.codeVerifier.length >= 43)
  assert.ok(pair.state.length >= 24)
  assert.ok(pair.nonce.length >= 24)

  const expectedChallenge = crypto
    .createHash('sha256')
    .update(pair.codeVerifier)
    .digest('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '')
  assert.equal(pair.codeChallenge, expectedChallenge)
})

test('Desktop Google OAuth PKCE flow succeeds, persists encrypted session, and survives offline restart', async () => {
  const ctx = createTempContext()
  let capturedAuthUrl = null
  let capturedExchangeBody = null
  let syncCalledForUser = null

  const mockFetch = async (url, init) => {
    assert.equal(url, 'https://protracker-4aga.onrender.com/api/auth/google/desktop/')
    assert.equal(init.method, 'POST')
    capturedExchangeBody = JSON.parse(init.body)
    return {
      ok: true,
      status: 200,
      json: async () => ({
        access: 'jwt-access-token',
        refresh: 'jwt-refresh-token',
        user: {
          id: 42,
          username: 'desktop_user',
          email: 'desktop@example.com',
          first_name: 'Desktop',
          last_name: 'User',
        },
      }),
    }
  }

  try {
    const result = await startDesktopGoogleLogin({
      clientId: 'desktop-client-id.apps.googleusercontent.com',
      apiBaseUrl: 'https://protracker-4aga.onrender.com/api',
      openExternal: async (authUrl) => {
        capturedAuthUrl = new URL(authUrl)
        const redirectUri = capturedAuthUrl.searchParams.get('redirect_uri')
        const state = capturedAuthUrl.searchParams.get('state')
        assert.match(redirectUri, /^http:\/\/127\.0\.0\.1:\d+\/callback$/)
        assert.equal(capturedAuthUrl.searchParams.get('code_challenge_method'), 'S256')
        assert.equal(capturedAuthUrl.searchParams.get('response_type'), 'code')

        const cbRes = await sendCallbackRequest(
          `${redirectUri}?code=google-auth-code-123&state=${encodeURIComponent(state)}`
        )
        assert.equal(cbRes.statusCode, 200)
      },
      authStorage: ctx.authStorage,
      syncEngine: {
        syncNow: async (ownerUserId) => {
          syncCalledForUser = ownerUserId
        },
      },
      isOnlineFn: () => true,
      fetchImpl: mockFetch,
    })

    assert.equal(result.authenticated, true)
    assert.equal(result.user.email, 'desktop@example.com')
    assert.equal(result.access, undefined)
    assert.equal(result.refresh, undefined)
    assert.equal(result.codeVerifier, undefined)

    assert.equal(capturedExchangeBody.code, 'google-auth-code-123')
    assert.ok(capturedExchangeBody.code_verifier)
    assert.equal(
      capturedExchangeBody.nonce,
      capturedAuthUrl.searchParams.get('nonce')
    )
    assert.ok(syncCalledForUser)

    // Simulate app restart offline: session restored from safeStorage
    const restored = ctx.authStorage.getSession()
    assert.equal(restored.authenticated, true)
    assert.equal(restored.user.username, 'desktop_user')
  } finally {
    ctx.cleanup()
  }
})

test('Desktop Google OAuth handles user cancellation cleanly', async () => {
  const ctx = createTempContext()
  try {
    await assert.rejects(
      () =>
        startDesktopGoogleLogin({
          clientId: 'desktop-client-id.apps.googleusercontent.com',
          apiBaseUrl: 'https://protracker-4aga.onrender.com/api',
          openExternal: async (authUrl) => {
            const parsed = new URL(authUrl)
            const redirectUri = parsed.searchParams.get('redirect_uri')
            const state = parsed.searchParams.get('state')
            await sendCallbackRequest(
              `${redirectUri}?error=access_denied&state=${encodeURIComponent(state)}`
            )
          },
          authStorage: ctx.authStorage,
          isOnlineFn: () => true,
          fetchImpl: async () => {
            throw new Error('Should not call backend on cancellation')
          },
        }),
      /cancelled/i
    )
  } finally {
    ctx.cleanup()
  }
})

test('Desktop Google OAuth rejects invalid state parameter', async () => {
  const ctx = createTempContext()
  try {
    await assert.rejects(
      () =>
        startDesktopGoogleLogin({
          clientId: 'desktop-client-id.apps.googleusercontent.com',
          apiBaseUrl: 'https://protracker-4aga.onrender.com/api',
          openExternal: async (authUrl) => {
            const parsed = new URL(authUrl)
            const redirectUri = parsed.searchParams.get('redirect_uri')
            const cbRes = await sendCallbackRequest(
              `${redirectUri}?code=abc&state=tampered-state`
            )
            assert.equal(cbRes.statusCode, 400)
          },
          authStorage: ctx.authStorage,
          isOnlineFn: () => true,
          fetchImpl: async () => {
            throw new Error('Should not call backend on state mismatch')
          },
        }),
      /Invalid OAuth state/i
    )
  } finally {
    ctx.cleanup()
  }
})

test('Desktop Google OAuth blocks duplicate concurrent login attempts', async () => {
  const ctx = createTempContext()
  let releaseCallback
  const waitGate = new Promise((resolve) => {
    releaseCallback = resolve
  })

  try {
    const firstPromise = startDesktopGoogleLogin({
      clientId: 'desktop-client-id.apps.googleusercontent.com',
      apiBaseUrl: 'https://protracker-4aga.onrender.com/api',
      openExternal: async (authUrl) => {
        const parsed = new URL(authUrl)
        const redirectUri = parsed.searchParams.get('redirect_uri')
        const state = parsed.searchParams.get('state')
        await waitGate
        await sendCallbackRequest(
          `${redirectUri}?error=access_denied&state=${encodeURIComponent(state)}`
        )
      },
      authStorage: ctx.authStorage,
      isOnlineFn: () => true,
      fetchImpl: async () => ({ ok: false, status: 500, json: async () => ({}) }),
    })

    await assert.rejects(
      () =>
        startDesktopGoogleLogin({
          clientId: 'desktop-client-id.apps.googleusercontent.com',
          apiBaseUrl: 'https://protracker-4aga.onrender.com/api',
          openExternal: async () => {},
          authStorage: ctx.authStorage,
          isOnlineFn: () => true,
        }),
      /already in progress/i
    )

    releaseCallback()
    await assert.rejects(() => firstPromise, /cancelled/i)
  } finally {
    ctx.cleanup()
  }
})

test('Desktop Google OAuth fails cleanly when offline or network is interrupted', async () => {
  const ctx = createTempContext()
  try {
    await assert.rejects(
      () =>
        startDesktopGoogleLogin({
          clientId: 'desktop-client-id.apps.googleusercontent.com',
          apiBaseUrl: 'https://protracker-4aga.onrender.com/api',
          openExternal: async () => {},
          authStorage: ctx.authStorage,
          isOnlineFn: () => false,
        }),
      /requires an internet connection/i
    )

    await assert.rejects(
      () =>
        startDesktopGoogleLogin({
          clientId: 'desktop-client-id.apps.googleusercontent.com',
          apiBaseUrl: 'https://protracker-4aga.onrender.com/api',
          openExternal: async (authUrl) => {
            const parsed = new URL(authUrl)
            const redirectUri = parsed.searchParams.get('redirect_uri')
            const state = parsed.searchParams.get('state')
            await sendCallbackRequest(
              `${redirectUri}?code=code-123&state=${encodeURIComponent(state)}`
            )
          },
          authStorage: ctx.authStorage,
          isOnlineFn: () => true,
          fetchImpl: async () => {
            throw new Error('ECONNRESET')
          },
        }),
      /Could not reach ProTracker authentication server/i
    )
  } finally {
    ctx.cleanup()
  }
})
