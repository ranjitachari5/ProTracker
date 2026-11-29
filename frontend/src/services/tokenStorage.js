export function getAccessToken() {
  return sessionStorage.getItem('access') || localStorage.getItem('access')
}

export function getRefreshToken() {
  return sessionStorage.getItem('refresh') || localStorage.getItem('refresh')
}

export function setTokens(access, refresh, rememberMe = false) {
  clearTokens()
  const storage = rememberMe ? localStorage : sessionStorage
  storage.setItem('access', access)
  storage.setItem('refresh', refresh)
}

export function updateAccessToken(access) {
  if (localStorage.getItem('refresh') || localStorage.getItem('access')) {
    localStorage.setItem('access', access)
  } else {
    sessionStorage.setItem('access', access)
  }
}

export function clearTokens() {
  sessionStorage.removeItem('access')
  sessionStorage.removeItem('refresh')
  localStorage.removeItem('access')
  localStorage.removeItem('refresh')
}
