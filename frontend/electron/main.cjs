const { app, BrowserWindow, dialog, ipcMain, net, safeStorage, session, shell, Menu } = require('electron')
const { execFile, spawn } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')
const { openDatabase } = require('./database.cjs')
const { createAuthStorage } = require('./authStorage.cjs')
const { createApiClient } = require('./apiClient.cjs')
const { createCoursesRepository } = require('./repositories/coursesRepo.cjs')
const { createLessonsRepository } = require('./repositories/lessonsRepo.cjs')
const { createGoalsRepository } = require('./repositories/goalsRepo.cjs')
const { createLearningSessionsRepository } = require('./repositories/learningSessionsRepo.cjs')
const { createProgressRepository } = require('./repositories/progressRepo.cjs')
const { createDashboardRepository } = require('./repositories/dashboardRepo.cjs')
const { createSyncEngine } = require('./sync/syncEngine.cjs')
const { startDesktopGoogleLogin } = require('./googleOAuthDesktop.cjs')

let mainWindow = null
let database = null
let authStorage = null
let apiClient = null
let coursesRepo = null
let lessonsRepo = null
let goalsRepo = null
let sessionsRepo = null
let progressRepo = null
let dashboardRepo = null
let syncEngine = null
let syncTimer = null

function requireInitialized() {
  if (
    !database ||
    database.open === false ||
    !authStorage ||
    !apiClient ||
    !coursesRepo ||
    !lessonsRepo ||
    !goalsRepo ||
    !sessionsRepo ||
    !progressRepo ||
    !dashboardRepo ||
    !syncEngine
  ) {
    throw new Error('Local database is not available')
  }
}

function wrapRepoCall(fn) {
  return (...args) => {
    requireInitialized()
    try {
      return fn(...args)
    } catch (err) {
      if (err && err.validationErrors) {
        const serialized = new Error(
          JSON.stringify({
            type: 'validation',
            errors: err.validationErrors,
          })
        )
        throw serialized
      }
      throw err
    }
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 900,
    minHeight: 650,
    show: false,
    backgroundColor: '#ffffff',
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: '#090909',
      symbolColor: '#ffffff',
      height: 32,
    },
  })

  mainWindow.once('ready-to-show', () => {
    mainWindow.show()
  })

  mainWindow.on('closed', () => {
    mainWindow = null
  })

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    let parsedUrl

    try {
      parsedUrl = new URL(url)
    } catch {
      return { action: 'deny' }
    }

    if (parsedUrl.protocol === 'https:' || parsedUrl.protocol === 'http:') {
      shell.openExternal(url)
    }

    return { action: 'deny' }
  })

  if (app.isPackaged) {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'index.html'))
  } else {
    mainWindow.loadURL('http://127.0.0.1:5173')
  }
}

ipcMain.handle('app:get-info', () => ({
  platform: process.platform,
  version: app.getVersion(),
}))

ipcMain.handle('app:open-external', async (_event, url) => {
  if (
    typeof url !== 'string' ||
    (!url.startsWith('https://') &&
      !url.startsWith('http://') &&
      !url.startsWith('vscode://'))
  ) {
    throw new Error('Unsupported URL protocol')
  }

  await shell.openExternal(url)
  return true
})

function compareSemver(a, b) {
  const parse = (v) =>
    String(v || '0')
      .trim()
      .replace(/^v/i, '')
      .split('-')[0]
      .split('.')
      .map((n) => parseInt(n, 10) || 0)

  const partsA = parse(a)
  const partsB = parse(b)
  const len = Math.max(partsA.length, partsB.length, 3)
  for (let i = 0; i < len; i += 1) {
    const numA = partsA[i] || 0
    const numB = partsB[i] || 0
    if (numA > numB) return 1
    if (numA < numB) return -1
  }
  return 0
}

