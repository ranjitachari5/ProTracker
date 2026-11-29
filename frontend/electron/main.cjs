const { app, BrowserWindow, ipcMain, net, safeStorage, session, shell, Menu } = require('electron')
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
