import { useEffect, useState } from 'react'
import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/useAuth'
import { isDesktop } from '../services/desktopUtils'
import ThemeToggle from '../components/ThemeToggle'
import InstallDesktopButton from '../components/InstallDesktopButton'

const navItems = [
  { to: '/dashboard', label: 'Overview' },
  { to: '/courses', label: 'Courses' },
  { to: '/projects', label: 'Projects' },
  { to: '/internships', label: 'Internships' },
  { to: '/progress', label: 'Progress' },
  { to: '/sessions', label: 'Sessions' },
  { to: '/goals', label: 'Goals' },
  { to: '/account', label: 'Account' },
]

function AppLayout() {
  const { user, logout, acceptConsent } = useAuth()
  const navigate = useNavigate()
  const [menuOpen, setMenuOpen] = useState(false)
  const [consentDismissed, setConsentDismissed] = useState(false)
  const [acceptingConsent, setAcceptingConsent] = useState(false)
  const [consentError, setConsentError] = useState('')
  const [updateInfo, setUpdateInfo] = useState(null)
  const [updateDismissed, setUpdateDismissed] = useState(false)
  const [online, setOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  )

  useEffect(() => {
    const desktop = isDesktop()
    let active = true
    let unsubscribe = null

    if (desktop && window.protrackerDesktop?.sync) {
      window.protrackerDesktop.sync
        .getStatus()
        .then((next) => {
          if (active && typeof next?.online === 'boolean') {
            setOnline(next.online)
          }
        })
        .catch(() => {})

      unsubscribe = window.protrackerDesktop.sync.onStatusChange((next) => {
        if (active && typeof next?.online === 'boolean') {
          setOnline(next.online)
        }
      })

      if (window.protrackerDesktop.checkForUpdates) {
        window.protrackerDesktop
          .checkForUpdates()
          .then((res) => {
            if (active && res?.updateAvailable) {
              setUpdateInfo(res)
            }
          })
          .catch(() => {})
      }
    }

    const handleOnline = () => {
      setOnline(true)
      if (desktop && window.protrackerDesktop?.sync?.runNow) {
        window.protrackerDesktop.sync.runNow().catch(() => {})
      }
    }

    const handleOffline = () => {
      setOnline(false)
    }

    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)

    return () => {
      active = false
      unsubscribe?.()
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  }, [])

  const handleLogout = () => {
    logout()
    navigate('/login', { replace: true })
  }

  const linkClass = ({ isActive }) =>
    `rounded-md px-3 py-1.5 text-sm font-medium transition-colors focus:outline-none focus:ring-2 focus:ring-neutral-900 dark:focus:ring-neutral-100 ${
      isActive
        ? 'bg-neutral-900 text-white dark:bg-neutral-100 dark:text-neutral-900'
        : 'text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100'
    }`

  const logoutButtonClass =
    'rounded-md bg-red-600 px-3 py-1.5 text-sm font-medium text-white transition-colors hover:bg-red-700 focus:outline-none focus:ring-2 focus:ring-red-600 focus:ring-offset-2 dark:bg-red-600 dark:hover:bg-red-500 dark:focus:ring-red-500 dark:focus:ring-offset-neutral-950'

  return (
    <div className="min-h-screen bg-white text-neutral-900 dark:bg-neutral-950 dark:text-neutral-100">
      <header className="border-b border-neutral-200 bg-white dark:border-neutral-800 dark:bg-neutral-950">
        <div className="flex h-14 w-full items-center justify-between gap-4 px-4 sm:px-6">
          <div className="flex items-center gap-6">
            <Link
              to="/dashboard"
              className="flex items-center gap-2.5 rounded-md px-1 text-xl font-bold tracking-tight text-neutral-900 focus:outline-none focus:ring-2 focus:ring-neutral-900 dark:text-neutral-100 dark:focus:ring-neutral-100"
            >
              <span
                className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                  online ? 'bg-emerald-500' : 'bg-red-500'
                }`}
                title={online ? 'Online' : 'Offline'}
                aria-label={online ? 'Online' : 'Offline'}
              />
              <span>ProTracker</span>
            </Link>

            <nav aria-label="Main navigation" className="hidden items-center gap-1 md:flex">
              {navItems.map((item) => (
                <NavLink key={item.to} to={item.to} className={linkClass}>
                  {item.label}
                </NavLink>
              ))}
            </nav>
          </div>

          <div className="hidden items-center gap-3 md:flex">
            {user && (
              <span className="text-sm text-neutral-500 dark:text-neutral-400">
                {user.username}
              </span>
            )}
            <InstallDesktopButton />
            <ThemeToggle />
            <button
              type="button"
              onClick={handleLogout}
              className={logoutButtonClass}
            >
              Logout
            </button>
          </div>

          <div className="flex items-center gap-2 md:hidden">
            <ThemeToggle />
            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              aria-expanded={menuOpen}
              aria-label={menuOpen ? 'Close navigation menu' : 'Open navigation menu'}
              className="rounded-md border border-neutral-200 bg-white px-3 py-1.5 text-sm font-medium text-neutral-900 hover:bg-neutral-50 focus:outline-none focus:ring-2 focus:ring-neutral-900 dark:border-neutral-800 dark:bg-neutral-950 dark:text-neutral-100 dark:hover:bg-neutral-900 dark:focus:ring-neutral-100"
            >
              {menuOpen ? 'Close' : 'Menu'}
            </button>
          </div>
        </div>

        {menuOpen && (
          <div className="border-t border-neutral-200 bg-white px-4 py-3 dark:border-neutral-800 dark:bg-neutral-950 md:hidden">
            <nav aria-label="Mobile navigation" className="flex flex-col gap-1">
              {navItems.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  onClick={() => setMenuOpen(false)}
                  className={linkClass}
                >
                  {item.label}
                </NavLink>
              ))}
            </nav>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-neutral-200 pt-3 dark:border-neutral-800">
              {user && (
                <span className="text-sm text-neutral-500 dark:text-neutral-400">
                  {user.username}
                </span>
              )}
              <div className="flex items-center gap-2">
                <InstallDesktopButton />
                <button
                  type="button"
                  onClick={handleLogout}
                  className={logoutButtonClass}
                >
                  Logout
                </button>
              </div>
            </div>
          </div>
        )}
      </header>

      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        {updateInfo?.updateAvailable && !updateDismissed && (
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-md border border-blue-200 bg-blue-50 px-4 py-3 text-sm dark:border-blue-900 dark:bg-blue-950/40">
            <p className="text-blue-900 dark:text-blue-200">
              A new version of ProTracker (<strong>v{updateInfo.latestVersion}</strong>) is
              available. You are currently on v{updateInfo.currentVersion}.
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => window.protrackerDesktop?.openExternal?.(updateInfo.releaseUrl)}
                className="rounded-md bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
              >
                Download Update
              </button>
              <button
                type="button"
                onClick={() => setUpdateDismissed(true)}
                className="rounded-md px-2 py-1.5 text-xs font-medium text-blue-700 hover:text-blue-900 dark:text-blue-300 dark:hover:text-blue-100"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}
        {user?.consent_status?.needs_renewed_consent && !consentDismissed && (
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-md border border-neutral-300 bg-neutral-50 px-4 py-3 text-sm dark:border-neutral-700 dark:bg-neutral-900">
            <p className="text-neutral-700 dark:text-neutral-300">
              Our{' '}
              <Link to="/terms" className="font-medium underline underline-offset-4">
                Terms &amp; Conditions
              </Link>{' '}
              and{' '}
              <Link to="/privacy" className="font-medium underline underline-offset-4">
                Privacy Policy
              </Link>{' '}
              have been updated (v{user.consent_status.terms_version} / v
              {user.consent_status.privacy_version}). Please review and accept to record your consent.
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={acceptingConsent}
                onClick={async () => {
                  setAcceptingConsent(true)
                  setConsentError('')
                  try {
                    await acceptConsent()
                    setConsentDismissed(true)
                  } catch (err) {
                    setConsentError(
                      err?.message || 'Unable to save consent right now. Try again when online.'
                    )
                  } finally {
                    setAcceptingConsent(false)
                  }
                }}
                className="rounded-md bg-neutral-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-neutral-800 disabled:opacity-50 dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-neutral-200"
              >
                {acceptingConsent ? 'Saving...' : 'I Agree'}
              </button>
              <button
                type="button"
                onClick={() => setConsentDismissed(true)}
                className="rounded-md px-2 py-1.5 text-xs font-medium text-neutral-500 hover:text-neutral-900 dark:hover:text-neutral-100"
              >
                Later
              </button>
            </div>
            {consentError && (
              <p className="w-full text-xs text-red-600 dark:text-red-400">
                {consentError}
              </p>
            )}
          </div>
        )}
        <Outlet />
      </main>
    </div>
  )
}

export default AppLayout
