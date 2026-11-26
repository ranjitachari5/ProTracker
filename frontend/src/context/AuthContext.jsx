import { useCallback, useEffect, useState } from 'react'
import AuthContext from './authContext'
import api from '../services/api'
import {
  loginUser,
  registerUser,
  getCurrentUser,
} from '../services/authService'

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)

  const [loading, setLoading] = useState(
    () => Boolean(sessionStorage.getItem('access'))
  )

  const logout = useCallback(() => {
    sessionStorage.removeItem('access')
    sessionStorage.removeItem('refresh')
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
    const accessToken = sessionStorage.getItem('access')

    if (!accessToken) return

    api.defaults.headers.common.Authorization = `Bearer ${accessToken}`

    getCurrentUser()
      .then((userData) => {
        setUser(userData)
      })
      .catch(() => {
        sessionStorage.removeItem('access')
        sessionStorage.removeItem('refresh')
        delete api.defaults.headers.common.Authorization
        setUser(null)
      })
      .finally(() => {
        setLoading(false)
      })
  }, [])

  // Login
  const login = async (credentials) => {
    const tokens = await loginUser(credentials)

    sessionStorage.setItem('access', tokens.access)
    sessionStorage.setItem('refresh', tokens.refresh)
    api.defaults.headers.common.Authorization = `Bearer ${tokens.access}`

    const userData = await getCurrentUser()
    setUser(userData)

    return userData
  }

  // Register
  const register = async (formData) => {
    const data = await registerUser(formData)

    sessionStorage.setItem('access', data.access)
    sessionStorage.setItem('refresh', data.refresh)
    api.defaults.headers.common.Authorization = `Bearer ${data.access}`

    setUser(data.user)
    return data.user
  }

  return (
    <AuthContext.Provider value={{ user, loading, login, register, logout }}>
      {children}
    </AuthContext.Provider>
  )
}
