import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/useAuth'
import { parseApiError } from '../services/errorUtils'
import { ErrorAlert, FieldError } from '../components/Alert'
import ThemeToggle from '../components/ThemeToggle'
import GoogleLoginButton from '../components/auth/GoogleLoginButton'

function EyeIcon({ open }) {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
      <circle cx="12" cy="12" r="3" />
      {!open && <path d="M4 4l16 16" />}
    </svg>
  )
}

function Register() {
  const navigate = useNavigate()
  const { register } = useAuth()

  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [fieldErrors, setFieldErrors] = useState({})
  const [submitting, setSubmitting] = useState(false)

  const handleSubmit = async (event) => {
    event.preventDefault()
    setError('')
    setFieldErrors({})

    const localErrors = {}
    if (!username.trim()) localErrors.username = 'Username is required.'
    if (!email.trim()) localErrors.email = 'Email is required.'
    if (!password) localErrors.password = 'Password is required.'

    if (Object.keys(localErrors).length > 0) {
      setFieldErrors(localErrors)
      setError('Please fill in all required fields.')
      return
    }

    setSubmitting(true)
    try {
      await register({
        username: username.trim(),
        email: email.trim(),
        password,
      })
      navigate('/dashboard')
    } catch (err) {
      const parsed = parseApiError(err, 'Registration failed. Please check your details.')
      setError(parsed.message)
      setFieldErrors(parsed.fieldErrors)
    } finally {
      setSubmitting(false)
    }
  }

  const inputClass =
    'w-full rounded-md border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-black px-4 py-3 text-neutral-800 dark:text-neutral-200 placeholder-neutral-500 transition-colors focus:border-neutral-600 dark:focus:border-neutral-400 focus:outline-none focus:ring-1 focus:ring-neutral-600 dark:focus:ring-neutral-400'

  return (
    <div className="relative flex min-h-screen items-center justify-center bg-white dark:bg-black px-4 py-10 text-neutral-800 dark:text-neutral-200">
      <div className="absolute right-4 top-4">
        <ThemeToggle />
      </div>
      <div className="w-full max-w-md rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-black p-6 sm:p-8">
        <div className="mb-8 text-center">
          <h1 className="text-2xl font-bold tracking-tight text-neutral-800 dark:text-neutral-200 sm:text-3xl">
            Create Account
          </h1>
          <p className="mt-2 text-sm text-neutral-500">
            Start tracking your courses, sessions, and goals.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5" noValidate>
          <div>
            <label htmlFor="reg-username" className="mb-2 block text-sm font-medium text-neutral-800 dark:text-neutral-200">
              Username
            </label>
            <input
              id="reg-username"
              type="text"
              autoComplete="username"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              placeholder="Choose a username"
              required
              aria-invalid={Boolean(fieldErrors.username)}
              className={inputClass}
            />
            <FieldError message={fieldErrors.username} />
          </div>

          <div>
            <label htmlFor="reg-email" className="mb-2 block text-sm font-medium text-neutral-800 dark:text-neutral-200">
              Email
            </label>
            <input
              id="reg-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              placeholder="you@example.com"
              required
              aria-invalid={Boolean(fieldErrors.email)}
              className={inputClass}
            />
            <FieldError message={fieldErrors.email} />
          </div>

          <div>
            <label htmlFor="reg-password" className="mb-2 block text-sm font-medium text-neutral-800 dark:text-neutral-200">
              Password
            </label>
            <div className="relative">
              <input
                id="reg-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Create a strong password"
                required
                aria-invalid={Boolean(fieldErrors.password)}
                className={`${inputClass} pr-12`}
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute inset-y-0 right-0 flex items-center px-3 text-neutral-500 transition-colors hover:text-neutral-800 dark:hover:text-neutral-200 focus:outline-none focus:ring-2 focus:ring-neutral-600 dark:focus:ring-neutral-400 rounded-r-md"
              >
                <EyeIcon open={showPassword} />
              </button>
            </div>
            <FieldError message={fieldErrors.password} />
          </div>

          <ErrorAlert message={error} />

          <button
            type="submit"
            disabled={submitting}
            className="w-full rounded-md bg-neutral-800 dark:bg-neutral-200 px-4 py-3 text-sm font-semibold text-neutral-100 dark:text-neutral-900 transition-colors hover:bg-neutral-700 dark:hover:bg-neutral-300 disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-neutral-600 dark:focus:ring-neutral-400 focus:ring-offset-2 focus:ring-offset-white dark:focus:ring-offset-black"
          >
            {submitting ? 'Creating account...' : 'Create Account'}
          </button>
        </form>

        <div className="my-5 flex items-center gap-3" aria-hidden="true">
          <div className="h-px flex-1 bg-neutral-200 dark:bg-neutral-800" />
          <span className="text-xs font-medium uppercase tracking-wider text-neutral-500">
            OR
          </span>
          <div className="h-px flex-1 bg-neutral-200 dark:bg-neutral-800" />
        </div>

        <GoogleLoginButton
          text="signup_with"
          disabled={submitting}
          onSuccess={() => navigate('/dashboard')}
          onError={(message) => setError(message)}
        />

        <p className="mt-6 text-center text-sm text-neutral-500">
          Already have an account?{' '}
          <Link
            to="/login"
            className="font-medium text-neutral-800 dark:text-neutral-200 underline underline-offset-4 hover:text-neutral-700 dark:hover:text-neutral-300 focus:outline-none focus:ring-2 focus:ring-neutral-600 dark:focus:ring-neutral-400 rounded-sm"
          >
            Sign in
          </Link>
        </p>
      </div>
    </div>
  )
}

export default Register
