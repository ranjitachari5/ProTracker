import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../context/useAuth'
import { getDashboardStats, getDashboardAnalytics } from '../services/dashboardService'
import { parseApiError } from '../services/errorUtils'
import { ErrorAlert } from '../components/Alert'
import { Card, CardContent, CardHeader } from '../components/ui/Card'
import Badge from '../components/ui/Badge'
import PageHeader from '../components/ui/PageHeader'
import ProgressBar from '../components/ProgressBar'

const STATUS_LABELS = {
  not_started: 'Not Started',
  in_progress: 'In Progress',
  completed: 'Completed',
}

const INTERNSHIP_STATUS_LABELS = {
  applied: 'Applied',
  interview_scheduled: 'Interview Scheduled',
  selected: 'Selected',
  rejected: 'Rejected',
}

function Dashboard() {
  const { user } = useAuth()

  const [stats, setStats] = useState(null)
  const [analytics, setAnalytics] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let active = true
    Promise.all([getDashboardStats(), getDashboardAnalytics()])
      .then(([statsData, analyticsData]) => {
        if (!active) return
        setStats(statsData)
        setAnalytics(analyticsData)
      })
      .catch((err) => {
        if (!active) return
        const parsed = parseApiError(err, 'Unable to load dashboard statistics.')
        setError(parsed.message)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  const statCards = [
    { title: 'Total Courses', value: stats?.total_courses ?? 0 },
    { title: 'Completed', value: stats?.completed_courses ?? 0 },
    { title: 'In Progress', value: stats?.in_progress_courses ?? 0 },
    { title: 'Not Started', value: stats?.not_started_courses ?? 0 },
  ]

  return (
    <div className="space-y-6">
      <PageHeader
        title="Dashboard"
        description={`Signed in as ${user?.username || 'user'}.`}
        actions={
          <>
            <Link
              to="/courses?new=1"
              className="inline-flex h-9 items-center rounded-md bg-neutral-900 dark:bg-neutral-100 px-4 text-sm font-medium text-white dark:text-neutral-900 transition-colors hover:bg-neutral-800 dark:hover:bg-neutral-200 focus:outline-none focus:ring-2 focus:ring-neutral-900 dark:focus:ring-neutral-100 focus:ring-offset-2 focus:ring-offset-white dark:focus:ring-offset-neutral-950"
            >
              Add Course
            </Link>
            <Link
              to="/sessions?new=1"
              className="inline-flex h-9 items-center rounded-md border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 px-4 text-sm font-medium text-neutral-900 dark:text-neutral-100 transition-colors hover:bg-neutral-50 dark:hover:bg-neutral-900 focus:outline-none focus:ring-2 focus:ring-neutral-900 dark:focus:ring-neutral-100"
            >
              Log Session
            </Link>
          </>
        }
      />

      {loading && (
        <Card>
          <CardContent className="text-sm text-neutral-500">
            Loading dashboard statistics...
          </CardContent>
        </Card>
      )}

      <ErrorAlert message={error} />

      {!loading && !error && stats && (
        <>
          {/* Four stats in one bordered row */}
          <div className="grid grid-cols-2 divide-y divide-neutral-200 dark:divide-neutral-800 rounded-md border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 sm:grid-cols-4 sm:divide-x sm:divide-y-0">
            {statCards.map((card) => (
              <div key={card.title} className="p-5">
                <p className="text-xs font-medium text-neutral-500">{card.title}</p>
                <p className="mt-2 text-2xl font-semibold tracking-tight text-neutral-900 dark:text-neutral-100">
                  {card.value}
                </p>
              </div>
            ))}
          </div>

          {/* Overall Progress */}
          <Card>
            <CardContent className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">Overall Progress</h2>
                <span className="text-sm font-semibold text-neutral-900 dark:text-neutral-100">
                  {stats.overall_progress}%
                </span>
              </div>
              <ProgressBar
                value={stats.overall_progress}
                label="Overall progress"
                heightClass="h-2"
              />
            </CardContent>
          </Card>

          {analytics && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <Card>
                <CardHeader
                  title="Course Progress"
                  action={
                    <Link
                      to="/courses"
                      className="text-xs font-medium text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100"
                    >
                      View all
                    </Link>
                  }
                />
                <CardContent>
                  {analytics.course_progress.length === 0 ? (
                    <p className="text-sm text-neutral-500">
                      No courses added yet.
                    </p>
                  ) : (
                    <ul className="space-y-4">
                      {analytics.course_progress.map((item) => (
                        <li key={item.id} className="space-y-1.5">
                          <div className="flex items-center justify-between gap-3">
                            <Link
                              to={`/courses/${item.id}`}
                              className="truncate text-sm font-medium text-neutral-900 dark:text-neutral-100 hover:underline"
                            >
                              {item.title}
                            </Link>
                            <div className="flex shrink-0 items-center gap-2">
                              <Badge>{item.platform}</Badge>
                              <Badge tone={item.status === 'completed' ? 'solid' : 'neutral'}>
                                {STATUS_LABELS[item.status] || item.status}
                              </Badge>
                              <span className="w-9 text-right text-xs font-medium text-neutral-900 dark:text-neutral-100">
                                {item.progress}%
                              </span>
                            </div>
                          </div>
                          <ProgressBar value={item.progress} label={`${item.title} progress`} />
                        </li>
                      ))}
                    </ul>
                  )}
                </CardContent>
              </Card>

              <Card>
                <CardHeader
                  title="Progress History"
                  action={
                    <Link
                      to="/progress"
                      className="text-xs font-medium text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100"
                    >
                      Full log
                    </Link>
                  }
                />
                <CardContent>
                  {analytics.history.length === 0 ? (
                    <p className="text-sm text-neutral-500">
                      No progress updates recorded yet.
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-sm">
                        <thead>
                          <tr className="border-b border-neutral-200 dark:border-neutral-800 text-xs font-medium text-neutral-500">
                            <th className="pb-2">Date</th>
                            <th className="pb-2">Avg Progress</th>
                            <th className="pb-2 text-right">Updates</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
                          {analytics.history.map((entry) => (
                            <tr key={entry.date}>
                              <td className="py-2.5 text-neutral-900 dark:text-neutral-100">{entry.date}</td>
                              <td className="py-2.5 text-neutral-500">
                                {Math.round(entry.average_progress)}%
                              </td>
                              <td className="py-2.5 text-right font-medium text-neutral-900 dark:text-neutral-100">
                                {entry.updates}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          )}

          {/* Projects & Internships Summary */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader
                title="Projects Summary"
                action={
                  <Link
                    to="/projects"
                    className="text-xs font-medium text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100"
                  >
                    View all
                  </Link>
                }
              />
              <CardContent className="space-y-4">
                <div className="grid grid-cols-3 divide-x divide-neutral-200 dark:divide-neutral-800 rounded-md border border-neutral-200 dark:border-neutral-800">
                  <div className="p-3">
                    <p className="text-xs text-neutral-500">Total</p>
                    <p className="mt-1 text-lg font-semibold text-neutral-900 dark:text-neutral-100">
                      {stats?.projects?.total_projects ?? 0}
                    </p>
                  </div>
                  <div className="p-3">
                    <p className="text-xs text-neutral-500">In Progress</p>
                    <p className="mt-1 text-lg font-semibold text-neutral-900 dark:text-neutral-100">
                      {stats?.projects?.in_progress_projects ?? 0}
                    </p>
                  </div>
                  <div className="p-3">
                    <p className="text-xs text-neutral-500">Completed</p>
                    <p className="mt-1 text-lg font-semibold text-neutral-900 dark:text-neutral-100">
                      {stats?.projects?.completed_projects ?? 0}
                    </p>
                  </div>
                </div>

                {(analytics?.recent_projects || []).length === 0 ? (
                  <p className="text-sm text-neutral-500">No projects added yet.</p>
                ) : (
                  <ul className="space-y-3">
                    {analytics.recent_projects.map((proj) => (
                      <li key={proj.id} className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <Link
                            to={`/projects/${proj.id}`}
                            className="truncate text-sm font-medium text-neutral-900 dark:text-neutral-100 hover:underline"
                          >
                            {proj.title}
                          </Link>
                          <div className="flex shrink-0 items-center gap-2">
                            <Badge tone={proj.status === 'completed' ? 'solid' : 'neutral'}>
                              {STATUS_LABELS[proj.status] || proj.status}
                            </Badge>
                            <span className="w-8 text-right text-xs font-medium text-neutral-900 dark:text-neutral-100">
                              {proj.progress}%
                            </span>
                          </div>
                        </div>
                        <ProgressBar value={proj.progress} label={`${proj.title} progress`} />
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>

            <Card>
              <CardHeader
                title="Internships Summary"
                action={
                  <Link
                    to="/internships"
                    className="text-xs font-medium text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100"
                  >
                    View all
                  </Link>
                }
              />
              <CardContent className="space-y-4">
                <div className="grid grid-cols-3 divide-x divide-neutral-200 dark:divide-neutral-800 rounded-md border border-neutral-200 dark:border-neutral-800">
                  <div className="p-3">
                    <p className="text-xs text-neutral-500">Total</p>
                    <p className="mt-1 text-lg font-semibold text-neutral-900 dark:text-neutral-100">
                      {stats?.internships?.total_applications ?? 0}
                    </p>
                  </div>
                  <div className="p-3">
                    <p className="text-xs text-neutral-500">Interviews</p>
                    <p className="mt-1 text-lg font-semibold text-neutral-900 dark:text-neutral-100">
                      {stats?.internships?.interview_scheduled ?? 0}
                    </p>
                  </div>
                  <div className="p-3">
                    <p className="text-xs text-neutral-500">Selected</p>
                    <p className="mt-1 text-lg font-semibold text-neutral-900 dark:text-neutral-100">
                      {stats?.internships?.selected ?? 0}
                    </p>
                  </div>
                </div>

                {(analytics?.recent_internships || []).length === 0 ? (
                  <p className="text-sm text-neutral-500">
                    No internship applications added yet.
                  </p>
                ) : (
                  <ul className="divide-y divide-neutral-200 dark:divide-neutral-800">
                    {analytics.recent_internships.map((app) => (
                      <li
                        key={app.id}
                        className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0"
                      >
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-neutral-900 dark:text-neutral-100">
                            {app.company_name}
                          </p>
                          <p className="truncate text-xs text-neutral-500">{app.role}</p>
                        </div>
                        <Badge
                          tone={
                            app.status === 'selected' || app.status === 'interview_scheduled'
                              ? 'solid'
                              : 'neutral'
                          }
                        >
                          {INTERNSHIP_STATUS_LABELS[app.status] || app.status}
                        </Badge>
                      </li>
                    ))}
                  </ul>
                )}
              </CardContent>
            </Card>
          </div>
        </>
      )}
    </div>
  )
}

export default Dashboard
