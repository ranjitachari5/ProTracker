import api from './api'
import { isDesktop, runDesktop } from './desktopUtils'

export const getProgressHistory = async (params = {}) => {
  if (isDesktop()) {
    return runDesktop(window.protrackerDesktop.progress.list(params))
  }
  const response = await api.get('/progress/', { params })
  return response.data
}

export const getProgressDetail = async (id) => {
  if (isDesktop()) {
    return runDesktop(window.protrackerDesktop.progress.get(id))
  }
  const response = await api.get(`/progress/${id}/`)
  return response.data
}
