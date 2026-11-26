import api from './api'

export const getProgressHistory = async (params = {}) => {
  const response = await api.get('/progress/', { params })
  return response.data
}

export const getProgressDetail = async (id) => {
  const response = await api.get(`/progress/${id}/`)
  return response.data
}
