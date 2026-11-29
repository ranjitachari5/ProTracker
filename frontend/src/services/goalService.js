import api from './api'
import { isDesktop, runDesktop } from './desktopUtils'

export const getGoals = async (params = {}) => {
  if (isDesktop()) {
    return runDesktop(window.protrackerDesktop.goals.list(params))
  }
  const response = await api.get('/goals/', { params })
  return response.data
}

export const getGoal = async (id) => {
  if (isDesktop()) {
    return runDesktop(window.protrackerDesktop.goals.get(id))
  }
  const response = await api.get(`/goals/${id}/`)
  return response.data
}

export const createGoal = async (goalData) => {
  if (isDesktop()) {
    return runDesktop(window.protrackerDesktop.goals.create(goalData))
  }
  const response = await api.post('/goals/', goalData)
  return response.data
}

export const updateGoal = async (id, goalData) => {
  if (isDesktop()) {
    return runDesktop(window.protrackerDesktop.goals.update(id, goalData))
  }
  const response = await api.put(`/goals/${id}/`, goalData)
  return response.data
}

export const patchGoal = async (id, goalData) => {
  if (isDesktop()) {
    return runDesktop(window.protrackerDesktop.goals.patch(id, goalData))
  }
  const response = await api.patch(`/goals/${id}/`, goalData)
  return response.data
}

export const deleteGoal = async (id) => {
  if (isDesktop()) {
    return runDesktop(window.protrackerDesktop.goals.remove(id))
  }
  await api.delete(`/goals/${id}/`)
}
