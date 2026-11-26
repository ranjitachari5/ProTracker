import { useCallback, useEffect, useState } from 'react'
import {
  getLearningSessions,
  createLearningSession,
  updateLearningSession,
  deleteLearningSession,
} from '../services/learningSessionService'
import { getAllCourses } from '../services/courseService'
import { parseApiError } from '../services/errorUtils'
import { ErrorAlert, FieldError } from '../components/Alert'
import Pagination from '../components/Pagination'

const todayISO = () => new Date().toISOString().slice(0, 10)

const emptyForm = {
  course: '',
  duration_minutes: 30,
  learning_date: todayISO(),
  notes: '',
}

function LearningSessions() {
  const [sessions, setSessions] = useState([])
  const [courses, setCourses] = useState([])
  const [page, setPage] = useState(1)
  const [count, setCount] = useState(0)
  const [hasNext, setHasNext] = useState(false)
  const [hasPrevious, setHasPrevious] = useState(false)

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const [showForm, setShowForm] = useState(false)
  const [editingId, setEditingId] = useState(null)
  const [form, setForm] = useState(emptyForm)
  const [formError, setFormError] = useState('')
  const [fieldErrors, setFieldErrors] = useState({})
  const [submitting, setSubmitting] = useState(false)
  const [confirmDeleteId, setConfirmDeleteId] = useState(null)

  useEffect(() => {
    getAllCourses()
      .then(setCourses)
      .catch(() => {})
  }, [])

  const fetchSessions = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const data = await getLearningSessions({ page })
      setSessions(data.results || [])
      setCount(data.count || 0)
      setHasNext(Boolean(data.next))
      setHasPrevious(Boolean(data.previous))
    } catch (err) {
      const parsed = parseApiError(err, 'Unable to load learning sessions.')
      setError(parsed.message)
    } finally {
      setLoading(false)
    }
  }, [page])

  useEffect(() => {
    let active = true
    getLearningSessions({ page })
      .then((data) => {
        if (!active) return
        setSessions(data.results || [])
        setCount(data.count || 0)
        setHasNext(Boolean(data.next))
        setHasPrevious(Boolean(data.previous))
        setError('')
      })
      .catch((err) => {
        if (!active) return
        const parsed = parseApiError(err, 'Unable to load learning sessions.')
        setError(parsed.message)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [page])

  const openCreate = () => {
    setEditingId(null)
    setForm({ ...emptyForm, learning_date: todayISO() })
    setFormError('')
    setFieldErrors({})
    setShowForm(true)
  }

  const openEdit = (session) => {
    setEditingId(session.id)
    setForm({
      course: session.course ? String(session.course) : '',
      duration_minutes: session.duration_minutes,
      learning_date: session.learning_date,
      notes: session.notes || '',
    })
    setFormError('')
    setFieldErrors({})
    setShowForm(true)
  }

  const closeForm = () => {
    setShowForm(false)
    setEditingId(null)
    setFormError('')
    setFieldErrors({})
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    setFormError('')
    setFieldErrors({})

    const minutes = Number(form.duration_minutes)
    const localErrors = {}
    if (Number.isNaN(minutes) || minutes < 1) {
      localErrors.duration_minutes = 'Duration must be at least 1 minute.'
    }
    if (!form.learning_date) {
      localErrors.learning_date = 'Learning date is required.'
    }

    if (Object.keys(localErrors).length > 0) {
      setFieldErrors(localErrors)
      setFormError('Please fix the highlighted fields.')
      return
    }

    setSubmitting(true)
    try {
      const payload = {
        course: form.course ? Number(form.course) : null,
        duration_minutes: minutes,
        learning_date: form.learning_date,
        notes: form.notes.trim(),
      }

      if (editingId) {
        await updateLearningSession(editingId, payload)
      } else {
        await createLearningSession(payload)
      }

      closeForm()
      await fetchSessions()
    } catch (err) {
      const parsed = parseApiError(err, 'Unable to save learning session.')
      setFormError(parsed.message)
      setFieldErrors(parsed.fieldErrors)
    } finally {
      setSubmitting(false)
    }
  }

  const handleDelete = async (id) => {
    setError('')
    try {
      await deleteLearningSession(id)
      setConfirmDeleteId(null)
      if (sessions.length === 1 && page > 1) {
        setPage((p) => p - 1)
      } else {
        await fetchSessions()
      }
    } catch (err) {
      const parsed = parseApiError(err, 'Unable to delete learning session.')
      setError(parsed.message)
    }
  }

  const inputClass =
    'w-full rounded-md border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-black px-3 py-2 text-sm text-neutral-800 dark:text-neutral-200 placeholder-neutral-500 transition-colors focus:border-neutral-600 dark:focus:border-neutral-400 focus:outline-none focus:ring-1 focus:ring-neutral-600 dark:focus:ring-neutral-400'

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-neutral-200 dark:border-neutral-800 pb-5">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-neutral-800 dark:text-neutral-200">Learning Sessions</h1>
          <p className="mt-1 text-sm text-neutral-500">
            Log study time toward your courses and daily learning goals.
          </p>
        </div>

        <button
          type="button"
          onClick={showForm ? closeForm : openCreate}
          className="rounded-md bg-neutral-800 dark:bg-neutral-200 px-4 py-2 text-sm font-semibold text-neutral-100 dark:text-neutral-900 transition-colors hover:bg-neutral-700 dark:hover:bg-neutral-300 focus:outline-none focus:ring-2 focus:ring-neutral-600 dark:focus:ring-neutral-400 focus:ring-offset-2 focus:ring-offset-white dark:focus:ring-offset-black"
        >
          {showForm ? 'Cancel' : 'Log Session'}
        </button>
      </div>

      {showForm && (
        <section className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-black p-6">
          <h2 className="text-lg font-semibold text-neutral-800 dark:text-neutral-200">
            {editingId ? 'Edit Learning Session' : 'New Learning Session'}
          </h2>

          <form onSubmit={handleSubmit} className="mt-4 space-y-4" noValidate>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label htmlFor="session-course" className="mb-1.5 block text-sm font-medium text-neutral-800 dark:text-neutral-200">
                  Course (optional)
                </label>
                <select
                  id="session-course"
                  value={form.course}
                  onChange={(e) => setForm({ ...form, course: e.target.value })}
                  className={inputClass}
                >
                  <option value="" className="bg-white dark:bg-black text-neutral-800 dark:text-neutral-200">General / No course</option>
                  {courses.map((course) => (
                    <option key={course.id} value={course.id} className="bg-white dark:bg-black text-neutral-800 dark:text-neutral-200">
                      {course.title}
                    </option>
                  ))}
                </select>
                <FieldError message={fieldErrors.course} />
              </div>

              <div>
                <label htmlFor="session-duration" className="mb-1.5 block text-sm font-medium text-neutral-800 dark:text-neutral-200">
                  Duration (minutes)
                </label>
                <input
                  id="session-duration"
                  type="number"
                  min={1}
                  value={form.duration_minutes}
                  onChange={(e) => setForm({ ...form, duration_minutes: e.target.value })}
                  required
                  className={inputClass}
                />
                <FieldError message={fieldErrors.duration_minutes} />
              </div>

              <div>
                <label htmlFor="session-date" className="mb-1.5 block text-sm font-medium text-neutral-800 dark:text-neutral-200">
                  Date
                </label>
                <input
                  id="session-date"
                  type="date"
                  value={form.learning_date}
                  onChange={(e) => setForm({ ...form, learning_date: e.target.value })}
                  required
                  className={inputClass}
                />
                <FieldError message={fieldErrors.learning_date} />
              </div>
            </div>

            <div>
              <label htmlFor="session-notes" className="mb-1.5 block text-sm font-medium text-neutral-800 dark:text-neutral-200">
                Notes (optional)
              </label>
              <textarea
                id="session-notes"
                rows={2}
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                placeholder="What did you cover in this session?"
                className={inputClass}
              />
              <FieldError message={fieldErrors.notes} />
            </div>

            <ErrorAlert message={formError} />

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="submit"
                disabled={submitting}
                className="rounded-md bg-neutral-800 dark:bg-neutral-200 px-4 py-2 text-sm font-semibold text-neutral-100 dark:text-neutral-900 hover:bg-neutral-700 dark:hover:bg-neutral-300 disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-neutral-600 dark:focus:ring-neutral-400"
              >
                {submitting ? 'Saving...' : editingId ? 'Save Changes' : 'Save Session'}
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

      <ErrorAlert message={error} />

      {loading ? (
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-black p-6 text-sm text-neutral-500">
          Loading learning sessions...
        </div>
      ) : sessions.length === 0 ? (
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-black p-8 text-center text-sm text-neutral-500">
          No learning sessions logged yet.
        </div>
      ) : (
        <div className="space-y-4">
          {sessions.map((session) => (
            <article
              key={session.id}
              className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-black p-5"
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-base font-semibold text-neutral-800 dark:text-neutral-200">
                      {session.duration_minutes} min
                    </span>
                    <span className="rounded border border-neutral-200 dark:border-neutral-800 px-2 py-0.5 text-xs text-neutral-500">
                      {session.learning_date}
                    </span>
                    {session.course_title && (
                      <span className="rounded border border-neutral-200 dark:border-neutral-800 px-2 py-0.5 text-xs text-neutral-800 dark:text-neutral-200">
                        {session.course_title}
                      </span>
                    )}
                  </div>
                  {session.notes && (
                    <p className="text-sm text-neutral-500">{session.notes}</p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openEdit(session)}
                    className="rounded-md border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-black px-3 py-1.5 text-xs font-medium text-neutral-800 dark:text-neutral-200 hover:border-neutral-400 dark:hover:border-neutral-600 focus:outline-none focus:ring-2 focus:ring-neutral-600 dark:focus:ring-neutral-400"
                  >
                    Edit
                  </button>
                  {confirmDeleteId === session.id ? (
                    <>
                      <button
                        type="button"
                        onClick={() => handleDelete(session.id)}
                        className="rounded-md bg-neutral-800 dark:bg-neutral-200 px-3 py-1.5 text-xs font-semibold text-neutral-100 dark:text-neutral-900 hover:bg-neutral-700 dark:hover:bg-neutral-300 focus:outline-none focus:ring-2 focus:ring-neutral-600 dark:focus:ring-neutral-400"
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
                      onClick={() => setConfirmDeleteId(session.id)}
                      className="rounded-md border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-black px-3 py-1.5 text-xs font-medium text-neutral-500 hover:border-neutral-400 dark:hover:border-neutral-600 hover:text-neutral-800 dark:hover:text-neutral-200 focus:outline-none focus:ring-2 focus:ring-neutral-600 dark:focus:ring-neutral-400"
                    >
                      Delete
                    </button>
                  )}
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

export default LearningSessions
