import { useCallback, useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  getLearningSessions,
  createLearningSession,
  updateLearningSession,
  deleteLearningSession,
} from '../services/learningSessionService'
import { getAllCourses } from '../services/courseService'
import { parseApiError } from '../services/errorUtils'
import { ErrorAlert, FieldError } from '../components/Alert'
import { Card, CardContent, CardHeader } from '../components/ui/Card'
import Badge from '../components/ui/Badge'
import Button from '../components/ui/Button'
import EmptyState from '../components/ui/EmptyState'
import PageHeader from '../components/ui/PageHeader'
import Pagination from '../components/Pagination'

const todayISO = () => new Date().toISOString().slice(0, 10)

const emptyForm = {
  course: '',
  duration_minutes: 30,
  learning_date: todayISO(),
  notes: '',
}

function LearningSessions() {
  const [searchParams, setSearchParams] = useSearchParams()

  const [sessions, setSessions] = useState([])
  const [courses, setCourses] = useState([])
  const [page, setPage] = useState(1)
  const [count, setCount] = useState(0)
  const [hasNext, setHasNext] = useState(false)
  const [hasPrevious, setHasPrevious] = useState(false)

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const [showForm, setShowForm] = useState(() => searchParams.get('new') === '1')
  const [editingId, setEditingId] = useState(null)
  const [form, setForm] = useState(emptyForm)
  const [formError, setFormError] = useState('')
  const [fieldErrors, setFieldErrors] = useState({})
  const [submitting, setSubmitting] = useState(false)
  const [confirmDeleteId, setConfirmDeleteId] = useState(null)

  useEffect(() => {
    getAllCourses()
      .then(setCourses)
      .catch(() => { })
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
    if (searchParams.get('new')) {
      searchParams.delete('new')
      setSearchParams(searchParams, { replace: true })
    }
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
    'w-full rounded-md border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 px-3 py-2 text-sm text-neutral-900 dark:text-neutral-100 placeholder-neutral-400 transition-colors focus:border-neutral-900 dark:focus:border-neutral-100 focus:outline-none focus:ring-2 focus:ring-neutral-900/10 dark:focus:ring-neutral-100/20'

  return (
    <div className="space-y-6">
      <PageHeader
        title="Learning Sessions"
        description="Log study time toward your courses and daily learning goals."
        actions={
          <Button
            variant={showForm ? 'secondary' : 'primary'}
            onClick={showForm ? closeForm : openCreate}
          >
            {showForm ? 'Cancel' : 'Log Session'}
          </Button>
        }
      />

      {showForm && (
        <Card>
          <CardHeader title={editingId ? 'Edit Learning Session' : 'New Learning Session'} />
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label htmlFor="session-course" className="mb-1.5 block text-sm font-medium text-neutral-900 dark:text-neutral-100">
                    Course (optional)
                  </label>
                  <select
                    id="session-course"
                    value={form.course}
                    onChange={(e) => setForm({ ...form, course: e.target.value })}
                    className={inputClass}
                  >
                    <option value="">General / No course</option>
                    {courses.map((course) => (
                      <option key={course.id} value={course.id}>
                        {course.title}
                      </option>
                    ))}
                  </select>
                  <FieldError message={fieldErrors.course} />
                </div>

                <div>
                  <label htmlFor="session-duration" className="mb-1.5 block text-sm font-medium text-neutral-900 dark:text-neutral-100">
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
                  <label htmlFor="session-date" className="mb-1.5 block text-sm font-medium text-neutral-900 dark:text-neutral-100">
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
                <label htmlFor="session-notes" className="mb-1.5 block text-sm font-medium text-neutral-900 dark:text-neutral-100">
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

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <Button type="submit" disabled={submitting}>
                  {submitting ? 'Saving...' : editingId ? 'Save Changes' : 'Save Session'}
                </Button>
                <Button variant="secondary" onClick={closeForm}>
                  Cancel
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      <ErrorAlert message={error} />

      {loading ? (
        <Card>
          <CardContent className="text-sm text-neutral-500">
            Loading learning sessions...
          </CardContent>
        </Card>
      ) : sessions.length === 0 ? (
        <EmptyState
          title="No learning sessions logged"
          description="Log your first study session to start tracking study time."
          action={<Button onClick={openCreate}>Log Session</Button>}
        />
      ) : (
        <Card>
          <CardHeader title="Session History" description={`${count} total session(s)`} />
          <CardContent>
            <div className="divide-y divide-neutral-200 dark:divide-neutral-800">
              {sessions.map((session) => (
                <div
                  key={session.id}
                  className="flex flex-wrap items-start justify-between gap-4 py-4 first:pt-0 last:pb-0"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                        {session.duration_minutes} min
                      </span>
                      <Badge>{session.learning_date}</Badge>
                      {session.course_title && (
                        <Link
                          to={`/courses/${session.course}`}
                          className="text-xs font-medium text-neutral-900 dark:text-neutral-100 underline underline-offset-4 hover:text-neutral-700 dark:hover:text-neutral-300"
                        >
                          {session.course_title}
                        </Link>
                      )}
                    </div>
                    {session.notes && (
                      <p className="text-sm text-neutral-500">{session.notes}</p>
                    )}
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    {confirmDeleteId === session.id ? (
                      <>
                        <Button
                          variant="danger"
                          size="sm"
                          onClick={() => handleDelete(session.id)}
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
                      <>
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => openEdit(session)}
                        >
                          Edit
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => setConfirmDeleteId(session.id)}
                          className="text-red-600 hover:bg-red-50 hover:text-red-700"
                        >
                          Delete
                        </Button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <Pagination
              page={page}
              count={count}
              hasNext={hasNext}
              hasPrevious={hasPrevious}
              onPageChange={setPage}
            />
          </CardContent>
        </Card>
      )}
    </div>
  )
}

export default LearningSessions
