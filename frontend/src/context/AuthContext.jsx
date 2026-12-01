import { useCallback, useEffect, useState } from 'react'
import AuthContext from './authContext'
import api from '../services/api'
import {
  clearTokens,
  getAccessToken,
  setTokens,
} from '../services/tokenStorage'
import {
  acceptLegalConsent,
  loginUser,
  registerUser,
  getCurrentUser,
} from '../services/authService'
import { loginWithGoogle } from '../services/googleAuth'

const isDesktopApp = () => Boolean(window.protrackerDesktop?.isDesktop)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)

  const [loading, setLoading] = useState(() =>
    isDesktopApp() ? true : Boolean(getAccessToken())
  )

  const logout = useCallback(async () => {
    if (isDesktopApp()) {
      await window.protrackerDesktop.auth.logout()
    }
    clearTokens()
    delete api.defaults.headers.common.Authorization
    setUser(null)
  }, [])

  // Listen for forced logout from API interceptor when refresh fails (web)
  useEffect(() => {
    const handleForceLogout = () => {
      setUser(null)
    }
    window.addEventListener('auth:logout', handleForceLogout)
    return () => window.removeEventListener('auth:logout', handleForceLogout)
  }, [])

  // Restore an existing session
  useEffect(() => {
    let active = true

    if (isDesktopApp()) {
      window.protrackerDesktop.auth
        .getSession()
        .then((cached) => {
          if (!active) return
          if (cached?.user) {
            setUser(cached.user)
          }
          setLoading(false)

          if (cached?.authenticated) {
            window.protrackerDesktop.auth
              .validateSession()
              .then((result) => {
                if (!active) return
                if (result?.status === 'valid' || result?.status === 'refreshed') {
                  setUser(result.user)
                } else if (
                  result?.status === 'revoked' ||
                  result?.status === 'unauthenticated'
                ) {
                  setUser(null)
                }
                // On 'offline', keep cached user unlocked
              })
              .catch(() => {
                // Keep cached user on unexpected validation error
              })
          }
        })
        .catch(() => {
          if (active) {
            setUser(null)
            setLoading(false)
          }
        })

      return () => {
        active = false
      }
    }

    // Web session restoration
    const accessToken = getAccessToken()
    if (!accessToken) return

    api.defaults.headers.common.Authorization = `Bearer ${accessToken}`

    getCurrentUser()
      .then((userData) => {
        if (active) setUser(userData)
      })
      .catch(() => {
        clearTokens()
        delete api.defaults.headers.common.Authorization
        if (active) setUser(null)
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [])

  const persistDesktopSession = async (userData, access, refresh) => {
    await window.protrackerDesktop.auth.saveSession({
      user: userData,
      access,
      refresh,
      apiBaseUrl: api.defaults.baseURL,
    })
    clearTokens()
    delete api.defaults.headers.common.Authorization
  }

  // Login with username and password
  const login = async (credentials, rememberMe = false) => {
    const tokens = await loginUser(credentials)

    if (isDesktopApp()) {
      const meResponse = await api.get('/auth/me/', {
        headers: { Authorization: `Bearer ${tokens.access}` },
      })
      const userData = meResponse.data
      await persistDesktopSession(userData, tokens.access, tokens.refresh)
      setUser(userData)
      return userData
    }

    setTokens(tokens.access, tokens.refresh, rememberMe)
    api.defaults.headers.common.Authorization = `Bearer ${tokens.access}`

    const userData = await getCurrentUser()
    setUser(userData)

    return userData
  }

  // Login with Google Identity Services ID token
  const googleLogin = async (credential, rememberMe = false) => {
    const data = await loginWithGoogle(credential)

    if (isDesktopApp()) {
      await persistDesktopSession(data.user, data.access, data.refresh)
      setUser(data.user)
      return data.user
    }

    setTokens(data.access, data.refresh, rememberMe)
    api.defaults.headers.common.Authorization = `Bearer ${data.access}`

    setUser(data.user)
    return data.user
  }

  // Login with Google Native OAuth 2.0 PKCE flow in Electron desktop app
  const googleDesktopLogin = async () => {
    const clientId = (import.meta.env.VITE_GOOGLE_DESKTOP_CLIENT_ID || '').trim()
    const result = await window.protrackerDesktop.auth.googleDesktopLogin({
      clientId,
      apiBaseUrl: api.defaults.baseURL,
    })
    clearTokens()
    delete api.defaults.headers.common.Authorization
    setUser(result.user)
    return result.user
  }

  // Register
  const register = async (formData, rememberMe = false) => {
    const data = await registerUser(formData)

    if (isDesktopApp()) {
      await persistDesktopSession(data.user, data.access, data.refresh)
      setUser(data.user)
      return data.user
    }

    setTokens(data.access, data.refresh, rememberMe)
    api.defaults.headers.common.Authorization = `Bearer ${data.access}`

    setUser(data.user)
    return data.user
  }

  const acceptConsent = async () => {
    const updatedUser = await acceptLegalConsent()
    setUser(updatedUser)
    return updatedUser
  }

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        login,
        googleLogin,
        googleDesktopLogin,
        register,
        logout,
        acceptConsent,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}
