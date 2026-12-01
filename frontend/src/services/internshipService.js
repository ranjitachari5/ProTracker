import api from './api'
import { isDesktop, runDesktop } from './desktopUtils'

function stripResumeFile(payload) {
  if (!payload || typeof payload !== 'object') return payload
  const rest = { ...payload }
  delete rest.resumeFile
  return rest
}

async function saveDesktopResume(internshipId, resumeFile) {
  if (!resumeFile) return null
  const buffer = await resumeFile.arrayBuffer()
  return runDesktop(
    window.protrackerDesktop.internships.saveLocalResume({
      internshipId,
      name: resumeFile.name,
      bytes: new Uint8Array(buffer),
    })
  )
}

function mergeLocalResumes(items, localMap) {
  if (!Array.isArray(items)) return []
  return items.map((item) => {
    const local = localMap?.[String(item.id)]
    return {
      ...item,
      has_resume: Boolean(local?.has_resume),
      resume_filename: local?.resume_filename || '',
    }
  })
}

export const getInternships = async (params = {}) => {
  if (isDesktop()) {
    const [data, localMap] = await Promise.all([
      runDesktop(window.protrackerDesktop.internships.list(params)),
      runDesktop(window.protrackerDesktop.internships.getLocalResumes()).catch(() => ({})),
    ])
    return {
      ...data,
      results: mergeLocalResumes(data?.results, localMap),
    }
  }
  const response = await api.get('/internships/', { params })
  return response.data
}

export const getAllInternships = async () => {
  const all = []
  let page = 1
  let hasNext = true

  while (hasNext && page <= 50) {
    const data = await getInternships({ page })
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

export const getInternship = async (id) => {
  if (isDesktop()) {
    const [item, localMap] = await Promise.all([
      runDesktop(window.protrackerDesktop.internships.get(id)),
      runDesktop(window.protrackerDesktop.internships.getLocalResumes()).catch(() => ({})),
    ])
    const local = localMap?.[String(item?.id)]
    return {
      ...item,
      has_resume: Boolean(local?.has_resume),
      resume_filename: local?.resume_filename || '',
    }
  }
  const response = await api.get(`/internships/${id}/`)
  return response.data
}

export const createInternship = async (payload) => {
  const body = stripResumeFile(payload)
  if (isDesktop()) {
    const created = await runDesktop(window.protrackerDesktop.internships.create(body))
    if (payload?.resumeFile && created?.id) {
      const saved = await saveDesktopResume(created.id, payload.resumeFile)
      return { ...created, ...saved }
    }
    return created
  }
  const response = await api.post('/internships/', body)
  return response.data
}

export const patchInternship = async (id, payload) => {
  const body = stripResumeFile(payload)
  if (isDesktop()) {
    const updated = await runDesktop(window.protrackerDesktop.internships.patch(id, body))
    if (payload?.resumeFile) {
      const saved = await saveDesktopResume(id, payload.resumeFile)
      return { ...updated, ...saved }
    }
    return updated
  }
  const response = await api.patch(`/internships/${id}/`, body)
  return response.data
}

export const deleteInternship = async (id) => {
  if (isDesktop()) {
    await runDesktop(window.protrackerDesktop.internships.remove(id))
    await runDesktop(window.protrackerDesktop.internships.deleteLocalResume(id)).catch(() => {})
    return
  }
  await api.delete(`/internships/${id}/`)
}

export const fetchInternshipResume = async (id) => {
  if (isDesktop()) {
    const bytes = await runDesktop(
      window.protrackerDesktop.internships.readLocalResume(id)
    )
    return new Blob([bytes], { type: 'application/pdf' })
  }
  throw new Error('Resume files are stored locally in the desktop app only.')
}