ipcMain.handle('app:check-for-updates', async () => {
  const currentVersion = app.getVersion()
  if (!net.isOnline()) {
    return { updateAvailable: false, currentVersion, offline: true }
  }

  try {
    const response = await fetch(
      'https://api.github.com/repos/ranjitachari5/ProTracker/releases/latest',
      {
        headers: {
          Accept: 'application/vnd.github+json',
          'User-Agent': 'ProTracker-Desktop',
        },
        signal: AbortSignal.timeout(8000),
      }
    )
    if (!response.ok) {
      return { updateAvailable: false, currentVersion }
    }
    const release = await response.json()
    const latestVersion = String(release?.tag_name || '')
      .trim()
      .replace(/^v/i, '')
    if (!latestVersion) {
      return { updateAvailable: false, currentVersion }
    }

    return {
      updateAvailable: compareSemver(latestVersion, currentVersion) > 0,
      currentVersion,
      latestVersion,
      releaseName: release?.name || `v${latestVersion}`,
      releaseUrl:
        release?.html_url ||
        'https://github.com/ranjitachari5/ProTracker/releases/latest',
    }
  } catch {
    return { updateAvailable: false, currentVersion }
  }
})

ipcMain.handle('database:get-status', () => {
  if (!database || database.open === false) {
    throw new Error('Local database is not available')
  }

  return {
    ready: true,
    schemaVersion: database.pragma('user_version', { simple: true }),
    tableCount: database.prepare(
      "SELECT COUNT(*) AS count FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'"
    ).get().count,
  }
})

// Auth IPC handlers (tokens stay in main process, encrypted via safeStorage)
ipcMain.handle('auth:save-session', (_event, payload) => {
  requireInitialized()
  const saved = authStorage.saveSession(payload)
  // Trigger initial server pull/sync in background after online login
  if (saved?.authenticated && net.isOnline()) {
    try {
      const ownerUserId = authStorage.getActiveUserLocalId()
      syncEngine.syncNow(ownerUserId).catch(() => {})
    } catch {
      // ignore if user resolution fails
    }
  }
  return saved
})

ipcMain.handle('auth:get-session', () => {
  requireInitialized()
  return authStorage.getSession()
})

ipcMain.handle('auth:validate-session', async () => {
  requireInitialized()
  return authStorage.validateSession()
})

ipcMain.handle('auth:logout', () => {
  requireInitialized()
  return authStorage.logout()
})

ipcMain.handle('auth:accept-consent', async () => {
  requireInitialized()
  return apiClient.request('/auth/consent/', {
    method: 'POST',
    body: { terms_accepted: true, privacy_accepted: true },
  })
})

ipcMain.handle('auth:google-desktop-login', async (_event, payload = {}) => {
  requireInitialized()
  return startDesktopGoogleLogin({
    clientId:
      process.env.GOOGLE_DESKTOP_CLIENT_ID ||
      process.env.VITE_GOOGLE_DESKTOP_CLIENT_ID ||
      payload.clientId,
    apiBaseUrl: payload.apiBaseUrl || process.env.VITE_API_BASE_URL || 'https://protracker-4aga.onrender.com/api',
    openExternal: (url) => shell.openExternal(url),
    authStorage,
    syncEngine,
    isOnlineFn: () => net.isOnline(),
  })
})

ipcMain.handle('projects:pick-directory', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ['openDirectory'],
  })
  if (result.canceled || !result.filePaths?.length) {
    return { canceled: true, path: '' }
  }
  const selectedPath = result.filePaths[0]
  let remoteUrl = ''
  try {
    const gitConfigPath = path.join(selectedPath, '.git', 'config')
    if (fs.existsSync(gitConfigPath)) {
      const content = fs.readFileSync(gitConfigPath, 'utf8')
      const match = content.match(/\[remote\s+"origin"\][\s\S]*?url\s*=\s*(.+)/)
      if (match?.[1]) {
        const raw = match[1].trim()
        if (raw.startsWith('git@github.com:')) {
          remoteUrl = `https://github.com/${raw.slice('git@github.com:'.length).replace(/\.git$/, '')}`
        } else if (raw.startsWith('https://github.com/') || raw.startsWith('http://github.com/')) {
          remoteUrl = raw.replace(/\.git$/, '')
        }
      }
    }
  } catch {
    remoteUrl = ''
  }
  return { canceled: false, path: selectedPath, remoteUrl }
})

ipcMain.handle('projects:open-in-vscode', async (_event, localPath) => {
  const target = String(localPath || '').trim()
  if (!target || !fs.existsSync(target) || !fs.statSync(target).isDirectory()) {
    throw new Error('Selected project directory does not exist on this computer.')
  }

  return new Promise((resolve, reject) => {
    const command = process.platform === 'win32' ? 'code.cmd' : 'code'
    const child = spawn(command, [target], {
      detached: true,
      stdio: 'ignore',
      shell: process.platform === 'win32',
    })
    child.on('error', () => {
      const fileUri = `vscode://file/${encodeURI(target.replace(/\\/g, '/'))}`
      shell.openExternal(fileUri).then(() => resolve({ ok: true })).catch(() => {
        reject(new Error('Could not launch VS Code. Make sure VS Code is installed.'))
      })
    })
    child.unref()
    resolve({ ok: true })
  })
})

