import api from './api'
import { isDesktop, runDesktop } from './desktopUtils'

export const getProjects = async (params = {}) => {
  if (isDesktop()) {
    return runDesktop(window.protrackerDesktop.projects.list(params))
  }
  const response = await api.get('/projects/', { params })
  return response.data
}

export const getAllProjects = async () => {
  const all = []
  let page = 1
  let hasNext = true

  while (hasNext && page <= 50) {
    const data = await getProjects({ page })
    if (Array.isArray(data?.results)) {
      all.push(...data.results)
      hasNext = Boolean(data.next)
      page += 1
    } else {
      hasNext = false
    }
  }

  return all
}

export const getProject = async (id) => {
  if (isDesktop()) {
    return runDesktop(window.protrackerDesktop.projects.get(id))
  }
  const response = await api.get(`/projects/${id}/`)
  return response.data
}

export const createProject = async (projectData) => {
  if (isDesktop()) {
    return runDesktop(window.protrackerDesktop.projects.create(projectData))
  }
  const response = await api.post('/projects/', projectData)
  return response.data
}

export const patchProject = async (id, projectData) => {
  if (isDesktop()) {
    return runDesktop(window.protrackerDesktop.projects.patch(id, projectData))
  }
  const response = await api.patch(`/projects/${id}/`, projectData)
  return response.data
}

export const deleteProject = async (id) => {
  if (isDesktop()) {
    await runDesktop(window.protrackerDesktop.projects.remove(id))
    return
  }
  await api.delete(`/projects/${id}/`)
}

export const detectProjectTechnologies = async (githubUrl) => {
  if (isDesktop()) {
    return runDesktop(window.protrackerDesktop.projects.detectTechnologies(githubUrl))
  }
  const response = await api.post('/projects/detect-technologies/', {
    github_url: githubUrl,
  })
  return response.data
}
