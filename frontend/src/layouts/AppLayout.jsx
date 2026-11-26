import { useState } from 'react'
import { NavLink, Outlet, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/useAuth'
import ThemeToggle from '../components/ThemeToggle'

const navItems = [
  { to: '/dashboard', label: 'Dashboard' },
  { to: '/courses', label: 'Courses' },
  { to: '/progress', label: 'Progress' },
  { to: '/sessions', label: 'Sessions' },
  { to: '/goals', label: 'Goals' },
  { to: '/account', label: 'Account' },
]

function AppLayout() {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const [menuOpen, setMenuOpen] = useState(false)

  const handleLogout = () => {
    logout()
    navigate('/login', { replace: true })
  }

  const linkClass = ({ isActive }) =>
    `px-3 py-2 text-sm font-medium transition-colors rounded-md focus:outline-none focus:ring-2 focus:ring-neutral-600 dark:focus:ring-neutral-400 ${
      isActive
        ? 'text-black bg-neutral-100 border border-neutral-200 dark:text-white dark:bg-neutral-900 dark:border-neutral-800'
        : 'text-neutral-500 hover:text-neutral-800 dark:hover:text-neutral-200 border border-transparent'
    }`

  return (
    <div className="min-h-screen bg-white text-black dark:bg-black dark:text-white">
      <header className="border-b border-neutral-200 bg-white dark:border-neutral-800 dark:bg-black">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-4 sm:px-6">
          <div className="flex items-center gap-6">
            <NavLink
              to="/dashboard"
              className="rounded-md px-1 text-2xl font-semibold tracking-tight text-black focus:outline-none focus:ring-2 focus:ring-black dark:text-white dark:focus:ring-white"
            >
              ProTracker
            </NavLink>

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
              <span className="text-sm text-neutral-500">
                Signed in as <span className="text-neutral-800 dark:text-neutral-200">{user.username}</span>
              </span>
            )}
            <ThemeToggle />
            <button
              type="button"
              onClick={handleLogout}
              className="rounded-md border border-neutral-200 bg-white px-3 py-1.5 text-sm font-medium text-black transition-colors hover:border-black focus:outline-none focus:ring-2 focus:ring-black dark:border-neutral-800 dark:bg-black dark:text-white dark:hover:border-white dark:focus:ring-white"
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
              className="rounded-md border border-neutral-200 bg-white px-3 py-1.5 text-sm font-medium text-black hover:border-black focus:outline-none focus:ring-2 focus:ring-black dark:border-neutral-800 dark:bg-black dark:text-white dark:hover:border-white dark:focus:ring-white"
            >
              {menuOpen ? 'Close' : 'Menu'}
            </button>
          </div>
        </div>

        {menuOpen && (
          <div className="border-t border-neutral-200 bg-white px-4 py-3 dark:border-neutral-800 dark:bg-black md:hidden">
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
            <div className="mt-3 flex items-center justify-between border-t border-neutral-200 pt-3 dark:border-neutral-800">
              {user && (
                <span className="text-sm text-neutral-500">
                  Signed in as <span className="text-neutral-800 dark:text-neutral-200">{user.username}</span>
                </span>
              )}
              <button
                type="button"
                onClick={handleLogout}
                className="rounded-md border border-neutral-200 bg-white px-3 py-1.5 text-sm font-medium text-black hover:border-black focus:outline-none focus:ring-2 focus:ring-black dark:border-neutral-800 dark:bg-black dark:text-white dark:hover:border-white dark:focus:ring-white"
              >
                Logout
              </button>
            </div>
          </div>
        )}
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
        <Outlet />
      </main>
    </div>
  )
}

export default AppLayout