ipcMain.handle('projects:init-git-repo', async (_event, localPath) => {
  const target = String(localPath || '').trim()
  if (!target || !fs.existsSync(target) || !fs.statSync(target).isDirectory()) {
    throw new Error('Selected project directory does not exist on this computer.')
  }
  if (fs.existsSync(path.join(target, '.git'))) {
    return { initialized: false, message: 'Git repository already exists in this folder.' }
  }
  return new Promise((resolve, reject) => {
    execFile('git', ['init'], { cwd: target }, (err) => {
      if (err) {
        reject(new Error('Failed to run git init. Ensure Git is installed on this computer.'))
        return
      }
      resolve({ initialized: true, message: 'Initialized empty Git repository.' })
    })
  })
})

// Projects API proxy (main-process JWT + refresh)
ipcMain.handle('projects:list', async (_event, params) => {
  requireInitialized()
  return apiClient.request('/projects/', { method: 'GET', params })
})

ipcMain.handle('projects:get', async (_event, id) => {
  requireInitialized()
  return apiClient.request(`/projects/${id}/`, { method: 'GET' })
})

ipcMain.handle('projects:create', async (_event, data) => {
  requireInitialized()
  return apiClient.request('/projects/', { method: 'POST', body: data })
})

ipcMain.handle('projects:patch', async (_event, id, data) => {
  requireInitialized()
  return apiClient.request(`/projects/${id}/`, { method: 'PATCH', body: data })
})

ipcMain.handle('projects:delete', async (_event, id) => {
  requireInitialized()
  return apiClient.request(`/projects/${id}/`, { method: 'DELETE' })
})

ipcMain.handle('projects:detect-technologies', async (_event, githubUrl) => {
  requireInitialized()
  return apiClient.request('/projects/detect-technologies/', {
    method: 'POST',
    body: { github_url: githubUrl },
  })
})

// Internships API proxy (main-process JWT + refresh; PDFs stored locally only)
function getLocalResumeDir(ownerUserId) {
  const safeUser = String(ownerUserId).replace(/[^A-Za-z0-9_-]/g, '_')
  return path.join(app.getPath('userData'), 'resumes', `user_${safeUser}`)
}

function readResumeManifest(dirPath) {
  const manifestPath = path.join(dirPath, 'manifest.json')
  if (!fs.existsSync(manifestPath)) return {}
  try {
    return JSON.parse(fs.readFileSync(manifestPath, 'utf8')) || {}
  } catch {
    return {}
  }
}

