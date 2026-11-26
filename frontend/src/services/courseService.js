import api from './api'

export const getCourses = async (params = {}) => {
  const response = await api.get('/courses/', { params })
  return response.data
}

export const getAllCourses = async () => {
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
  const response = await api.get(`/courses/${id}/`)
  return response.data
}

export const createCourse = async (courseData) => {
  const response = await api.post('/courses/', courseData)
  return response.data
}

export const updateCourse = async (id, courseData) => {
  const response = await api.put(`/courses/${id}/`, courseData)
  return response.data
}

export const patchCourse = async (id, courseData) => {
  const response = await api.patch(`/courses/${id}/`, courseData)
  return response.data
}

export const deleteCourse = async (id) => {
  await api.delete(`/courses/${id}/`)
}

export const getCourseLessons = async (courseId) => {
  const response = await api.get(`/courses/${courseId}/lessons/`)
  return response.data
}

export const addCourseLesson = async (courseId, lessonData) => {
  const response = await api.post(`/courses/${courseId}/lessons/`, lessonData)
  return response.data
}

export const toggleCourseLesson = async (courseId, lessonId, isCompleted) => {
  const response = await api.patch(`/courses/${courseId}/lessons/${lessonId}/`, {
    is_completed: isCompleted,
  })
  return response.data
}

export const deleteCourseLesson = async (courseId, lessonId) => {
  const response = await api.delete(`/courses/${courseId}/lessons/${lessonId}/`)
  return response.data
}

export const importYouTubeLessons = async (courseId, url) => {
  const response = await api.post('/integrations/youtube/import/', {
    course_id: courseId,
    url,
  })
  return response.data
}
