import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../context/useAuth'
import { getDashboardStats, getDashboardAnalytics } from '../services/dashboardService'
import { parseApiError } from '../services/errorUtils'
import { ErrorAlert } from '../components/Alert'
import ProgressBar from '../components/ProgressBar'

const STATUS_LABELS = {
  not_started: 'Not Started',
  in_progress: 'In Progress',
  completed: 'Completed',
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
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-neutral-200 dark:border-neutral-800 pb-5">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-neutral-800 dark:text-neutral-200 sm:text-3xl">
            Dashboard
          </h1>
          <p className="mt-1 text-sm text-neutral-500">
            Welcome, <span className="font-medium text-neutral-800 dark:text-neutral-200">{user?.username}</span>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/courses"
            className="rounded-md bg-neutral-800 dark:bg-neutral-200 px-4 py-2 text-sm font-semibold text-neutral-100 dark:text-neutral-900 transition-colors hover:bg-neutral-700 dark:hover:bg-neutral-300 focus:outline-none focus:ring-2 focus:ring-neutral-600 dark:focus:ring-neutral-400 focus:ring-offset-2 focus:ring-offset-white dark:focus:ring-offset-black"
          >
            Manage Courses
          </Link>
          <Link
            to="/sessions"
            className="rounded-md border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-black px-4 py-2 text-sm font-medium text-neutral-800 dark:text-neutral-200 transition-colors hover:border-neutral-400 dark:hover:border-neutral-600 focus:outline-none focus:ring-2 focus:ring-neutral-600 dark:focus:ring-neutral-400"
          >
            Log Session
          </Link>
        </div>
      </div>

      {loading && (
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-black p-6 text-sm text-neutral-500">
          Loading dashboard statistics...
        </div>
      )}

      <ErrorAlert message={error} />

      {!loading && !error && stats && (
        <>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {statCards.map((card) => (
              <div
                key={card.title}
                className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-black p-5"
              >
                <p className="text-sm font-medium text-neutral-500">{card.title}</p>
                <p className="mt-3 text-3xl font-bold text-neutral-800 dark:text-neutral-200">{card.value}</p>
              </div>
            ))}
          </div>

          <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-black p-6">
            <div className="flex items-center justify-between gap-4">
              <h2 className="text-base font-semibold text-neutral-800 dark:text-neutral-200">Overall Progress</h2>
              <p className="text-2xl font-bold text-neutral-800 dark:text-neutral-200">{stats.overall_progress}%</p>
            </div>

            <ProgressBar
              value={stats.overall_progress}
              label="Overall progress"
              heightClass="h-3"
              className="mt-4"
            />
          </div>

          {analytics && (
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <section className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-black p-6">
                <div className="flex items-center justify-between gap-2 border-b border-neutral-200 dark:border-neutral-800 pb-4">
                  <h2 className="text-base font-semibold text-neutral-800 dark:text-neutral-200">Course Progress</h2>
                  <Link
                    to="/courses"
                    className="text-xs font-medium text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200 focus:outline-none focus:ring-2 focus:ring-neutral-600 dark:focus:ring-neutral-400 rounded-sm"
                  >
                    View all
                  </Link>
                </div>

                {analytics.course_progress.length === 0 ? (
                  <p className="mt-4 text-sm text-neutral-500">
                    No courses added yet. Add a course to see progress analytics.
                  </p>
                ) : (
                  <ul className="mt-4 space-y-4">
                    {analytics.course_progress.map((item) => (
                      <li key={item.id} className="space-y-1.5">
                        <div className="flex items-center justify-between gap-3">
                          <Link
                            to={`/courses/${item.id}`}
                            className="truncate text-sm font-medium text-neutral-800 dark:text-neutral-200 hover:underline focus:outline-none focus:ring-2 focus:ring-neutral-600 dark:focus:ring-neutral-400 rounded-sm"
                          >
                            {item.title}
                          </Link>
                          <span className="shrink-0 text-xs text-neutral-500">
                            {item.platform} · {STATUS_LABELS[item.status] || item.status} · {item.progress}%
                          </span>
                        </div>
                        <ProgressBar value={item.progress} label={`${item.title} progress`} />
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-black p-6">
                <div className="flex items-center justify-between gap-2 border-b border-neutral-200 dark:border-neutral-800 pb-4">
                  <h2 className="text-base font-semibold text-neutral-800 dark:text-neutral-200">Progress History</h2>
                  <Link
                    to="/progress"
                    className="text-xs font-medium text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200 focus:outline-none focus:ring-2 focus:ring-neutral-600 dark:focus:ring-neutral-400 rounded-sm"
                  >
                    Full log
                  </Link>
                </div>

                {analytics.history.length === 0 ? (
                  <p className="mt-4 text-sm text-neutral-500">
                    No progress updates recorded yet.
                  </p>
                ) : (
                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full text-left text-sm">
                      <thead>
                        <tr className="border-b border-neutral-200 dark:border-neutral-800 text-xs uppercase tracking-wider text-neutral-500">
                          <th className="pb-2 font-medium">Date</th>
                          <th className="pb-2 font-medium">Avg Progress</th>
                          <th className="pb-2 text-right font-medium">Updates</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-neutral-200 dark:divide-neutral-800">
                        {analytics.history.map((entry) => (
                          <tr key={entry.date}>
                            <td className="py-2.5 text-neutral-800 dark:text-neutral-200">{entry.date}</td>
                            <td className="py-2.5 text-neutral-500">
                              {Math.round(entry.average_progress)}%
                            </td>
                            <td className="py-2.5 text-right text-neutral-800 dark:text-neutral-200">{entry.updates}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </div>
          )}
        </>
      )}
    </div>
  )
}

export default Dashboard
