import api from './api'

export const getGoals = async (params = {}) => {
  const response = await api.get('/goals/', { params })
  return response.data
}

export const getGoal = async (id) => {
  const response = await api.get(`/goals/${id}/`)
  return response.data
}

export const createGoal = async (goalData) => {
  const response = await api.post('/goals/', goalData)
  return response.data
}

export const updateGoal = async (id, goalData) => {
  const response = await api.put(`/goals/${id}/`, goalData)
  return response.data
}

export const patchGoal = async (id, goalData) => {
  const response = await api.patch(`/goals/${id}/`, goalData)
  return response.data
}

export const deleteGoal = async (id) => {
  await api.delete(`/goals/${id}/`)
}