function writeResumeManifest(dirPath, manifest) {
  fs.mkdirSync(dirPath, { recursive: true })
  fs.writeFileSync(path.join(dirPath, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8')
}

ipcMain.handle('internships:list', async (_event, params) => {
  requireInitialized()
  return apiClient.request('/internships/', { method: 'GET', params })
})

ipcMain.handle('internships:get', async (_event, id) => {
  requireInitialized()
  return apiClient.request(`/internships/${id}/`, { method: 'GET' })
})

ipcMain.handle('internships:create', async (_event, payload) => {
  requireInitialized()
  return apiClient.request('/internships/', { method: 'POST', body: payload })
})

ipcMain.handle('internships:patch', async (_event, id, payload) => {
  requireInitialized()
  return apiClient.request(`/internships/${id}/`, { method: 'PATCH', body: payload })
})

ipcMain.handle('internships:delete', async (_event, id) => {
  requireInitialized()
  return apiClient.request(`/internships/${id}/`, { method: 'DELETE' })
})

ipcMain.handle('internships:save-local-resume', async (_event, { internshipId, name, bytes }) => {
  requireInitialized()
  const ownerUserId = authStorage.getActiveUserLocalId()
  const key = String(internshipId || '').trim()
  if (!key) throw new Error('Internship ID is required to save resume.')

  const fileName = path.basename(String(name || 'resume.pdf'))
  if (!fileName.toLowerCase().endsWith('.pdf')) {
    throw new Error('Only PDF files (.pdf) are allowed.')
  }

  const buffer = Buffer.from(bytes || [])
  if (buffer.length > 5 * 1024 * 1024) {
    throw new Error('Resume file size must not exceed 5 MB.')
  }
  if (buffer.subarray(0, 5).toString('ascii') !== '%PDF-') {
    throw new Error('Uploaded file is not a valid PDF document.')
  }

  const dirPath = getLocalResumeDir(ownerUserId)
  fs.mkdirSync(dirPath, { recursive: true })
  const destPath = path.join(dirPath, `${key}.pdf`)
  fs.writeFileSync(destPath, buffer)

  const manifest = readResumeManifest(dirPath)
  manifest[key] = { resume_filename: fileName }
  writeResumeManifest(dirPath, manifest)

  return { has_resume: true, resume_filename: fileName }
})

ipcMain.handle('internships:get-local-resumes', async () => {
  requireInitialized()
  const ownerUserId = authStorage.getActiveUserLocalId()
  const dirPath = getLocalResumeDir(ownerUserId)
  const manifest = readResumeManifest(dirPath)
  const result = {}
  for (const [key, entry] of Object.entries(manifest)) {
    if (fs.existsSync(path.join(dirPath, `${key}.pdf`))) {
      result[key] = {
        has_resume: true,
        resume_filename: entry?.resume_filename || 'resume.pdf',
      }
    }
  }
  return result
})

ipcMain.handle('internships:read-local-resume', async (_event, internshipId) => {
  requireInitialized()
  const ownerUserId = authStorage.getActiveUserLocalId()
  const key = String(internshipId || '').trim()
  const dirPath = getLocalResumeDir(ownerUserId)
  const filePath = path.join(dirPath, `${key}.pdf`)
  if (!fs.existsSync(filePath)) {
    throw new Error('No local resume found for this application.')
  }
  return new Uint8Array(fs.readFileSync(filePath))
})

ipcMain.handle('internships:delete-local-resume', async (_event, internshipId) => {
  requireInitialized()
  const ownerUserId = authStorage.getActiveUserLocalId()
  const key = String(internshipId || '').trim()
  const dirPath = getLocalResumeDir(ownerUserId)
  const filePath = path.join(dirPath, `${key}.pdf`)
  if (fs.existsSync(filePath)) {
    fs.unlinkSync(filePath)
  }
  const manifest = readResumeManifest(dirPath)
  if (manifest[key]) {
    delete manifest[key]
    writeResumeManifest(dirPath, manifest)
  }
  return { deleted: true }
})

// Course IPC handlers (all scoped to authenticated local user)
ipcMain.handle(
  'courses:list',
  wrapRepoCall((_event, params) => {
    const ownerUserId = authStorage.getActiveUserLocalId()
    return coursesRepo.getCourses(ownerUserId, params)
  })
)

ipcMain.handle(
  'courses:list-all',
  wrapRepoCall(() => {
    const ownerUserId = authStorage.getActiveUserLocalId()
    return coursesRepo.getAllCourses(ownerUserId)
  })
)

ipcMain.handle(
  'courses:get',
  wrapRepoCall((_event, id) => {
    const ownerUserId = authStorage.getActiveUserLocalId()
    return coursesRepo.getCourse(ownerUserId, id)
  })
)

ipcMain.handle(
  'courses:create',
  wrapRepoCall((_event, data) => {
    const ownerUserId = authStorage.getActiveUserLocalId()
    return coursesRepo.createCourse(ownerUserId, data)
  })
)

ipcMain.handle(
  'courses:update',
  wrapRepoCall((_event, id, data) => {
    const ownerUserId = authStorage.getActiveUserLocalId()
    return coursesRepo.updateCourse(ownerUserId, id, data)
  })
)

ipcMain.handle(
  'courses:patch',
  wrapRepoCall((_event, id, data) => {
    const ownerUserId = authStorage.getActiveUserLocalId()
    return coursesRepo.patchCourse(ownerUserId, id, data)
  })
)

ipcMain.handle(
  'courses:delete',
  wrapRepoCall((_event, id) => {
    const ownerUserId = authStorage.getActiveUserLocalId()
    return coursesRepo.deleteCourse(ownerUserId, id)
  })
)

// Lesson IPC handlers (all scoped to authenticated local user)
ipcMain.handle(
  'lessons:list',
  wrapRepoCall((_event, courseId) => {
    const ownerUserId = authStorage.getActiveUserLocalId()
    return lessonsRepo.getLessons(ownerUserId, courseId)
  })
)

ipcMain.handle(
  'lessons:add',
  wrapRepoCall((_event, courseId, data) => {
    const ownerUserId = authStorage.getActiveUserLocalId()
    return lessonsRepo.addLesson(ownerUserId, courseId, data)
  })
)

ipcMain.handle(
  'lessons:toggle',
  wrapRepoCall((_event, courseId, lessonId, isCompleted) => {
    const ownerUserId = authStorage.getActiveUserLocalId()
    return lessonsRepo.toggleLesson(ownerUserId, courseId, lessonId, isCompleted)
  })
)

ipcMain.handle(
  'lessons:delete',
  wrapRepoCall((_event, courseId, lessonId) => {
    const ownerUserId = authStorage.getActiveUserLocalId()
    return lessonsRepo.deleteLesson(ownerUserId, courseId, lessonId)
  })
)

// Online-only YouTube import via main-process apiClient
ipcMain.handle('integrations:youtube-import', async (_event, courseId, url) => {
  requireInitialized()
  const ownerUserId = authStorage.getActiveUserLocalId()
  return apiClient.importYouTubeLessons({
    ownerUserId,
    courseId,
    url,
    isOnline: net.isOnline(),
    coursesRepo,
    lessonsRepo,
  })
})

// Goal IPC handlers
ipcMain.handle(
  'goals:list',
  wrapRepoCall((_event, params) => {
    const ownerUserId = authStorage.getActiveUserLocalId()
    return goalsRepo.getGoals(ownerUserId, params)
  })
)

ipcMain.handle(
  'goals:get',
  wrapRepoCall((_event, id) => {
    const ownerUserId = authStorage.getActiveUserLocalId()
    return goalsRepo.getGoal(ownerUserId, id)
  })
)

ipcMain.handle(
  'goals:create',
  wrapRepoCall((_event, data) => {
    const ownerUserId = authStorage.getActiveUserLocalId()
    return goalsRepo.createGoal(ownerUserId, data)
  })
)

ipcMain.handle(
  'goals:update',
  wrapRepoCall((_event, id, data) => {
    const ownerUserId = authStorage.getActiveUserLocalId()
    return goalsRepo.updateGoal(ownerUserId, id, data)
  })
)

ipcMain.handle(
  'goals:patch',
  wrapRepoCall((_event, id, data) => {
    const ownerUserId = authStorage.getActiveUserLocalId()
    return goalsRepo.patchGoal(ownerUserId, id, data)
  })
)

ipcMain.handle(
  'goals:delete',
  wrapRepoCall((_event, id) => {
    const ownerUserId = authStorage.getActiveUserLocalId()
    return goalsRepo.deleteGoal(ownerUserId, id)
  })
)

// Learning Session IPC handlers
ipcMain.handle(
  'sessions:list',
  wrapRepoCall((_event, params) => {
    const ownerUserId = authStorage.getActiveUserLocalId()
    return sessionsRepo.getLearningSessions(ownerUserId, params)
  })
)

ipcMain.handle(
  'sessions:get',
  wrapRepoCall((_event, id) => {
    const ownerUserId = authStorage.getActiveUserLocalId()
    return sessionsRepo.getLearningSession(ownerUserId, id)
  })
)

ipcMain.handle(
  'sessions:create',
  wrapRepoCall((_event, data) => {
    const ownerUserId = authStorage.getActiveUserLocalId()
    return sessionsRepo.createLearningSession(ownerUserId, data)
  })
)

ipcMain.handle(
  'sessions:update',
  wrapRepoCall((_event, id, data) => {
    const ownerUserId = authStorage.getActiveUserLocalId()
    return sessionsRepo.updateLearningSession(ownerUserId, id, data)
  })
)

ipcMain.handle(
  'sessions:patch',
  wrapRepoCall((_event, id, data) => {
    const ownerUserId = authStorage.getActiveUserLocalId()
    return sessionsRepo.patchLearningSession(ownerUserId, id, data)
  })
)

ipcMain.handle(
  'sessions:delete',
  wrapRepoCall((_event, id) => {
    const ownerUserId = authStorage.getActiveUserLocalId()
    return sessionsRepo.deleteLearningSession(ownerUserId, id)
  })
)

// Progress History IPC handlers (read-only)
ipcMain.handle(
  'progress:list',
  wrapRepoCall((_event, params) => {
    const ownerUserId = authStorage.getActiveUserLocalId()
    return progressRepo.getProgressHistory(ownerUserId, params)
  })
)

ipcMain.handle(
  'progress:get',
  wrapRepoCall((_event, id) => {
    const ownerUserId = authStorage.getActiveUserLocalId()
    return progressRepo.getProgressDetail(ownerUserId, id)
  })
)

// Dashboard IPC handlers
ipcMain.handle(
  'dashboard:stats',
  wrapRepoCall(() => {
    const ownerUserId = authStorage.getActiveUserLocalId()
    return dashboardRepo.getDashboardStats(ownerUserId)
  })
)

ipcMain.handle(
  'dashboard:analytics',
  wrapRepoCall(() => {
    const ownerUserId = authStorage.getActiveUserLocalId()
    return dashboardRepo.getDashboardAnalytics(ownerUserId)
  })
)

// Synchronization IPC handlers
ipcMain.handle(
  'sync:get-status',
  wrapRepoCall(() => {
    const ownerUserId = authStorage.getActiveUserLocalId()
    return syncEngine.getSyncStatus(ownerUserId)
  })
)

ipcMain.handle('sync:run-now', async () => {
  requireInitialized()
  const ownerUserId = authStorage.getActiveUserLocalId()
  return syncEngine.syncNow(ownerUserId)
})

ipcMain.handle('sync:retry-failed', async () => {
  requireInitialized()
  const ownerUserId = authStorage.getActiveUserLocalId()
  return syncEngine.retryFailed(ownerUserId)
})

function configureContentSecurityPolicy() {
  const devConnect = app.isPackaged
    ? ''
    : ' http://127.0.0.1:8000 http://127.0.0.1:5173 ws://127.0.0.1:5173'
  const devScript = app.isPackaged ? '' : " 'unsafe-inline'"

  const csp = [
    "default-src 'self'",
    `script-src 'self' https://accounts.google.com/gsi/client${devScript}`,
    "style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style",
    "img-src 'self' data: https:",
    `connect-src 'self' https://protracker-4aga.onrender.com https://accounts.google.com${devConnect}`,
    'frame-src https://accounts.google.com',
  ].join('; ')

  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [csp],
      },
    })
  })
}

