import api from './api'
import { isDesktop, runDesktop } from './desktopUtils'

export const getLearningSessions = async (params = {}) => {
  if (isDesktop()) {
    return runDesktop(window.protrackerDesktop.learningSessions.list(params))
  }
  const response = await api.get('/learning-sessions/', { params })
  return response.data
}

export const getLearningSession = async (id) => {
  if (isDesktop()) {
    return runDesktop(window.protrackerDesktop.learningSessions.get(id))
  }
  const response = await api.get(`/learning-sessions/${id}/`)
  return response.data
}

export const createLearningSession = async (sessionData) => {
  if (isDesktop()) {
    return runDesktop(window.protrackerDesktop.learningSessions.create(sessionData))
  }
  const response = await api.post('/learning-sessions/', sessionData)
  return response.data
}

export const updateLearningSession = async (id, sessionData) => {
  if (isDesktop()) {
    return runDesktop(
      window.protrackerDesktop.learningSessions.update(id, sessionData)
    )
  }
  const response = await api.put(`/learning-sessions/${id}/`, sessionData)
  return response.data
}

export const patchLearningSession = async (id, sessionData) => {
  if (isDesktop()) {
    return runDesktop(
      window.protrackerDesktop.learningSessions.patch(id, sessionData)
    )
  }
  const response = await api.patch(`/learning-sessions/${id}/`, sessionData)
  return response.data
}

export const deleteLearningSession = async (id) => {
  if (isDesktop()) {
    return runDesktop(window.protrackerDesktop.learningSessions.remove(id))
  }
  await api.delete(`/learning-sessions/${id}/`)
}
