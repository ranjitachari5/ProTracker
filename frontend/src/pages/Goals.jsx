import { useCallback, useEffect, useState } from 'react'
import {
  getGoals,
  createGoal,
  updateGoal,
  deleteGoal,
} from '../services/goalService'
import { parseApiError } from '../services/errorUtils'
import { ErrorAlert, FieldError } from '../components/Alert'
import Pagination from '../components/Pagination'
import ProgressBar from '../components/ProgressBar'

const todayISO = () => new Date().toISOString().slice(0, 10)

const GOAL_TYPES = [
  { value: 'course_target', label: 'Course Target (courses)' },
  { value: 'daily_learning', label: 'Daily Learning (minutes/day)' },
]

const emptyForm = {
  title: '',
  description: '',
  goal_type: 'course_target',
  target_value: 1,
  start_date: todayISO(),
  end_date: todayISO(),
}

function Goals() {
  const [goals, setGoals] = useState([])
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

  const fetchGoals = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const data = await getGoals({ page })
      setGoals(data.results || [])
      setCount(data.count || 0)
      setHasNext(Boolean(data.next))
      setHasPrevious(Boolean(data.previous))
    } catch (err) {
      const parsed = parseApiError(err, 'Unable to load goals.')
      setError(parsed.message)
    } finally {
      setLoading(false)
    }
  }, [page])

  useEffect(() => {
    let active = true
    getGoals({ page })
      .then((data) => {
        if (!active) return
        setGoals(data.results || [])
        setCount(data.count || 0)
        setHasNext(Boolean(data.next))
        setHasPrevious(Boolean(data.previous))
        setError('')
      })
      .catch((err) => {
        if (!active) return
        const parsed = parseApiError(err, 'Unable to load goals.')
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
    setForm({ ...emptyForm, start_date: todayISO(), end_date: todayISO() })
    setFormError('')
    setFieldErrors({})
    setShowForm(true)
  }

  const openEdit = (goal) => {
    setEditingId(goal.id)
    setForm({
      title: goal.title,
      description: goal.description || '',
      goal_type: goal.goal_type,
      target_value: goal.target_value,
      start_date: goal.start_date,
      end_date: goal.end_date,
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

    const localErrors = {}
    if (!form.title.trim()) localErrors.title = 'Title is required.'
    const targetNum = Number(form.target_value)
    if (Number.isNaN(targetNum) || targetNum < 1) {
      localErrors.target_value = 'Target value must be at least 1.'
    }
    if (!form.start_date) localErrors.start_date = 'Start date is required.'
    if (!form.end_date) localErrors.end_date = 'End date is required.'
    if (form.start_date && form.end_date && form.end_date < form.start_date) {
      localErrors.end_date = 'End date cannot be before start date.'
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
        goal_type: form.goal_type,
        target_value: targetNum,
        start_date: form.start_date,
        end_date: form.end_date,
      }

      if (editingId) {
        await updateGoal(editingId, payload)
      } else {
        await createGoal(payload)
      }

      closeForm()
      await fetchGoals()
    } catch (err) {
      const parsed = parseApiError(err, 'Unable to save goal.')
      setFormError(parsed.message)
      setFieldErrors(parsed.fieldErrors)
    } finally {
      setSubmitting(false)
    }
  }

  const handleDelete = async (id) => {
    setError('')
    try {
      await deleteGoal(id)
      setConfirmDeleteId(null)
      if (goals.length === 1 && page > 1) {
        setPage((p) => p - 1)
      } else {
        await fetchGoals()
      }
    } catch (err) {
      const parsed = parseApiError(err, 'Unable to delete goal.')
      setError(parsed.message)
    }
  }

  const inputClass =
    'w-full rounded-md border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-black px-3 py-2 text-sm text-neutral-800 dark:text-neutral-200 placeholder-neutral-500 transition-colors focus:border-neutral-600 dark:focus:border-neutral-400 focus:outline-none focus:ring-1 focus:ring-neutral-600 dark:focus:ring-neutral-400'

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-neutral-200 dark:border-neutral-800 pb-5">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-neutral-800 dark:text-neutral-200">Goals</h1>
          <p className="mt-1 text-sm text-neutral-500">
            Set course completion targets or daily learning minute goals.
          </p>
        </div>

        <button
          type="button"
          onClick={showForm ? closeForm : openCreate}
          className="rounded-md bg-neutral-800 dark:bg-neutral-200 px-4 py-2 text-sm font-semibold text-neutral-100 dark:text-neutral-900 transition-colors hover:bg-neutral-700 dark:hover:bg-neutral-300 focus:outline-none focus:ring-2 focus:ring-neutral-600 dark:focus:ring-neutral-400 focus:ring-offset-2 focus:ring-offset-white dark:focus:ring-offset-black"
        >
          {showForm ? 'Cancel' : 'New Goal'}
        </button>
      </div>

      {showForm && (
        <section className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-black p-6">
          <h2 className="text-lg font-semibold text-neutral-800 dark:text-neutral-200">
            {editingId ? 'Edit Goal' : 'New Goal'}
          </h2>

          <form onSubmit={handleSubmit} className="mt-4 space-y-4" noValidate>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="goal-title" className="mb-1.5 block text-sm font-medium text-neutral-800 dark:text-neutral-200">
                  Title
                </label>
                <input
                  id="goal-title"
                  type="text"
                  maxLength={100}
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="e.g. Finish 2 React courses"
                  required
                  className={inputClass}
                />
                <FieldError message={fieldErrors.title} />
              </div>

              <div>
                <label htmlFor="goal-type" className="mb-1.5 block text-sm font-medium text-neutral-800 dark:text-neutral-200">
                  Goal Type
                </label>
                <select
                  id="goal-type"
                  value={form.goal_type}
                  onChange={(e) => setForm({ ...form, goal_type: e.target.value })}
                  className={inputClass}
                >
                  {GOAL_TYPES.map((type) => (
                    <option key={type.value} value={type.value} className="bg-white dark:bg-black text-neutral-800 dark:text-neutral-200">
                      {type.label}
                    </option>
                  ))}
                </select>
                <FieldError message={fieldErrors.goal_type} />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label htmlFor="goal-target" className="mb-1.5 block text-sm font-medium text-neutral-800 dark:text-neutral-200">
                  Target Value ({form.goal_type === 'daily_learning' ? 'minutes' : 'courses'})
                </label>
                <input
                  id="goal-target"
                  type="number"
                  min={1}
                  value={form.target_value}
                  onChange={(e) => setForm({ ...form, target_value: e.target.value })}
                  required
                  className={inputClass}
                />
                <FieldError message={fieldErrors.target_value} />
              </div>

              <div>
                <label htmlFor="goal-start" className="mb-1.5 block text-sm font-medium text-neutral-800 dark:text-neutral-200">
                  Start Date
                </label>
                <input
                  id="goal-start"
                  type="date"
                  value={form.start_date}
                  onChange={(e) => setForm({ ...form, start_date: e.target.value })}
                  required
                  className={inputClass}
                />
                <FieldError message={fieldErrors.start_date} />
              </div>

              <div>
                <label htmlFor="goal-end" className="mb-1.5 block text-sm font-medium text-neutral-800 dark:text-neutral-200">
                  End Date
                </label>
                <input
                  id="goal-end"
                  type="date"
                  value={form.end_date}
                  onChange={(e) => setForm({ ...form, end_date: e.target.value })}
                  required
                  className={inputClass}
                />
                <FieldError message={fieldErrors.end_date} />
              </div>
            </div>

            <div>
              <label htmlFor="goal-description" className="mb-1.5 block text-sm font-medium text-neutral-800 dark:text-neutral-200">
                Description (optional)
              </label>
              <textarea
                id="goal-description"
                rows={2}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="Notes about this goal"
                className={inputClass}
              />
              <FieldError message={fieldErrors.description} />
            </div>

            <ErrorAlert message={formError} />

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="submit"
                disabled={submitting}
                className="rounded-md bg-neutral-800 dark:bg-neutral-200 px-4 py-2 text-sm font-semibold text-neutral-100 dark:text-neutral-900 hover:bg-neutral-700 dark:hover:bg-neutral-300 disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-neutral-600 dark:focus:ring-neutral-400"
              >
                {submitting ? 'Saving...' : editingId ? 'Save Changes' : 'Create Goal'}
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
          Loading goals...
        </div>
      ) : goals.length === 0 ? (
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-black p-8 text-center text-sm text-neutral-500">
          No goals created yet.
        </div>
      ) : (
        <div className="space-y-4">
          {goals.map((goal) => {
            const pct = Math.min(
              100,
              Math.round(((goal.current_value || 0) / (goal.target_value || 1)) * 100)
            )
            const unit = goal.goal_type === 'daily_learning' ? 'min today' : 'courses'

            return (
              <article
                key={goal.id}
                className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-black p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-lg font-semibold text-neutral-800 dark:text-neutral-200">{goal.title}</h2>
                      <span className="rounded border border-neutral-200 dark:border-neutral-800 px-2 py-0.5 text-xs text-neutral-500">
                        {goal.goal_type === 'daily_learning' ? 'Daily Learning' : 'Course Target'}
                      </span>
                      {goal.is_completed && (
                        <span className="rounded bg-neutral-800 dark:bg-neutral-200 px-2 py-0.5 text-xs font-semibold text-neutral-100 dark:text-neutral-900">
                          Completed
                        </span>
                      )}
                    </div>
                    {goal.description && (
                      <p className="text-sm text-neutral-500">{goal.description}</p>
                    )}
                    <p className="text-xs text-neutral-500">
                      {goal.start_date} &rarr; {goal.end_date}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openEdit(goal)}
                      className="rounded-md border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-black px-3 py-1.5 text-xs font-medium text-neutral-800 dark:text-neutral-200 hover:border-neutral-400 dark:hover:border-neutral-600 focus:outline-none focus:ring-2 focus:ring-neutral-600 dark:focus:ring-neutral-400"
                    >
                      Edit
                    </button>
                    {confirmDeleteId === goal.id ? (
                      <>
                        <button
                          type="button"
                          onClick={() => handleDelete(goal.id)}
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
                        onClick={() => setConfirmDeleteId(goal.id)}
                        className="rounded-md border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-black px-3 py-1.5 text-xs font-medium text-neutral-500 hover:border-neutral-400 dark:hover:border-neutral-600 hover:text-neutral-800 dark:hover:text-neutral-200 focus:outline-none focus:ring-2 focus:ring-neutral-600 dark:focus:ring-neutral-400"
                      >
                        Delete
                      </button>
                    )}
                  </div>
                </div>

                <div className="mt-4 space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-neutral-500">
                      {goal.current_value} / {goal.target_value} {unit}
                    </span>
                    <span className="font-medium text-neutral-800 dark:text-neutral-200">{pct}%</span>
                  </div>
                  <ProgressBar value={pct} label={`${goal.title} progress`} />
                </div>
              </article>
            )
          })}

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

export default Goals
