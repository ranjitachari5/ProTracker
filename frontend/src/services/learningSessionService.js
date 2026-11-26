import api from './api'

export const getLearningSessions = async (params = {}) => {
  const response = await api.get('/learning-sessions/', { params })
  return response.data
}

export const getLearningSession = async (id) => {
  const response = await api.get(`/learning-sessions/${id}/`)
  return response.data
}

export const createLearningSession = async (sessionData) => {
  const response = await api.post('/learning-sessions/', sessionData)
  return response.data
}

export const updateLearningSession = async (id, sessionData) => {
  const response = await api.put(`/learning-sessions/${id}/`, sessionData)
  return response.data
}

export const patchLearningSession = async (id, sessionData) => {
  const response = await api.patch(`/learning-sessions/${id}/`, sessionData)
  return response.data
}

export const deleteLearningSession = async (id) => {
  await api.delete(`/learning-sessions/${id}/`)
}
