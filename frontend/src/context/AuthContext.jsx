import { useCallback, useEffect, useState } from 'react'
import AuthContext from './authContext'
import api from '../services/api'
import {
  clearTokens,
  getAccessToken,
  setTokens,
} from '../services/tokenStorage'
import {
  loginUser,
  registerUser,
  getCurrentUser,
} from '../services/authService'
import { loginWithGoogle } from '../services/googleAuth'

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)

  const [loading, setLoading] = useState(
    () => Boolean(getAccessToken())
  )

  const logout = useCallback(() => {
    clearTokens()
    delete api.defaults.headers.common.Authorization
    setUser(null)
  }, [])

  // Listen for forced logout from API interceptor when refresh fails
  useEffect(() => {
    const handleForceLogout = () => {
      setUser(null)
    }
    window.addEventListener('auth:logout', handleForceLogout)
    return () => window.removeEventListener('auth:logout', handleForceLogout)
  }, [])

  // Restore an existing session
  useEffect(() => {
    const accessToken = getAccessToken()

    if (!accessToken) return

    api.defaults.headers.common.Authorization = `Bearer ${accessToken}`

    getCurrentUser()
      .then((userData) => {
        setUser(userData)
      })
      .catch(() => {
        clearTokens()
        delete api.defaults.headers.common.Authorization
        setUser(null)
      })
      .finally(() => {
        setLoading(false)
      })
  }, [])

  // Login with username and password
  const login = async (credentials, rememberMe = false) => {
    const tokens = await loginUser(credentials)

    setTokens(tokens.access, tokens.refresh, rememberMe)
    api.defaults.headers.common.Authorization = `Bearer ${tokens.access}`

    const userData = await getCurrentUser()
    setUser(userData)

    return userData
  }

  // Login with Google Identity Services ID token
  const googleLogin = async (credential, rememberMe = false) => {
    const data = await loginWithGoogle(credential)

    setTokens(data.access, data.refresh, rememberMe)
    api.defaults.headers.common.Authorization = `Bearer ${data.access}`

    setUser(data.user)
    return data.user
  }

  // Register
  const register = async (formData, rememberMe = false) => {
    const data = await registerUser(formData)

    setTokens(data.access, data.refresh, rememberMe)
    api.defaults.headers.common.Authorization = `Bearer ${data.access}`

    setUser(data.user)
    return data.user
  }

  return (
    <AuthContext.Provider
      value={{ user, loading, login, googleLogin, register, logout }}
    >
      {children}
    </AuthContext.Provider>
  )
}
