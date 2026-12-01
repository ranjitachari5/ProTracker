const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('protrackerDesktop', {
  isDesktop: true,
  platform: process.platform,

  getAppInfo: () => ipcRenderer.invoke('app:get-info'),

  openExternal: (url) => ipcRenderer.invoke('app:open-external', url),

  checkForUpdates: () => ipcRenderer.invoke('app:check-for-updates'),

  database: {
    getStatus: () => ipcRenderer.invoke('database:get-status'),
  },

  auth: {
    saveSession: (payload) => ipcRenderer.invoke('auth:save-session', payload),
    getSession: () => ipcRenderer.invoke('auth:get-session'),
    validateSession: () => ipcRenderer.invoke('auth:validate-session'),
    logout: () => ipcRenderer.invoke('auth:logout'),
    googleDesktopLogin: (payload) => ipcRenderer.invoke('auth:google-desktop-login', payload),
    acceptConsent: () => ipcRenderer.invoke('auth:accept-consent'),
  },

  courses: {
    list: (params) => ipcRenderer.invoke('courses:list', params),
    listAll: () => ipcRenderer.invoke('courses:list-all'),
    get: (id) => ipcRenderer.invoke('courses:get', id),
    create: (data) => ipcRenderer.invoke('courses:create', data),
    update: (id, data) => ipcRenderer.invoke('courses:update', id, data),
    patch: (id, data) => ipcRenderer.invoke('courses:patch', id, data),
    remove: (id) => ipcRenderer.invoke('courses:delete', id),
  },

  lessons: {
    list: (courseId) => ipcRenderer.invoke('lessons:list', courseId),
    add: (courseId, data) => ipcRenderer.invoke('lessons:add', courseId, data),
    toggle: (courseId, lessonId, isCompleted) =>
      ipcRenderer.invoke('lessons:toggle', courseId, lessonId, isCompleted),
    remove: (courseId, lessonId) =>
      ipcRenderer.invoke('lessons:delete', courseId, lessonId),
  },

  integrations: {
    importYouTube: (courseId, url) =>
      ipcRenderer.invoke('integrations:youtube-import', courseId, url),
  },

  projects: {
    list: (params) => ipcRenderer.invoke('projects:list', params),
    get: (id) => ipcRenderer.invoke('projects:get', id),
    create: (data) => ipcRenderer.invoke('projects:create', data),
    patch: (id, data) => ipcRenderer.invoke('projects:patch', id, data),
    remove: (id) => ipcRenderer.invoke('projects:delete', id),
    detectTechnologies: (githubUrl) =>
      ipcRenderer.invoke('projects:detect-technologies', githubUrl),
    pickDirectory: () => ipcRenderer.invoke('projects:pick-directory'),
    openInVsCode: (localPath) => ipcRenderer.invoke('projects:open-in-vscode', localPath),
    initGitRepo: (localPath) => ipcRenderer.invoke('projects:init-git-repo', localPath),
  },

  internships: {
    list: (params) => ipcRenderer.invoke('internships:list', params),
    get: (id) => ipcRenderer.invoke('internships:get', id),
    create: (payload) => ipcRenderer.invoke('internships:create', payload),
    patch: (id, payload) => ipcRenderer.invoke('internships:patch', id, payload),
    remove: (id) => ipcRenderer.invoke('internships:delete', id),
    saveLocalResume: (payload) => ipcRenderer.invoke('internships:save-local-resume', payload),
    getLocalResumes: () => ipcRenderer.invoke('internships:get-local-resumes'),
    readLocalResume: (id) => ipcRenderer.invoke('internships:read-local-resume', id),
    deleteLocalResume: (id) => ipcRenderer.invoke('internships:delete-local-resume', id),
  },

  goals: {
    list: (params) => ipcRenderer.invoke('goals:list', params),
    get: (id) => ipcRenderer.invoke('goals:get', id),
    create: (data) => ipcRenderer.invoke('goals:create', data),
    update: (id, data) => ipcRenderer.invoke('goals:update', id, data),
    patch: (id, data) => ipcRenderer.invoke('goals:patch', id, data),
    remove: (id) => ipcRenderer.invoke('goals:delete', id),
  },

  learningSessions: {
    list: (params) => ipcRenderer.invoke('sessions:list', params),
    get: (id) => ipcRenderer.invoke('sessions:get', id),
    create: (data) => ipcRenderer.invoke('sessions:create', data),
    update: (id, data) => ipcRenderer.invoke('sessions:update', id, data),
    patch: (id, data) => ipcRenderer.invoke('sessions:patch', id, data),
    remove: (id) => ipcRenderer.invoke('sessions:delete', id),
  },

  progress: {
    list: (params) => ipcRenderer.invoke('progress:list', params),
    get: (id) => ipcRenderer.invoke('progress:get', id),
  },

  dashboard: {
    getStats: () => ipcRenderer.invoke('dashboard:stats'),
    getAnalytics: () => ipcRenderer.invoke('dashboard:analytics'),
  },

  sync: {
    getStatus: () => ipcRenderer.invoke('sync:get-status'),
    runNow: () => ipcRenderer.invoke('sync:run-now'),
    retryFailed: () => ipcRenderer.invoke('sync:retry-failed'),
    onStatusChange: (callback) => {
      const listener = (_event, status) => callback(status)
      ipcRenderer.on('sync:status-changed', listener)
      return () => ipcRenderer.removeListener('sync:status-changed', listener)
    },
  },
})
