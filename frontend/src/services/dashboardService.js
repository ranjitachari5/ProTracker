import api from './api'
import { isDesktop, runDesktop } from './desktopUtils'

// Get dashboard summary statistics
export const getDashboardStats = async () => {
  if (isDesktop()) {
    return runDesktop(window.protrackerDesktop.dashboard.getStats())
  }
  const response = await api.get('/dashboard/')
  return response.data
}

// Get dashboard analytics
export const getDashboardAnalytics = async () => {
  if (isDesktop()) {
    return runDesktop(window.protrackerDesktop.dashboard.getAnalytics())
  }
  const response = await api.get('/dashboard/analytics/')
  return response.data
}
