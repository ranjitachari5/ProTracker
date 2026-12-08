import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  getCourse,
  patchCourse,
  updateCourse,
  deleteCourse,
  getCourseLessons,
  addCourseLesson,
  toggleCourseLesson,
  deleteCourseLesson,
  importYouTubeLessons,
} from '../services/courseService'
import { getProgressHistory } from '../services/progressService'
import { getLearningSessions } from '../services/learningSessionService'
import { parseApiError } from '../services/errorUtils'
import { ErrorAlert, FieldError } from '../components/Alert'
import { Card, CardContent, CardHeader } from '../components/ui/Card'
import Badge from '../components/ui/Badge'
import Button from '../components/ui/Button'
import Pagination from '../components/Pagination'
import ProgressBar from '../components/ProgressBar'

const PLATFORMS = ['Youtube', 'Udemy', 'Coursera', 'Others']
const STATUS_LABELS = {
  not_started: 'Not Started',
  in_progress: 'In Progress',
  completed: 'Completed',
}

function formatDuration(seconds) {
  if (!seconds) return ''
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = seconds % 60
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
  }
  return `${m}:${String(s).padStart(2, '0')}`
}

function CourseDetail() {
  const { id } = useParams()
  const navigate = useNavigate()

  const [course, setCourse] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const [editing, setEditing] = useState(false)
  const [form, setForm] = useState({
    title: '',
    description: '',
    platform: 'Youtube',
    course_url: '',
    progress: 0,
  })
  const [formError, setFormError] = useState('')
  const [fieldErrors, setFieldErrors] = useState({})
  const [saving, setSaving] = useState(false)

  const [quickProgress, setQuickProgress] = useState(0)
  const [patching, setPatching] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)

  const [lessons, setLessons] = useState([])
  const [newLessonTitle, setNewLessonTitle] = useState('')
  const [importing, setImporting] = useState(false)
  const [importMessage, setImportMessage] = useState('')
  const [lessonError, setLessonError] = useState('')
  const [busyLessonId, setBusyLessonId] = useState(null)
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  )

  useEffect(() => {
    const handleOnline = () => setIsOnline(true)
    const handleOffline = () => setIsOnline(false)
    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  }, [])

  const [relatedSessions, setRelatedSessions] = useState([])

  const [history, setHistory] = useState([])
  const [historyCount, setHistoryCount] = useState(0)
  const [historyPage, setHistoryPage] = useState(1)
  const [historyNext, setHistoryNext] = useState(false)
  const [historyPrev, setHistoryPrev] = useState(false)

  const loadHistory = useCallback(async () => {
    try {
      const data = await getProgressHistory({ course: id, page: historyPage })
      setHistory(data.results || [])
      setHistoryCount(data.count || 0)
      setHistoryNext(Boolean(data.next))
      setHistoryPrev(Boolean(data.previous))
    } catch {
      // keep course view usable even if history fails
    }
  }, [id, historyPage])

  const loadSessions = useCallback(async () => {
    try {
      const data = await getLearningSessions({ page: 1 })
      setRelatedSessions(
        (data.results || []).filter((s) => String(s.course) === String(id))
      )
    } catch {
      // optional supplementary panel
    }
  }, [id])

  useEffect(() => {
    let active = true
    Promise.all([
      getCourse(id),
      getCourseLessons(id),
      getLearningSessions({ page: 1 }).catch(() => ({ results: [] })),
    ])
      .then(([data, lessonData, sessionsData]) => {
        if (!active) return
        setCourse(data)
        setLessons(lessonData || [])
        setQuickProgress(data.progress)
        setForm({
          title: data.title,
          description: data.description || '',
          platform: data.platform,
          course_url: data.course_url,
          progress: data.progress,
        })
        setRelatedSessions(
          (sessionsData.results || []).filter((s) => String(s.course) === String(id))
        )
        setError('')
      })
      .catch((err) => {
        if (!active) return
        const parsed = parseApiError(err, 'Unable to load course.')
        setError(parsed.message)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [id])

  useEffect(() => {
    let active = true
    getProgressHistory({ course: id, page: historyPage })
      .then((data) => {
        if (!active) return
        setHistory(data.results || [])
        setHistoryCount(data.count || 0)
        setHistoryNext(Boolean(data.next))
        setHistoryPrev(Boolean(data.previous))
      })
      .catch(() => { })
    return () => {
      active = false
    }
  }, [id, historyPage])

  const handlePatchProgress = async (event) => {
    event.preventDefault()
    setPatching(true)
    setError('')
    try {
      const updated = await patchCourse(id, { progress: Number(quickProgress) })
      setCourse(updated)
      setForm((prev) => ({ ...prev, progress: updated.progress }))
      await loadHistory()
    } catch (err) {
      const parsed = parseApiError(err, 'Unable to update progress.')
      setError(parsed.message)
    } finally {
      setPatching(false)
    }
  }

  const handleSaveEdit = async (event) => {
    event.preventDefault()
    setFormError('')
    setFieldErrors({})
    setSaving(true)
    try {
      const updated = await updateCourse(id, {
        title: form.title.trim(),
        description: form.description.trim(),
        platform: form.platform,
        course_url: form.course_url.trim(),
        progress: Number(form.progress),
      })
      setCourse(updated)
      setQuickProgress(updated.progress)
      setEditing(false)
      await loadHistory()
    } catch (err) {
      const parsed = parseApiError(err, 'Unable to update course.')
      setFormError(parsed.message)
      setFieldErrors(parsed.fieldErrors)
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    setError('')
    try {
      await deleteCourse(id)
      navigate('/courses', { replace: true })
    } catch (err) {
      const parsed = parseApiError(err, 'Unable to delete course.')
      setError(parsed.message)
    }
  }

  const handleImportYouTube = async () => {
    setImporting(true)
    setLessonError('')
    setImportMessage('')
    try {
      const data = await importYouTubeLessons(course.id, course.course_url)
      setCourse(data.course)
      setLessons(data.lessons || [])
      setQuickProgress(data.course.progress)
      setImportMessage(
        data.imported_count > 0
          ? `Imported ${data.imported_count} lesson(s) from YouTube.`
          : 'All YouTube lessons are already imported.'
      )
      await loadHistory()
    } catch (err) {
      const parsed = parseApiError(err, 'Unable to import YouTube lessons.')
      setLessonError(parsed.message)
    } finally {
      setImporting(false)
    }
  }

  const handleAddLesson = async (event) => {
    event.preventDefault()
    if (!newLessonTitle.trim()) return
    setLessonError('')
    try {
      const data = await addCourseLesson(course.id, {
        title: newLessonTitle.trim(),
        order: lessons.length + 1,
      })
      setLessons((prev) => [...prev, data.lesson])
      setCourse(data.course)
      setQuickProgress(data.course.progress)
      setNewLessonTitle('')
      await loadHistory()
    } catch (err) {
      const parsed = parseApiError(err, 'Unable to add lesson.')
      setLessonError(parsed.message)
    }
  }

  const handleToggleLesson = async (lesson) => {
    setBusyLessonId(lesson.id)
    setLessonError('')
    setImportMessage('')
    try {
      const data = await toggleCourseLesson(
        course.id,
        lesson.id,
        !lesson.is_completed
      )
      setLessons((prev) =>
        prev.map((item) => (item.id === lesson.id ? data.lesson : item))
      )
      setCourse(data.course)
      setQuickProgress(data.course.progress)
      if (data.logged_minutes > 0) {
        setImportMessage(
          `Auto-logged ${data.logged_minutes} min learning session for "${lesson.title}".`
        )
        await loadSessions()
      }
      await loadHistory()
    } catch (err) {
      const parsed = parseApiError(err, 'Unable to update lesson.')
      setLessonError(parsed.message)
    } finally {
      setBusyLessonId(null)
    }
  }

  const handleDeleteLesson = async (lessonId) => {
    setBusyLessonId(lessonId)
    setLessonError('')
    try {
      const data = await deleteCourseLesson(course.id, lessonId)
      setLessons((prev) => prev.filter((item) => item.id !== lessonId))
      setCourse(data.course)
      setQuickProgress(data.course.progress)
      await loadHistory()
    } catch (err) {
      const parsed = parseApiError(err, 'Unable to delete lesson.')
      setLessonError(parsed.message)
    } finally {
      setBusyLessonId(null)
    }
  }

  const inputClass =
    'w-full rounded-md border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 px-3 py-2 text-sm text-neutral-900 dark:text-neutral-100 placeholder-neutral-400 transition-colors focus:border-neutral-900 dark:focus:border-neutral-100 focus:outline-none focus:ring-2 focus:ring-neutral-900/10 dark:focus:ring-neutral-100/20'

  if (loading) {
    return (
      <Card>
        <CardContent className="text-sm text-neutral-500">
          Loading course details...
        </CardContent>
      </Card>
    )
  }

  if (error && !course) {
    return (
      <div className="space-y-4">
        <ErrorAlert message={error} />
        <Link
          to="/courses"
          className="inline-flex h-9 items-center rounded-md border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 px-4 text-sm font-medium text-neutral-900 dark:text-neutral-100 hover:bg-neutral-50 dark:hover:bg-neutral-900"
        >
          Back to Courses
        </Link>
      </div>
    )
  }

  const completedLessonsCount = lessons.filter((l) => l.is_completed).length

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-neutral-200 dark:border-neutral-800 pb-4">
        <div className="space-y-1.5">
          <Link
            to="/courses"
            className="text-xs font-medium text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100"
          >
            &larr; Back to Courses
          </Link>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold tracking-tight text-neutral-900 dark:text-neutral-100 sm:text-2xl">
              {course.title}
            </h1>
            <Badge>{course.platform}</Badge>
            <Badge tone={course.status === 'completed' ? 'solid' : 'neutral'}>
              {STATUS_LABELS[course.status] || course.status}
            </Badge>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" onClick={() => setEditing((prev) => !prev)}>
            {editing ? 'Close Edit' : 'Edit Course'}
          </Button>

          {confirmDelete ? (
            <>
              <Button variant="danger" onClick={handleDelete}>
                Confirm Delete
              </Button>
              <Button variant="secondary" onClick={() => setConfirmDelete(false)}>
                Cancel
              </Button>
            </>
          ) : (
            <Button
              variant="ghost"
              onClick={() => setConfirmDelete(true)}
              className="text-red-600 hover:bg-red-50 hover:text-red-700"
            >
              Delete
            </Button>
          )}
        </div>
      </div>

      <ErrorAlert message={error} />

      {editing ? (
        <Card>
          <CardHeader title="Edit Course" />
          <CardContent>
            <form onSubmit={handleSaveEdit} className="space-y-4" noValidate>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="detail-title" className="mb-1.5 block text-sm font-medium text-neutral-900 dark:text-neutral-100">
                    Title
                  </label>
                  <input
                    id="detail-title"
                    type="text"
                    maxLength={60}
                    value={form.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                    className={inputClass}
                  />
                  <FieldError message={fieldErrors.title} />
                </div>

                <div>
                  <label htmlFor="detail-platform" className="mb-1.5 block text-sm font-medium text-neutral-900 dark:text-neutral-100">
                    Platform
                  </label>
                  <select
                    id="detail-platform"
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
                  <label htmlFor="detail-url" className="mb-1.5 block text-sm font-medium text-neutral-900 dark:text-neutral-100">
                    Course URL
                  </label>
                  <input
                    id="detail-url"
                    type="url"
                    value={form.course_url}
                    onChange={(e) => setForm({ ...form, course_url: e.target.value })}
                    className={inputClass}
                  />
                  <FieldError message={fieldErrors.course_url} />
                </div>

                <div>
                  <label htmlFor="detail-progress" className="mb-1.5 block text-sm font-medium text-neutral-900 dark:text-neutral-100">
                    Progress (%)
                  </label>
                  <input
                    id="detail-progress"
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
                <label htmlFor="detail-description" className="mb-1.5 block text-sm font-medium text-neutral-900 dark:text-neutral-100">
                  Description
                </label>
                <textarea
                  id="detail-description"
                  rows={2}
                  maxLength={200}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  className={inputClass}
                />
                <FieldError message={fieldErrors.description} />
              </div>

              <ErrorAlert message={formError} />

              <Button type="submit" disabled={saving}>
                {saving ? 'Saving...' : 'Save Changes'}
              </Button>
            </form>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardContent className="space-y-5">
            {course.description && (
              <p className="text-sm text-neutral-500">{course.description}</p>
            )}

            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span className="font-medium text-neutral-900 dark:text-neutral-100">
                  Course Progress
                  {course.total_duration_seconds > 0 && (
                    <span className="ml-2 text-xs font-normal text-neutral-500">
                      ({formatDuration(course.watched_duration_seconds)} / {formatDuration(course.total_duration_seconds)} watched)
                    </span>
                  )}
                </span>
                <span className="font-semibold text-neutral-900 dark:text-neutral-100">{course.progress}%</span>
              </div>
              <ProgressBar value={course.progress} label="Course progress" heightClass="h-2" />
            </div>

            <div className="grid grid-cols-1 gap-4 border-t border-neutral-200 dark:border-neutral-800 pt-4 text-sm sm:grid-cols-3">
              <div>
                <p className="text-xs font-medium text-neutral-500">Course URL</p>
                <a
                  href={course.course_url}
                  target="_blank"
                  rel="noreferrer"
                  className="mt-1 block truncate text-neutral-900 dark:text-neutral-100 underline underline-offset-4 hover:text-neutral-700 dark:hover:text-neutral-300"
                >
                  {course.course_url}
                </a>
              </div>
              <div>
                <p className="text-xs font-medium text-neutral-500">Created</p>
                <p className="mt-1 text-neutral-900 dark:text-neutral-100">
                  {new Date(course.created_at).toLocaleDateString()}
                </p>
              </div>
              <div>
                <p className="text-xs font-medium text-neutral-500">Completed</p>
                <p className="mt-1 text-neutral-900 dark:text-neutral-100">
                  {course.completed_at
                    ? new Date(course.completed_at).toLocaleDateString()
                    : '—'}
                </p>
              </div>
            </div>

            {lessons.length === 0 ? (
              <form
                onSubmit={handlePatchProgress}
                className="border-t border-neutral-200 dark:border-neutral-800 pt-5"
              >
                <div className="flex flex-wrap items-end justify-between gap-4">
                  <div className="min-w-[200px] flex-1">
                    <label
                      htmlFor="quick-progress"
                      className="mb-2 block text-sm font-medium text-neutral-900 dark:text-neutral-100"
                    >
                      Adjust Progress ({quickProgress}%)
                    </label>
                    <input
                      id="quick-progress"
                      type="range"
                      min={0}
                      max={100}
                      value={quickProgress}
                      onChange={(e) => setQuickProgress(e.target.value)}
                      className="w-full accent-neutral-900 dark:accent-neutral-100"
                    />
                  </div>

                  <Button type="submit" disabled={patching}>
                    {patching ? 'Updating...' : 'Save Progress'}
                  </Button>
                </div>
              </form>
            ) : (
              <p className="border-t border-neutral-200 dark:border-neutral-800 pt-4 text-xs text-neutral-500">
                {course.total_duration_seconds > 0
                  ? `Progress is weighted by video duration (${formatDuration(course.watched_duration_seconds)} / ${formatDuration(course.total_duration_seconds)} watched across ${completedLessonsCount}/${lessons.length} lessons).`
                  : `Progress is auto-calculated from completed lessons (${completedLessonsCount} / ${lessons.length}).`}
              </p>
            )}
          </CardContent>
        </Card>
      )}

      {/* Lessons & YouTube Import */}
      <Card>
        <CardHeader
          title={`Lessons (${completedLessonsCount}/${lessons.length})`}
          description="Check off lessons to automatically update course progress."
          action={
            course.platform === 'Youtube' && (
              <Button
                size="sm"
                onClick={handleImportYouTube}
                disabled={importing || !isOnline}
                title={
                  !isOnline
                    ? 'YouTube import requires an internet connection.'
                    : undefined
                }
              >
                {importing ? 'Importing...' : 'Import from YouTube'}
              </Button>
            )
          }
        />
        <CardContent className="space-y-4">
          {course.platform === 'Youtube' && !isOnline && (
            <p className="rounded-md border border-neutral-200 bg-neutral-50 px-3 py-2 text-xs text-neutral-600 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-400">
              YouTube import requires an internet connection. Previously imported lessons remain available offline.
            </p>
          )}
          <ErrorAlert message={lessonError} />

          {importMessage && (
            <p className="rounded-md border border-neutral-200 dark:border-neutral-800 bg-neutral-50 dark:bg-neutral-900 px-3 py-2 text-xs text-neutral-900 dark:text-neutral-100">
              {importMessage}
            </p>
          )}

          <form onSubmit={handleAddLesson} className="flex flex-wrap gap-2">
            <label htmlFor="new-lesson-title" className="sr-only">
              Add a lesson
            </label>
            <input
              id="new-lesson-title"
              type="text"
              value={newLessonTitle}
              onChange={(e) => setNewLessonTitle(e.target.value)}
              placeholder="Add a lesson manually..."
              className={`${inputClass} min-w-[200px] flex-1`}
            />
            <Button type="submit" variant="secondary" disabled={!newLessonTitle.trim()}>
              Add
            </Button>
          </form>

          {lessons.length === 0 ? (
            <p className="text-sm text-neutral-500">
              No lessons yet.
              {course.platform === 'Youtube'
                ? ' Click "Import from YouTube" to fetch playlist videos.'
                : ''}
            </p>
          ) : (
            <ul className="divide-y divide-neutral-200 dark:divide-neutral-800">
              {lessons.map((lesson) => (
                <li key={lesson.id} className="flex items-center justify-between gap-3 py-3">
                  <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-3">
                    <input
                      type="checkbox"
                      checked={lesson.is_completed}
                      disabled={busyLessonId === lesson.id}
                      onChange={() => handleToggleLesson(lesson)}
                      className="h-4 w-4 rounded border-neutral-300 dark:border-neutral-700 accent-neutral-900 dark:accent-neutral-100 focus:ring-2 focus:ring-neutral-900 dark:focus:ring-neutral-100"
                    />
                    <span
                      className={`truncate text-sm ${lesson.is_completed
                        ? 'text-neutral-400 dark:text-neutral-500 line-through'
                        : 'text-neutral-900 dark:text-neutral-100'
                        }`}
                    >
                      {lesson.title}
                    </span>
                  </label>

                  <div className="flex shrink-0 items-center gap-3">
                    {lesson.duration_seconds > 0 && (
                      <span className="text-xs text-neutral-500">
                        {formatDuration(lesson.duration_seconds)}
                      </span>
                    )}
                    <button
                      type="button"
                      disabled={busyLessonId === lesson.id}
                      onClick={() => handleDeleteLesson(lesson.id)}
                      aria-label={`Delete ${lesson.title}`}
                      className="rounded px-1.5 py-0.5 text-xs font-medium text-neutral-500 hover:text-red-600 disabled:opacity-40 focus:outline-none focus:ring-2 focus:ring-red-600"
                    >
                      Remove
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      {/* Related Sessions & Progress History */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Related Learning Sessions"
            action={
              <Link
                to="/sessions"
                className="text-xs font-medium text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100"
              >
                All sessions
              </Link>
            }
          />
          <CardContent>
            {relatedSessions.length === 0 ? (
              <p className="text-sm text-neutral-500">
                No recent sessions logged for this course yet.
              </p>
            ) : (
              <ul className="divide-y divide-neutral-200 dark:divide-neutral-800">
                {relatedSessions.map((session) => (
                  <li key={session.id} className="flex items-start justify-between gap-3 py-3 text-sm">
                    <div className="min-w-0">
                      <p className="font-medium text-neutral-900 dark:text-neutral-100">
                        {session.duration_minutes} minutes
                      </p>
                      {session.notes && (
                        <p className="mt-0.5 truncate text-xs text-neutral-500">
                          {session.notes}
                        </p>
                      )}
                    </div>
                    <span className="shrink-0 text-xs text-neutral-500">
                      {session.learning_date}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader title="Course Progress History" />
          <CardContent>
            {history.length === 0 ? (
              <p className="text-sm text-neutral-500">
                No progress records for this course yet.
              </p>
            ) : (
              <>
                <ul className="divide-y divide-neutral-200 dark:divide-neutral-800">
                  {history.map((item) => (
                    <li key={item.id} className="flex items-center justify-between py-3 text-sm">
                      <span className="text-neutral-500">
                        {new Date(item.recorded_at).toLocaleString()}
                      </span>
                      <span className="font-semibold text-neutral-900 dark:text-neutral-100">{item.progress}%</span>
                    </li>
                  ))}
                </ul>
                <Pagination
                  page={historyPage}
                  count={historyCount}
                  hasNext={historyNext}
                  hasPrevious={historyPrev}
                  onPageChange={setHistoryPage}
                />
              </>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

export default CourseDetail
