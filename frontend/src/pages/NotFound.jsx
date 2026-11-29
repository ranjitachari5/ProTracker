import { Link } from 'react-router-dom'
import { useAuth } from '../context/useAuth'
import ThemeToggle from '../components/ThemeToggle'

function NotFound() {
  const { user } = useAuth()

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center bg-white dark:bg-neutral-950 px-4 text-left text-neutral-900 dark:text-neutral-100">
      <div className="absolute right-4 top-4 sm:right-6 sm:top-6">
        <ThemeToggle />
      </div>
      <div className="w-full max-w-md rounded-md border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-8">
        <p className="text-xs font-medium uppercase tracking-widest text-neutral-500">
          404
        </p>
        <h1 className="mt-2 text-2xl font-semibold tracking-tight text-neutral-900 dark:text-neutral-100">
          Page not found
        </h1>
        <p className="mt-2 text-sm text-neutral-500">
          The page you are looking for does not exist or has been moved.
        </p>

        <div className="mt-6">
          <Link
            to={user ? '/dashboard' : '/login'}
            className="inline-flex h-9 items-center rounded-md bg-neutral-900 dark:bg-neutral-100 px-4 text-sm font-medium text-white dark:text-neutral-900 transition-colors hover:bg-neutral-800 dark:hover:bg-neutral-200 focus:outline-none focus:ring-2 focus:ring-neutral-900 dark:focus:ring-neutral-100 focus:ring-offset-2 focus:ring-offset-white dark:focus:ring-offset-neutral-950"
          >
            {user ? 'Back to Dashboard' : 'Go to Login'}
          </Link>
        </div>
      </div>
    </div>
  )
}

export default NotFound
