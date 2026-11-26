import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  getCourses,
  createCourse,
  updateCourse,
  patchCourse,
  deleteCourse,
} from '../services/courseService'
import { parseApiError } from '../services/errorUtils'
import { ErrorAlert, FieldError } from '../components/Alert'
import Pagination from '../components/Pagination'
import ProgressBar from '../components/ProgressBar'

const PLATFORMS = ['Youtube', 'Udemy', 'Coursera','Others']
const STATUS_OPTIONS = [
  { value: 'not_started', label: 'Not Started' },
  { value: 'in_progress', label: 'In Progress' },
  { value: 'completed', label: 'Completed' },
]
const STATUS_LABELS = {
  not_started: 'Not Started',
  in_progress: 'In Progress',
  completed: 'Completed',
}

const emptyForm = {
  title: '',
  description: '',
  platform: 'Youtube',
  course_url: '',
  progress: 0,
}

function Courses() {
  const [courses, setCourses] = useState([])
  const [count, setCount] = useState(0)
  const [hasNext, setHasNext] = useState(false)
  const [hasPrevious, setHasPrevious] = useState(false)

  const [page, setPage] = useState(1)
  const [platform, setPlatform] = useState('')
  const [status, setStatus] = useState('')
  const [search, setSearch] = useState('')
  const [ordering, setOrdering] = useState('-created_at')

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [form, setForm] = useState(emptyForm)
  const [formError, setFormError] = useState('')
  const [fieldErrors, setFieldErrors] = useState({})
  const [submitting, setSubmitting] = useState(false)

  const [confirmDeleteId, setConfirmDeleteId] = useState(null)
  const [busyId, setBusyId] = useState(null)

  const fetchCourses = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const params = { page, ordering }
      if (platform) params.platform = platform
      if (status) params.status = status
      if (search.trim()) params.search = search.trim()

      const data = await getCourses(params)
      setCourses(data.results || [])
      setCount(data.count || 0)
      setHasNext(Boolean(data.next))
      setHasPrevious(Boolean(data.previous))
    } catch (err) {
      const parsed = parseApiError(err, 'Unable to load courses.')
      setError(parsed.message)
    } finally {
      setLoading(false)
    }
  }, [page, platform, status, search, ordering])

  useEffect(() => {
    let active = true
    const params = { page, ordering }
    if (platform) params.platform = platform
    if (status) params.status = status
    if (search.trim()) params.search = search.trim()

    getCourses(params)
      .then((data) => {
        if (!active) return
        setCourses(data.results || [])
        setCount(data.count || 0)
        setHasNext(Boolean(data.next))
        setHasPrevious(Boolean(data.previous))
        setError('')
      })
      .catch((err) => {
        if (!active) return
        const parsed = parseApiError(err, 'Unable to load courses.')
        setError(parsed.message)
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [page, platform, status, search, ordering])

  const openCreate = () => {
    setEditingId(null)
    setForm(emptyForm)
    setFormError('')
    setFieldErrors({})
    setShowForm(true)
  }

  const openEdit = (course) => {
    setEditingId(course.id)
    setForm({
      title: course.title,
      description: course.description || '',
      platform: course.platform,
      course_url: course.course_url,
      progress: course.progress,
    })
    setFormError('')
    setFieldErrors({})
    setShowForm(true)
  }

  const closeForm = () => {
    setShowForm(false)
    setEditingId(null)
    setForm(emptyForm)
    setFormError('')
    setFieldErrors({})
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    setFormError('')
    setFieldErrors({})

    const localErrors = {}
    if (form.title.trim().length < 6) {
      localErrors.title = 'Title must be at least 6 characters.'
    }
    if (!form.course_url.trim()) {
      localErrors.course_url = 'Course URL is required.'
    }
    const progressNum = Number(form.progress)
    if (Number.isNaN(progressNum) || progressNum < 0 || progressNum > 100) {
      localErrors.progress = 'Progress must be between 0 and 100.'
    }

    if (Object.keys(localErrors).length > 0) {
      setFieldErrors(localErrors)
      setFormError('Please fix the highlighted fields.')
      return
    }

    setSubmitting(true)
    try {
      const payload = {
        title: form.title.trim(),
        description: form.description.trim(),
        platform: form.platform,
        course_url: form.course_url.trim(),
        progress: progressNum,
      }

      if (editingId) {
        await updateCourse(editingId, payload)
      } else {
        await createCourse(payload)
      }

      closeForm()
      await fetchCourses()
    } catch (err) {
      const parsed = parseApiError(err, 'Unable to save course.')
      setFormError(parsed.message)
      setFieldErrors(parsed.fieldErrors)
    } finally {
      setSubmitting(false)
    }
  }

  const handleQuickProgress = async (courseId, newProgress) => {
    const clamped = Math.max(0, Math.min(100, Number(newProgress)))
    setBusyId(courseId)
    setError('')
    try {
      await patchCourse(courseId, { progress: clamped })
      await fetchCourses()
    } catch (err) {
      const parsed = parseApiError(err, 'Unable to update progress.')
      setError(parsed.message)
    } finally {
      setBusyId(null)
    }
  }

  const handleDelete = async (courseId) => {
    setBusyId(courseId)
    setError('')
    try {
      await deleteCourse(courseId)
      setConfirmDeleteId(null)
      if (courses.length === 1 && page > 1) {
        setPage((p) => p - 1)
      } else {
        await fetchCourses()
      }
    } catch (err) {
      const parsed = parseApiError(err, 'Unable to delete course.')
      setError(parsed.message)
    } finally {
      setBusyId(null)
    }
  }

  const inputClass =
    'w-full rounded-md border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-black px-3 py-2 text-sm text-neutral-800 dark:text-neutral-200 placeholder-neutral-500 transition-colors focus:border-neutral-600 dark:focus:border-neutral-400 focus:outline-none focus:ring-1 focus:ring-neutral-600 dark:focus:ring-neutral-400'

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-neutral-200 dark:border-neutral-800 pb-5">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-neutral-800 dark:text-neutral-200">Courses</h1>
          <p className="mt-1 text-sm text-neutral-500">
            Track courses across YouTube, Udemy, and Coursera.
          </p>
        </div>

        <button
          type="button"
          onClick={showForm ? closeForm : openCreate}
          className="rounded-md bg-neutral-800 dark:bg-neutral-200 px-4 py-2 text-sm font-semibold text-neutral-100 dark:text-neutral-900 transition-colors hover:bg-neutral-700 dark:hover:bg-neutral-300 focus:outline-none focus:ring-2 focus:ring-neutral-600 dark:focus:ring-neutral-400 focus:ring-offset-2 focus:ring-offset-white dark:focus:ring-offset-black"
        >
          {showForm ? 'Cancel' : 'Add Course'}
        </button>
      </div>

      {showForm && (
        <section className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-black p-6">
          <h2 className="text-lg font-semibold text-neutral-800 dark:text-neutral-200">
            {editingId ? 'Edit Course' : 'New Course'}
          </h2>

          <form onSubmit={handleSubmit} className="mt-4 space-y-4" noValidate>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="course-title" className="mb-1.5 block text-sm font-medium text-neutral-800 dark:text-neutral-200">
                  Title (min 6 chars)
                </label>
                <input
                  id="course-title"
                  type="text"
                  maxLength={60}
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="e.g. React Router Mastery"
                  required
                  className={inputClass}
                />
                <FieldError message={fieldErrors.title} />
              </div>

              <div>
                <label htmlFor="course-platform" className="mb-1.5 block text-sm font-medium text-neutral-800 dark:text-neutral-200">
                  Platform
                </label>
                <select
                  id="course-platform"
                  value={form.platform}
                  onChange={(e) => setForm({ ...form, platform: e.target.value })}
                  className={inputClass}
                >
                  {PLATFORMS.map((p) => (
                    <option key={p} value={p} className="bg-white dark:bg-black text-neutral-800 dark:text-neutral-200">
                      {p}
                    </option>
                  ))}
                </select>
                <FieldError message={fieldErrors.platform} />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="course-url" className="mb-1.5 block text-sm font-medium text-neutral-800 dark:text-neutral-200">
                  Course URL
                </label>
                <input
                  id="course-url"
                  type="url"
                  value={form.course_url}
                  onChange={(e) => setForm({ ...form, course_url: e.target.value })}
                  placeholder="https://example.com/course"
                  required
                  className={inputClass}
                />
                <FieldError message={fieldErrors.course_url} />
              </div>

              <div>
                <label htmlFor="course-progress" className="mb-1.5 block text-sm font-medium text-neutral-800 dark:text-neutral-200">
                  Progress (0–100%)
                </label>
                <input
                  id="course-progress"
                  type="number"
                  min={0}
                  max={100}
                  value={form.progress}
                  onChange={(e) => setForm({ ...form, progress: e.target.value })}
                  className={inputClass}
                />
                <FieldError message={fieldErrors.progress} />
              </div>
            </div>

            <div>
              <label htmlFor="course-description" className="mb-1.5 block text-sm font-medium text-neutral-800 dark:text-neutral-200">
                Description (optional, max 200 chars)
              </label>
              <textarea
                id="course-description"
                rows={2}
                maxLength={200}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="Brief notes about the course"
                className={inputClass}
              />
              <FieldError message={fieldErrors.description} />
            </div>

            <ErrorAlert message={formError} />

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="submit"
                disabled={submitting}
                className="rounded-md bg-neutral-800 dark:bg-neutral-200 px-4 py-2 text-sm font-semibold text-neutral-100 dark:text-neutral-900 transition-colors hover:bg-neutral-700 dark:hover:bg-neutral-300 disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-neutral-600 dark:focus:ring-neutral-400 focus:ring-offset-2 focus:ring-offset-white dark:focus:ring-offset-black"
              >
                {submitting ? 'Saving...' : editingId ? 'Save Changes' : 'Create Course'}
              </button>
              <button
                type="button"
                onClick={closeForm}
                className="rounded-md border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-black px-4 py-2 text-sm font-medium text-neutral-800 dark:text-neutral-200 hover:border-neutral-400 dark:hover:border-neutral-600 focus:outline-none focus:ring-2 focus:ring-neutral-600 dark:focus:ring-neutral-400"
              >
                Cancel
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Filters, Search, Ordering */}
      <section className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-black p-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label htmlFor="filter-search" className="mb-1 block text-xs font-medium text-neutral-500">
              Search
            </label>
            <input
              id="filter-search"
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value)
                setPage(1)
              }}
              placeholder="Search title or description"
              className={inputClass}
            />
          </div>

          <div>
            <label htmlFor="filter-platform" className="mb-1 block text-xs font-medium text-neutral-500">
              Platform
            </label>
            <select
              id="filter-platform"
              value={platform}
              onChange={(e) => {
                setPlatform(e.target.value)
                setPage(1)
              }}
              className={inputClass}
            >
              <option value="" className="bg-white dark:bg-black text-neutral-800 dark:text-neutral-200">All platforms</option>
              {PLATFORMS.map((p) => (
                <option key={p} value={p} className="bg-white dark:bg-black text-neutral-800 dark:text-neutral-200">{p}</option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="filter-status" className="mb-1 block text-xs font-medium text-neutral-500">
              Status
            </label>
            <select
              id="filter-status"
              value={status}
              onChange={(e) => {
                setStatus(e.target.value)
                setPage(1)
              }}
              className={inputClass}
            >
              <option value="" className="bg-white dark:bg-black text-neutral-800 dark:text-neutral-200">All statuses</option>
              {STATUS_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value} className="bg-white dark:bg-black text-neutral-800 dark:text-neutral-200">
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="filter-ordering" className="mb-1 block text-xs font-medium text-neutral-500">
              Sort by
            </label>
            <select
              id="filter-ordering"
              value={ordering}
              onChange={(e) => {
                setOrdering(e.target.value)
                setPage(1)
              }}
              className={inputClass}
            >
              <option value="-created_at" className="bg-white dark:bg-black text-neutral-800 dark:text-neutral-200">Newest first</option>
              <option value="created_at" className="bg-white dark:bg-black text-neutral-800 dark:text-neutral-200">Oldest first</option>
              <option value="-progress" className="bg-white dark:bg-black text-neutral-800 dark:text-neutral-200">Progress (high to low)</option>
              <option value="progress" className="bg-white dark:bg-black text-neutral-800 dark:text-neutral-200">Progress (low to high)</option>
              <option value="title" className="bg-white dark:bg-black text-neutral-800 dark:text-neutral-200">Title (A–Z)</option>
              <option value="-title" className="bg-white dark:bg-black text-neutral-800 dark:text-neutral-200">Title (Z–A)</option>
            </select>
          </div>
        </div>
      </section>

      <ErrorAlert message={error} />

      {loading ? (
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-black p-6 text-sm text-neutral-500">
          Loading courses...
        </div>
      ) : courses.length === 0 ? (
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-black p-8 text-center">
          <p className="text-sm text-neutral-500">
            No courses found matching your filters.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {courses.map((course) => (
            <article
              key={course.id}
              className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-black p-5"
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      to={`/courses/${course.id}`}
                      className="text-lg font-semibold text-neutral-800 dark:text-neutral-200 hover:underline focus:outline-none focus:ring-2 focus:ring-neutral-600 dark:focus:ring-neutral-400 rounded-sm"
                    >
                      {course.title}
                    </Link>
                    <span className="rounded border border-neutral-200 dark:border-neutral-800 px-2 py-0.5 text-xs text-neutral-500">
                      {course.platform}
                    </span>
                    <span className="rounded border border-neutral-200 dark:border-neutral-800 px-2 py-0.5 text-xs text-neutral-800 dark:text-neutral-200">
                      {STATUS_LABELS[course.status] || course.status}
                    </span>
                  </div>

                  {course.description && (
                    <p className="text-sm text-neutral-500">{course.description}</p>
                  )}

                  <a
                    href={course.course_url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-block text-xs text-neutral-500 underline underline-offset-4 hover:text-neutral-800 dark:hover:text-neutral-200 focus:outline-none focus:ring-2 focus:ring-neutral-600 dark:focus:ring-neutral-400 rounded-sm"
                  >
                    {course.course_url}
                  </a>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    to={`/courses/${course.id}`}
                    className="rounded-md border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-black px-3 py-1.5 text-xs font-medium text-neutral-800 dark:text-neutral-200 hover:border-neutral-400 dark:hover:border-neutral-600 focus:outline-none focus:ring-2 focus:ring-neutral-600 dark:focus:ring-neutral-400"
                  >
                    Details
                  </Link>
                  <button
                    type="button"
                    onClick={() => openEdit(course)}
                    className="rounded-md border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-black px-3 py-1.5 text-xs font-medium text-neutral-800 dark:text-neutral-200 hover:border-neutral-400 dark:hover:border-neutral-600 focus:outline-none focus:ring-2 focus:ring-neutral-600 dark:focus:ring-neutral-400"
                  >
                    Edit
                  </button>
                  {confirmDeleteId === course.id ? (
                    <>
                      <button
                        type="button"
                        disabled={busyId === course.id}
                        onClick={() => handleDelete(course.id)}
                        className="rounded-md bg-neutral-800 dark:bg-neutral-200 px-3 py-1.5 text-xs font-semibold text-neutral-100 dark:text-neutral-900 hover:bg-neutral-700 dark:hover:bg-neutral-300 disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-neutral-600 dark:focus:ring-neutral-400"
                      >
                        Confirm Delete
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="rounded-md border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-black px-3 py-1.5 text-xs font-medium text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200 focus:outline-none focus:ring-2 focus:ring-neutral-600 dark:focus:ring-neutral-400"
                      >
                        Cancel
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(course.id)}
                      className="rounded-md border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-black px-3 py-1.5 text-xs font-medium text-neutral-500 hover:border-neutral-400 dark:hover:border-neutral-600 hover:text-neutral-800 dark:hover:text-neutral-200 focus:outline-none focus:ring-2 focus:ring-neutral-600 dark:focus:ring-neutral-400"
                    >
                      Delete
                    </button>
                  )}
                </div>
              </div>

              <div className="mt-4 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-neutral-500">Progress</span>
                  <span className="font-medium text-neutral-800 dark:text-neutral-200">{course.progress}%</span>
                </div>
                <ProgressBar value={course.progress} label={`${course.title} progress`} />
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={busyId === course.id || course.progress <= 0}
                    onClick={() => handleQuickProgress(course.id, course.progress - 10)}
                    className="rounded border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-black px-2.5 py-1 text-xs text-neutral-800 dark:text-neutral-200 hover:border-neutral-400 dark:hover:border-neutral-600 disabled:opacity-40 focus:outline-none focus:ring-2 focus:ring-neutral-600 dark:focus:ring-neutral-400"
                  >
                    -10%
                  </button>
                  <button
                    type="button"
                    disabled={busyId === course.id || course.progress >= 100}
                    onClick={() => handleQuickProgress(course.id, course.progress + 10)}
                    className="rounded border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-black px-2.5 py-1 text-xs text-neutral-800 dark:text-neutral-200 hover:border-neutral-400 dark:hover:border-neutral-600 disabled:opacity-40 focus:outline-none focus:ring-2 focus:ring-neutral-600 dark:focus:ring-neutral-400"
                  >
                    +10%
                  </button>
                  <button
                    type="button"
                    disabled={busyId === course.id || course.progress === 100}
                    onClick={() => handleQuickProgress(course.id, 100)}
                    className="rounded border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-black px-2.5 py-1 text-xs text-neutral-800 dark:text-neutral-200 hover:border-neutral-400 dark:hover:border-neutral-600 disabled:opacity-40 focus:outline-none focus:ring-2 focus:ring-neutral-600 dark:focus:ring-neutral-400"
                  >
                    Mark 100%
                  </button>
                </div>
              </div>
            </article>
          ))}

          <Pagination
            page={page}
            count={count}
            hasNext={hasNext}
            hasPrevious={hasPrevious}
            onPageChange={setPage}
          />
        </div>
      )}
    </div>
  )
}

export default Courses
