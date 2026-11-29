import { useCallback, useEffect, useState } from 'react'
import {
  getGoals,
  createGoal,
  updateGoal,
  deleteGoal,
} from '../services/goalService'
import { parseApiError } from '../services/errorUtils'
import { ErrorAlert, FieldError } from '../components/Alert'
import { Card, CardContent, CardHeader } from '../components/ui/Card'
import Badge from '../components/ui/Badge'
import Button from '../components/ui/Button'
import EmptyState from '../components/ui/EmptyState'
import PageHeader from '../components/ui/PageHeader'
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
    'w-full rounded-md border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 px-3 py-2 text-sm text-neutral-900 dark:text-neutral-100 placeholder-neutral-400 transition-colors focus:border-neutral-900 dark:focus:border-neutral-100 focus:outline-none focus:ring-2 focus:ring-neutral-900/10 dark:focus:ring-neutral-100/20'

  return (
    <div className="space-y-6">
      <PageHeader
        title="Goals"
        description="Set course completion targets or daily learning minute goals."
        actions={
          <Button
            variant={showForm ? 'secondary' : 'primary'}
            onClick={showForm ? closeForm : openCreate}
          >
            {showForm ? 'Cancel' : 'New Goal'}
          </Button>
        }
      />

      {showForm && (
        <Card>
          <CardHeader title={editingId ? 'Edit Goal' : 'New Goal'} />
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label htmlFor="goal-title" className="mb-1.5 block text-sm font-medium text-neutral-900 dark:text-neutral-100">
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
                  <label htmlFor="goal-type" className="mb-1.5 block text-sm font-medium text-neutral-900 dark:text-neutral-100">
                    Goal Type
                  </label>
                  <select
                    id="goal-type"
                    value={form.goal_type}
                    onChange={(e) => setForm({ ...form, goal_type: e.target.value })}
                    className={inputClass}
                  >
                    {GOAL_TYPES.map((type) => (
                      <option key={type.value} value={type.value}>
                        {type.label}
                      </option>
                    ))}
                  </select>
                  <FieldError message={fieldErrors.goal_type} />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label htmlFor="goal-target" className="mb-1.5 block text-sm font-medium text-neutral-900 dark:text-neutral-100">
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
                  <label htmlFor="goal-start" className="mb-1.5 block text-sm font-medium text-neutral-900 dark:text-neutral-100">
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
                  <label htmlFor="goal-end" className="mb-1.5 block text-sm font-medium text-neutral-900 dark:text-neutral-100">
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
                <label htmlFor="goal-description" className="mb-1.5 block text-sm font-medium text-neutral-900 dark:text-neutral-100">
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

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <Button type="submit" disabled={submitting}>
                  {submitting ? 'Saving...' : editingId ? 'Save Changes' : 'Create Goal'}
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
            Loading goals...
          </CardContent>
        </Card>
      ) : goals.length === 0 ? (
        <EmptyState
          title="No goals created yet"
          description="Create a goal to track your course targets or daily minutes."
          action={<Button onClick={openCreate}>New Goal</Button>}
        />
      ) : (
        <>
          <div className="space-y-4">
            {goals.map((goal) => {
              const pct = Math.min(
                100,
                Math.round(((goal.current_value || 0) / (goal.target_value || 1)) * 100)
              )
              const unit = goal.goal_type === 'daily_learning' ? 'min today' : 'courses'

              return (
                <Card key={goal.id}>
                  <CardContent className="space-y-4 p-5">
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="text-base font-semibold text-neutral-900 dark:text-neutral-100">
                            {goal.title}
                          </h2>
                          <Badge>
                            {goal.goal_type === 'daily_learning' ? 'Daily Learning' : 'Course Target'}
                          </Badge>
                          <Badge tone={goal.is_completed ? 'solid' : 'neutral'}>
                            {goal.is_completed ? 'Completed' : 'Active'}
                          </Badge>
                        </div>
                        {goal.description && (
                          <p className="text-sm text-neutral-500">{goal.description}</p>
                        )}
                        <p className="text-xs text-neutral-500">
                          {goal.start_date} &rarr; {goal.end_date}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        {confirmDeleteId === goal.id ? (
                          <>
                            <Button
                              variant="danger"
                              size="sm"
                              onClick={() => handleDelete(goal.id)}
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
                              onClick={() => openEdit(goal)}
                            >
                              Edit
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => setConfirmDeleteId(goal.id)}
                              className="text-red-600 hover:bg-red-50 hover:text-red-700"
                            >
                              Delete
                            </Button>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="space-y-1.5 border-t border-neutral-200 dark:border-neutral-800 pt-4">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-neutral-500">
                          {goal.current_value} / {goal.target_value} {unit}
                        </span>
                        <span className="font-medium text-neutral-900 dark:text-neutral-100">{pct}%</span>
                      </div>
                      <ProgressBar value={pct} label={`${goal.title} progress`} />
                    </div>
                  </CardContent>
                </Card>
              )
            })}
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

export default Goals
