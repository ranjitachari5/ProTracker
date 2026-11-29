import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { getProgressHistory, getProgressDetail } from '../services/progressService'
import { getDashboardAnalytics } from '../services/dashboardService'
import { getAllCourses } from '../services/courseService'
import { parseApiError } from '../services/errorUtils'
import { ErrorAlert } from '../components/Alert'
import { Card, CardContent, CardHeader } from '../components/ui/Card'
import Badge from '../components/ui/Badge'
import Button from '../components/ui/Button'
import EmptyState from '../components/ui/EmptyState'
import PageHeader from '../components/ui/PageHeader'
import Pagination from '../components/Pagination'
import ProgressBar from '../components/ProgressBar'

const STATUS_LABELS = {
  not_started: 'Not Started',
  in_progress: 'In Progress',
  completed: 'Completed',
}

function Progress() {
  const [items, setItems] = useState([])
  const [courses, setCourses] = useState([])
  const [analytics, setAnalytics] = useState(null)

  const [selectedCourse, setSelectedCourse] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [sortBy, setSortBy] = useState('progress_desc')

  const [page, setPage] = useState(1)
  const [count, setCount] = useState(0)
  const [hasNext, setHasNext] = useState(false)
  const [hasPrevious, setHasPrevious] = useState(false)

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const [detail, setDetail] = useState(null)
  const [detailLoading, setDetailLoading] = useState(false)

  useEffect(() => {
    Promise.all([
      getAllCourses().catch(() => []),
      getDashboardAnalytics().catch(() => null),
    ]).then(([courseList, analyticsData]) => {
      setCourses(courseList)
      setAnalytics(analyticsData)
    })
  }, [])

  useEffect(() => {
    let active = true
    const params = { page }
    if (selectedCourse) params.course = selectedCourse

    getProgressHistory(params)
      .then((data) => {
        if (!active) return
        setItems(data.results || [])
        setCount(data.count || 0)
        setHasNext(Boolean(data.next))
        setHasPrevious(Boolean(data.previous))
        setError('')
      })
      .catch((err) => {
        if (!active) return
        const parsed = parseApiError(err, 'Unable to load progress history.')
        setError(parsed.message)
      })
      .finally(() => {
        if (active) setLoading(false)
      })

    return () => {
      active = false
    }
  }, [page, selectedCourse])

  const filteredCourseProgress = useMemo(() => {
    const list = [...(analytics?.course_progress || [])]
    const filtered = statusFilter
      ? list.filter((c) => c.status === statusFilter)
      : list

    filtered.sort((a, b) => {
      if (sortBy === 'progress_desc') return b.progress - a.progress
      if (sortBy === 'progress_asc') return a.progress - b.progress
      return a.title.localeCompare(b.title)
    })
    return filtered
  }, [analytics, statusFilter, sortBy])

  const handleViewDetail = async (id) => {
    setDetailLoading(true)
    setError('')
    try {
      const data = await getProgressDetail(id)
      setDetail(data)
    } catch (err) {
      const parsed = parseApiError(err, 'Unable to load progress entry.')
      setError(parsed.message)
    } finally {
      setDetailLoading(false)
    }
  }

  const selectClass =
    'rounded-md border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 px-3 py-1.5 text-sm text-neutral-900 dark:text-neutral-100 focus:border-neutral-900 dark:focus:border-neutral-100 focus:outline-none focus:ring-2 focus:ring-neutral-900/10 dark:focus:ring-neutral-100/20'

  return (
    <div className="space-y-6">
      <PageHeader
        title="Progress"
        description="Overall learning completion, per-course progress, and recorded updates."
      />

      <ErrorAlert message={error} />

      {analytics && (
        <div className="space-y-6">
          <Card>
            <CardContent className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                  Overall Progress
                </span>
                <span className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                  {analytics.overall_progress}%
                </span>
              </div>
              <ProgressBar
                value={analytics.overall_progress}
                label="Overall learning progress"
                heightClass="h-2"
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader
              title="Course Progress"
              action={
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Filter courses by status"
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    className={selectClass}
                  >
                    <option value="">All statuses</option>
                    <option value="completed">Completed</option>
                    <option value="in_progress">In Progress</option>
                    <option value="not_started">Not Started</option>
                  </select>
                  <select
                    aria-label="Sort courses"
                    value={sortBy}
                    onChange={(e) => setSortBy(e.target.value)}
                    className={selectClass}
                  >
                    <option value="progress_desc">Highest progress</option>
                    <option value="progress_asc">Lowest progress</option>
                    <option value="title">Title (A–Z)</option>
                  </select>
                </div>
              }
            />
            <CardContent>
              {filteredCourseProgress.length === 0 ? (
                <p className="text-sm text-neutral-500">
                  No courses match the selected filter.
                </p>
              ) : (
                <ul className="space-y-4">
                  {filteredCourseProgress.map((course) => (
                    <li key={course.id} className="space-y-1.5">
                      <div className="flex items-center justify-between gap-3">
                        <Link
                          to={`/courses/${course.id}`}
                          className="truncate text-sm font-medium text-neutral-900 dark:text-neutral-100 hover:underline"
                        >
                          {course.title}
                        </Link>
                        <div className="flex shrink-0 items-center gap-2">
                          <Badge>{course.platform}</Badge>
                          <Badge tone={course.status === 'completed' ? 'solid' : 'neutral'}>
                            {STATUS_LABELS[course.status] || course.status}
                          </Badge>
                          <span className="w-9 text-right text-xs font-medium text-neutral-900 dark:text-neutral-100">
                            {course.progress}%
                          </span>
                        </div>
                      </div>
                      <ProgressBar value={course.progress} label={`${course.title} progress`} />
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {detail && (
        <Card>
          <CardHeader
            title={`Snapshot #${detail.id}`}
            action={
              <Button variant="secondary" size="sm" onClick={() => setDetail(null)}>
                Close
              </Button>
            }
          />
          <CardContent>
            <dl className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-3">
              <div>
                <dt className="text-xs font-medium text-neutral-500">Course</dt>
                <dd className="mt-1 font-medium text-neutral-900 dark:text-neutral-100">{detail.course_title}</dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-neutral-500">Progress</dt>
                <dd className="mt-1 font-medium text-neutral-900 dark:text-neutral-100">{detail.progress}%</dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-neutral-500">Recorded At</dt>
                <dd className="mt-1 font-medium text-neutral-900 dark:text-neutral-100">
                  {new Date(detail.recorded_at).toLocaleString()}
                </dd>
              </div>
            </dl>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader
          title="Progress History"
          action={
            <div>
              <label htmlFor="progress-course-filter" className="sr-only">
                Filter history by course
              </label>
              <select
                id="progress-course-filter"
                value={selectedCourse}
                onChange={(e) => {
                  setSelectedCourse(e.target.value)
                  setPage(1)
                }}
                className={selectClass}
              >
                <option value="">All courses</option>
                {courses.map((course) => (
                  <option key={course.id} value={course.id}>
                    {course.title}
                  </option>
                ))}
              </select>
            </div>
          }
        />
        <CardContent>
          {loading ? (
            <p className="text-sm text-neutral-500">Loading progress history...</p>
          ) : items.length === 0 ? (
            <EmptyState
              title="No progress entries found"
              description="Updates appear here as you update course progress."
            />
          ) : (
            <>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-neutral-200 dark:border-neutral-800 text-xs font-medium text-neutral-500">
                      <th className="pb-3 pr-4">Course</th>
                      <th className="pb-3 pr-4">Progress</th>
                      <th className="pb-3 pr-4">Recorded</th>
                      <th className="pb-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
                    {items.map((item) => (
                      <tr key={item.id}>
                        <td className="py-3 pr-4 font-medium text-neutral-900 dark:text-neutral-100">
                          {item.course_title}
                        </td>
                        <td className="py-3 pr-4 text-neutral-900 dark:text-neutral-100">{item.progress}%</td>
                        <td className="py-3 pr-4 text-neutral-500">
                          {new Date(item.recorded_at).toLocaleString()}
                        </td>
                        <td className="py-3 text-right">
                          <Button
                            variant="secondary"
                            size="sm"
                            disabled={detailLoading}
                            onClick={() => handleViewDetail(item.id)}
                          >
                            Inspect
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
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
        </CardContent>
      </Card>
    </div>
  )
}

export default Progress