app.whenReady().then(() => {
  try {
    configureContentSecurityPolicy()

    const databasePath = path.join(
      app.getPath('userData'),
      'protracker.sqlite'
    )

    database = openDatabase(databasePath)
    authStorage = createAuthStorage({ app, safeStorage, database })
    apiClient = createApiClient({ authStorage })
    coursesRepo = createCoursesRepository(database)
    lessonsRepo = createLessonsRepository(database)
    goalsRepo = createGoalsRepository(database)
    sessionsRepo = createLearningSessionsRepository(database)
    progressRepo = createProgressRepository(database)
    dashboardRepo = createDashboardRepository(database)
    syncEngine = createSyncEngine({
      db: database,
      authStorage,
      apiClient,
      isOnlineFn: () => net.isOnline(),
      onStatusChange: (status) => {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send('sync:status-changed', status)
        }
      },
    })

    // Periodic non-overlapping sync every 60s when online and authenticated
    syncTimer = setInterval(() => {
      if (!net.isOnline() || !syncEngine || !authStorage) return
      try {
        const ownerUserId = authStorage.getActiveUserLocalId()
        syncEngine.syncNow(ownerUserId).catch(() => {})
      } catch {
        // not authenticated
      }
    }, 60000)

    console.log('[ProTracker] Local database initialized.')
    console.log(
      '[ProTracker] Database schema version:',
      database.pragma('user_version', { simple: true })
    )

    Menu.setApplicationMenu(null)
    createWindow()

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
    })
  } catch (error) {
    console.error('[ProTracker] Database initialization failed:', error)
    app.quit()
  }
})

app.on('before-quit', () => {
  if (syncTimer) {
    clearInterval(syncTimer)
    syncTimer = null
  }
  if (database && database.open) {
    database.close()
    database = null
  }
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
