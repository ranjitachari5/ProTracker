import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/useAuth'
import { getCurrentUser } from '../services/authService'
import { parseApiError } from '../services/errorUtils'
import { ErrorAlert } from '../components/Alert'
import { Card, CardContent } from '../components/ui/Card'
import Button from '../components/ui/Button'
import PageHeader from '../components/ui/PageHeader'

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

  const fullName = [profile?.first_name, profile?.last_name].filter(Boolean).join(' ')

  return (
    <div className="space-y-6">
      <PageHeader
        title="Account"
        description="Your authenticated profile details from the server."
        actions={
          <Button variant="secondary" onClick={fetchMe} disabled={loading}>
            {loading ? 'Refreshing...' : 'Refresh'}
          </Button>
        }
      />

      <ErrorAlert message={error} />

      {loading && !profile ? (
        <Card>
          <CardContent className="text-sm text-neutral-500">
            Loading account details...
          </CardContent>
        </Card>
      ) : profile ? (
        <Card>
          <CardContent className="space-y-6">
            <dl className="grid grid-cols-1 gap-5 sm:grid-cols-2">
              <div>
                <dt className="text-xs font-medium text-neutral-500">User ID</dt>
                <dd className="mt-1 text-sm font-medium text-neutral-900 dark:text-neutral-100">
                  {profile.id}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-neutral-500">Username</dt>
                <dd className="mt-1 text-sm font-medium text-neutral-900 dark:text-neutral-100">
                  {profile.username}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-neutral-500">Email</dt>
                <dd className="mt-1 text-sm font-medium text-neutral-900 dark:text-neutral-100">
                  {profile.email || <span className="text-neutral-500">Not set</span>}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-neutral-500">Full Name</dt>
                <dd className="mt-1 text-sm font-medium text-neutral-900 dark:text-neutral-100">
                  {fullName || <span className="text-neutral-500">Not set</span>}
                </dd>
              </div>
            </dl>

            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-neutral-200 dark:border-neutral-800 pt-5">
              <p className="text-sm text-neutral-500">
                Sign out to clear your local JWT session tokens.
              </p>
              <Button variant="danger" onClick={handleLogout}>
                Logout
              </Button>
            </div>
          </CardContent>
        </Card>
      ) : null}
    </div>
  )
}

export default Account
