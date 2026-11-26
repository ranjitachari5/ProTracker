import { useEffect, useState } from 'react'
import { useAuth } from '../context/useAuth'
import { getDashboardStats } from '../services/dashboardService'

function Dashboard() {
  const { user, logout } = useAuth()

  const [stats, setStats] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    const fetchDashboardStats = async () => {
      try {
        const data = await getDashboardStats()
        setStats(data)
      } catch (err) {
        console.error('Dashboard error:', err)
        setError('Unable to load dashboard statistics.')
      } finally {
        setLoading(false)
      }
    }

    fetchDashboardStats()
  }, [])

  // Full class names are written out so Tailwind can detect them
  const statCards = [
    { title: 'Total Courses', value: stats?.total_courses ?? 0, color: 'text-blue-600', border: 'border-t-blue-600' },
    { title: 'Completed', value: stats?.completed_courses ?? 0, color: 'text-green-600', border: 'border-t-green-600' },
    { title: 'In Progress', value: stats?.in_progress_courses ?? 0, color: 'text-orange-500', border: 'border-t-orange-500' },
    { title: 'Not Started', value: stats?.not_started_courses ?? 0, color: 'text-rose-500', border: 'border-t-rose-500' },
  ]

  return (
    <div className="min-h-screen bg-white px-4 py-8 text-slate-900 sm:px-8">
      <div className="mx-auto max-w-6xl">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-6">
          <div>
            <h1 className="text-3xl font-bold text-blue-600">ProTracker Dashboard</h1>
            <p className="mt-2 text-slate-500">
              Welcome, <span className="font-semibold text-slate-900">{user.username}</span>!
            </p>
          </div>

          <button
            onClick={logout}
            className="rounded-xl border-2 border-red-600 px-5 py-2 font-semibold text-red-600 transition hover:bg-red-600 hover:text-white"
          >
            Logout
          </button>
        </div>

        {loading && (
          <p className="mt-8 animate-pulse text-slate-500">Loading dashboard statistics...</p>
        )}

        {error && (
          <p role="alert" className="mt-8 rounded-xl border border-red-200 bg-red-50 p-4 text-red-600">
            {error}
          </p>
        )}

        {!loading && !error && stats && (
          <>
            <div className="mt-8 grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
              {statCards.map((card) => (
                <div
                  key={card.title}
                  className={`rounded-2xl border border-t-4 border-slate-200 bg-white p-6 shadow-md transition hover:-translate-y-1 hover:shadow-lg ${card.border}`}
                >
                  <p className="text-sm font-medium text-slate-500">{card.title}</p>
                  <p className={`mt-3 text-4xl font-bold ${card.color}`}>{card.value}</p>
                </div>
              ))}
            </div>

            <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-md">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-semibold">Overall Progress</h2>
                <p className="text-3xl font-bold text-blue-600">{stats.overall_progress}%</p>
              </div>

              <div
                role="progressbar"
                aria-label="Overall progress"
                aria-valuenow={stats.overall_progress}
                aria-valuemin={0}
                aria-valuemax={100}
                className="mt-4 h-4 overflow-hidden rounded-full bg-blue-100"
              >
                <div
                  className="h-full rounded-full bg-blue-600 transition-all duration-700"
                  style={{ width: `${stats.overall_progress}%` }}
                />
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

export default Dashboard