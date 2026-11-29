import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  getCourses,
  createCourse,
  updateCourse,
  patchCourse,
  deleteCourse,
} from '../services/courseService'
import { parseApiError } from '../services/errorUtils'
import { ErrorAlert, FieldError } from '../components/Alert'
import { Card, CardContent, CardHeader } from '../components/ui/Card'
import Badge from '../components/ui/Badge'
import Button from '../components/ui/Button'
import EmptyState from '../components/ui/EmptyState'
import PageHeader from '../components/ui/PageHeader'
import Pagination from '../components/Pagination'
import ProgressBar from '../components/ProgressBar'

const PLATFORMS = ['Youtube', 'Udemy', 'Coursera', 'Others']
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
  const [searchParams, setSearchParams] = useSearchParams()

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

  const [showForm, setShowForm] = useState(() => searchParams.get('new') === '1')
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
    if (searchParams.get('new')) {
      searchParams.delete('new')
      setSearchParams(searchParams, { replace: true })
    }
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
    'w-full rounded-md border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 px-3 py-2 text-sm text-neutral-900 dark:text-neutral-100 placeholder-neutral-400 transition-colors focus:border-neutral-900 dark:focus:border-neutral-100 focus:outline-none focus:ring-2 focus:ring-neutral-900/10 dark:focus:ring-neutral-100/20'

  return (
    <div className="space-y-6">
      <PageHeader
        title="Courses"
        description="Track courses across YouTube, Udemy, Coursera, and others."
        actions={
          <Button
            variant={showForm ? 'secondary' : 'primary'}
            onClick={showForm ? closeForm : openCreate}
          >
            {showForm ? 'Cancel' : 'Add Course'}
          </Button>
        }
      />

      {showForm && (
        <Card>
          <CardHeader title={editingId ? 'Edit Course' : 'New Course'} />
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="course-title" className="mb-1.5 block text-sm font-medium text-neutral-900 dark:text-neutral-100">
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
                  <label htmlFor="course-platform" className="mb-1.5 block text-sm font-medium text-neutral-900 dark:text-neutral-100">
                    Platform
                  </label>
                  <select
                    id="course-platform"
                    value={form.platform}
                    onChange={(e) => setForm({ ...form, platform: e.target.value })}
                    className={inputClass}
                  >
                    {PLATFORMS.map((p) => (
                      <option key={p} value={p}>{p}</option>
                    ))}
                  </select>
                  <FieldError message={fieldErrors.platform} />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="course-url" className="mb-1.5 block text-sm font-medium text-neutral-900 dark:text-neutral-100">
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
                  <label htmlFor="course-progress" className="mb-1.5 block text-sm font-medium text-neutral-900 dark:text-neutral-100">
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
                <label htmlFor="course-description" className="mb-1.5 block text-sm font-medium text-neutral-900 dark:text-neutral-100">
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

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <Button type="submit" disabled={submitting}>
                  {submitting ? 'Saving...' : editingId ? 'Save Changes' : 'Create Course'}
                </Button>
                <Button variant="secondary" onClick={closeForm}>
                  Cancel
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Filters */}
      <Card>
        <CardContent className="p-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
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
                <option value="">All platforms</option>
                {PLATFORMS.map((p) => (
                  <option key={p} value={p}>{p}</option>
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
                <option value="">All statuses</option>
                {STATUS_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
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
                <option value="-created_at">Newest first</option>
                <option value="created_at">Oldest first</option>
                <option value="-progress">Progress (high to low)</option>
                <option value="progress">Progress (low to high)</option>
                <option value="title">Title (A–Z)</option>
                <option value="-title">Title (Z–A)</option>
              </select>
            </div>
          </div>
        </CardContent>
      </Card>

      <ErrorAlert message={error} />

      {loading ? (
        <Card>
          <CardContent className="text-sm text-neutral-500">
            Loading courses...
          </CardContent>
        </Card>
      ) : courses.length === 0 ? (
        <EmptyState
          title="No courses found"
          description="No courses match your current filters."
          action={<Button onClick={openCreate}>Add Course</Button>}
        />
      ) : (
        <>
          <div className="space-y-4">
            {courses.map((course) => (
              <Card key={course.id}>
                <CardContent className="space-y-4 p-5">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Link
                          to={`/courses/${course.id}`}
                          className="text-base font-semibold text-neutral-900 dark:text-neutral-100 hover:underline"
                        >
                          {course.title}
                        </Link>
                        <Badge>{course.platform}</Badge>
                        <Badge tone={course.status === 'completed' ? 'solid' : 'neutral'}>
                          {STATUS_LABELS[course.status] || course.status}
                        </Badge>
                      </div>

                      {course.description && (
                        <p className="text-sm text-neutral-500">{course.description}</p>
                      )}

                      <a
                        href={course.course_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-block max-w-full truncate text-xs text-neutral-500 underline underline-offset-4 hover:text-neutral-900 dark:hover:text-neutral-100"
                      >
                        {course.course_url}
                      </a>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        to={`/courses/${course.id}`}
                        className="inline-flex h-8 items-center rounded-md border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 px-3 text-xs font-medium text-neutral-900 dark:text-neutral-100 hover:bg-neutral-50 dark:hover:bg-neutral-900"
                      >
                        Details
                      </Link>
                      <Button variant="secondary" size="sm" onClick={() => openEdit(course)}>
                        Edit
                      </Button>
                      {confirmDeleteId === course.id ? (
                        <>
                          <Button
                            variant="danger"
                            size="sm"
                            disabled={busyId === course.id}
                            onClick={() => handleDelete(course.id)}
                          >
                            Confirm Delete
                          </Button>
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => setConfirmDeleteId(null)}
                          >
                            Cancel
                          </Button>
                        </>
                      ) : (
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setConfirmDeleteId(course.id)}
                          className="text-red-600 hover:bg-red-50 hover:text-red-700"
                        >
                          Delete
                        </Button>
                      )}
                    </div>
                  </div>

                  <div className="space-y-2 border-t border-neutral-200 dark:border-neutral-800 pt-4">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-neutral-500">Progress</span>
                      <span className="font-medium text-neutral-900 dark:text-neutral-100">{course.progress}%</span>
                    </div>
                    <ProgressBar value={course.progress} label={`${course.title} progress`} />
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={busyId === course.id || course.progress <= 0}
                        onClick={() => handleQuickProgress(course.id, course.progress - 10)}
                      >
                        -10%
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={busyId === course.id || course.progress >= 100}
                        onClick={() => handleQuickProgress(course.id, course.progress + 10)}
                      >
                        +10%
                      </Button>
                      <Button
                        variant="secondary"
                        size="sm"
                        disabled={busyId === course.id || course.progress === 100}
                        onClick={() => handleQuickProgress(course.id, 100)}
                      >
                        Mark 100%
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>

          <Pagination
            page={page}
            count={count}
            hasNext={hasNext}
            hasPrevious={hasPrevious}
            onPageChange={setPage}
          />
        </>
      )}
    </div>
  )
}

export default Courses
