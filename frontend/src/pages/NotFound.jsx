import { Link } from 'react-router-dom'
import { useAuth } from '../context/useAuth'
import ThemeToggle from '../components/ThemeToggle'

function NotFound() {
  const { user } = useAuth()

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center bg-white px-4 text-center text-black dark:bg-black dark:text-white">
      <div className="absolute right-4 top-4">
        <ThemeToggle />
      </div>

      <div className="w-full max-w-md rounded-xl border border-neutral-200 bg-white p-8 dark:border-neutral-800 dark:bg-black">
        <p className="text-sm font-medium uppercase tracking-widest text-neutral-500">
          404
        </p>
        <h1 className="mt-3 text-2xl font-bold tracking-tight text-neutral-800 dark:text-neutral-200 sm:text-3xl">
          Page not found
        </h1>
        <p className="mt-2 text-sm text-neutral-500">
          The page you are looking for does not exist or has been moved.
        </p>

        <div className="mt-6 flex justify-center">
          <Link
            to={user ? '/dashboard' : '/login'}
            className="rounded-md bg-black px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-neutral-800 focus:outline-none focus:ring-2 focus:ring-black focus:ring-offset-2 focus:ring-offset-white dark:bg-white dark:text-black dark:hover:bg-neutral-200 dark:focus:ring-white dark:focus:ring-offset-black"
          >
            {user ? 'Back to Dashboard' : 'Go to Login'}
          </Link>
        </div>
      </div>
    </div>
  )
}

export default NotFound
