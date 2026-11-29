import api from './api'
import { isDesktop, runDesktop } from './desktopUtils'

export const getCourses = async (params = {}) => {
  if (isDesktop()) {
    return runDesktop(window.protrackerDesktop.courses.list(params))
  }
  const response = await api.get('/courses/', { params })
  return response.data
}

export const getAllCourses = async () => {
  if (isDesktop()) {
    return runDesktop(window.protrackerDesktop.courses.listAll())
  }
  const all = []
  let page = 1
  let hasNext = true

  while (hasNext && page <= 50) {
    const data = await getCourses({ page })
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

export const getCourse = async (id) => {
  if (isDesktop()) {
    return runDesktop(window.protrackerDesktop.courses.get(id))
  }
  const response = await api.get(`/courses/${id}/`)
  return response.data
}

export const createCourse = async (courseData) => {
  if (isDesktop()) {
    return runDesktop(window.protrackerDesktop.courses.create(courseData))
  }
  const response = await api.post('/courses/', courseData)
  return response.data
}

export const updateCourse = async (id, courseData) => {
  if (isDesktop()) {
    return runDesktop(window.protrackerDesktop.courses.update(id, courseData))
  }
  const response = await api.put(`/courses/${id}/`, courseData)
  return response.data
}

export const patchCourse = async (id, courseData) => {
  if (isDesktop()) {
    return runDesktop(window.protrackerDesktop.courses.patch(id, courseData))
  }
  const response = await api.patch(`/courses/${id}/`, courseData)
  return response.data
}

export const deleteCourse = async (id) => {
  if (isDesktop()) {
    return runDesktop(window.protrackerDesktop.courses.remove(id))
  }
  await api.delete(`/courses/${id}/`)
}

export const getCourseLessons = async (courseId) => {
  if (isDesktop()) {
    return runDesktop(window.protrackerDesktop.lessons.list(courseId))
  }
  const response = await api.get(`/courses/${courseId}/lessons/`)
  return response.data
}

export const addCourseLesson = async (courseId, lessonData) => {
  if (isDesktop()) {
    return runDesktop(window.protrackerDesktop.lessons.add(courseId, lessonData))
  }
  const response = await api.post(`/courses/${courseId}/lessons/`, lessonData)
  return response.data
}

export const toggleCourseLesson = async (courseId, lessonId, isCompleted) => {
  if (isDesktop()) {
    return runDesktop(
      window.protrackerDesktop.lessons.toggle(courseId, lessonId, isCompleted)
    )
  }
  const response = await api.patch(`/courses/${courseId}/lessons/${lessonId}/`, {
    is_completed: isCompleted,
  })
  return response.data
}

export const deleteCourseLesson = async (courseId, lessonId) => {
  if (isDesktop()) {
    return runDesktop(
      window.protrackerDesktop.lessons.remove(courseId, lessonId)
    )
  }
  const response = await api.delete(`/courses/${courseId}/lessons/${lessonId}/`)
  return response.data
}

export const importYouTubeLessons = async (courseId, url) => {
  if (isDesktop()) {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      throw new Error(
        'YouTube import requires an internet connection. Previously imported lessons remain available offline.'
      )
    }
    return runDesktop(
      window.protrackerDesktop.integrations.importYouTube(courseId, url)
    )
  }
  const response = await api.post('/integrations/youtube/import/', {
    course_id: courseId,
    url,
  })
  return response.data
}
