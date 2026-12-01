import api from './api'
import { isDesktop, runDesktop } from './desktopUtils'

// Login with username and password
export const loginUser = async (credentials) => {
  const response = await api.post('/auth/login/', credentials)
  return response.data
}

// Register a new account
export const registerUser = async (userData) => {
  const response = await api.post('/auth/register/', userData)
  return response.data
}

// Get currently authenticated user
export const getCurrentUser = async () => {
  if (isDesktop()) {
    const result = await window.protrackerDesktop.auth.validateSession()
    if (result?.user) {
      return result.user
    }
    throw new Error('Not authenticated.')
  }
  const response = await api.get('/auth/me/')
  return response.data
}

// Refresh access token
export const refreshAccessToken = async (refresh) => {
  const response = await api.post('/auth/refresh/', { refresh })
  return response.data
}

// Accept updated Terms & Conditions and Privacy Policy
export const acceptLegalConsent = async () => {
  if (isDesktop() && window.protrackerDesktop?.auth?.acceptConsent) {
    return runDesktop(window.protrackerDesktop.auth.acceptConsent())
  }
  const response = await api.post('/auth/consent/', {
    terms_accepted: true,
    privacy_accepted: true,
  })
  return response.data
}
