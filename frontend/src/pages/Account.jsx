import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/useAuth'
import { getCurrentUser } from '../services/authService'
import { parseApiError } from '../services/errorUtils'
import { ErrorAlert } from '../components/Alert'

function Account() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()

  const [profile, setProfile] = useState(user)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const fetchMe = async () => {
    setLoading(true)
    setError('')
    try {
      const data = await getCurrentUser()
      setProfile(data)
    } catch (err) {
      const parsed = parseApiError(err, 'Unable to load account details.')
      setError(parsed.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    let active = true
    getCurrentUser()
      .then((data) => {
        if (active) setProfile(data)
      })
      .catch((err) => {
        if (active) {
          const parsed = parseApiError(err, 'Unable to load account details.')
          setError(parsed.message)
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  const handleLogout = () => {
    logout()
    navigate('/login', { replace: true })
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-neutral-200 dark:border-neutral-800 pb-5">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-neutral-800 dark:text-neutral-200">Account</h1>
          <p className="mt-1 text-sm text-neutral-500">
            Your authenticated profile details from the server.
          </p>
        </div>

        <button
          type="button"
          onClick={fetchMe}
          disabled={loading}
          className="rounded-md border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-black px-4 py-2 text-sm font-medium text-neutral-800 dark:text-neutral-200 transition-colors hover:border-neutral-400 dark:hover:border-neutral-600 disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-neutral-600 dark:focus:ring-neutral-400"
        >
          {loading ? 'Refreshing...' : 'Refresh'}
        </button>
      </div>

      <ErrorAlert message={error} />

      {loading && !profile ? (
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-black p-6 text-sm text-neutral-500">
          Loading account details...
        </div>
      ) : profile ? (
        <div className="rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-black p-6">
          <dl className="grid grid-cols-1 gap-5 sm:grid-cols-2">
            <div className="border-b border-neutral-200 dark:border-neutral-800 pb-4 sm:border-b-0 sm:pb-0">
              <dt className="text-xs uppercase tracking-wider text-neutral-500">User ID</dt>
              <dd className="mt-1 text-base font-medium text-neutral-800 dark:text-neutral-200">{profile.id}</dd>
            </div>
            <div className="border-b border-neutral-200 dark:border-neutral-800 pb-4 sm:border-b-0 sm:pb-0">
              <dt className="text-xs uppercase tracking-wider text-neutral-500">Username</dt>
              <dd className="mt-1 text-base font-medium text-neutral-800 dark:text-neutral-200">{profile.username}</dd>
            </div>
            <div className="border-b border-neutral-200 dark:border-neutral-800 pb-4 sm:border-b-0 sm:pb-0">
              <dt className="text-xs uppercase tracking-wider text-neutral-500">Email</dt>
              <dd className="mt-1 text-base font-medium text-neutral-800 dark:text-neutral-200">
                {profile.email || <span className="text-neutral-500">Not set</span>}
              </dd>
            </div>
            <div>
              <dt className="text-xs uppercase tracking-wider text-neutral-500">Full Name</dt>
              <dd className="mt-1 text-base font-medium text-neutral-800 dark:text-neutral-200">
                {[profile.first_name, profile.last_name].filter(Boolean).join(' ') || (
                  <span className="text-neutral-500">Not set</span>
                )}
              </dd>
            </div>
          </dl>

          <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-neutral-200 dark:border-neutral-800 pt-6">
            <p className="text-sm text-neutral-500">
              Sign out to clear your local JWT session tokens.
            </p>
            <button
              type="button"
              onClick={handleLogout}
              className="rounded-md bg-neutral-800 dark:bg-neutral-200 px-4 py-2 text-sm font-semibold text-neutral-100 dark:text-neutral-900 transition-colors hover:bg-neutral-700 dark:hover:bg-neutral-300 focus:outline-none focus:ring-2 focus:ring-neutral-600 dark:focus:ring-neutral-400 focus:ring-offset-2 focus:ring-offset-white dark:focus:ring-offset-black"
            >
              Logout
            </button>
          </div>
        </div>
      ) : null}
    </div>
  )
}

export default Account
