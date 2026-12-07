import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/useAuth'
import { parseApiError } from '../services/errorUtils'
import { ErrorAlert, FieldError } from '../components/Alert'
import Button from '../components/ui/Button'
import ThemeToggle from '../components/ThemeToggle'
import GoogleLoginButton from '../components/auth/GoogleLoginButton'
import InstallDesktopButton from '../components/InstallDesktopButton'

function Register() {
  const navigate = useNavigate()
  const { register } = useAuth()

  const [username, setUsername] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [acceptedConsent, setAcceptedConsent] = useState(false)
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
    if (!acceptedConsent) {
      localErrors.consent =
        'You must read and agree to the Terms & Conditions and Privacy Policy.'
    }

    if (Object.keys(localErrors).length > 0) {
      setFieldErrors(localErrors)
      setError(
        !acceptedConsent && username.trim() && email.trim() && password
          ? 'You must read and agree to the Terms & Conditions and Privacy Policy.'
          : 'Please fill in all required fields.'
      )
      return
    }

    setSubmitting(true)
    try {
      await register({
        username: username.trim(),
        email: email.trim(),
        password,
        terms_accepted: acceptedConsent,
        privacy_accepted: acceptedConsent,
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
    'w-full rounded-md border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 px-3.5 py-2.5 text-sm text-neutral-900 dark:text-neutral-100 placeholder-neutral-400 transition-colors focus:border-neutral-900 dark:focus:border-neutral-100 focus:outline-none focus:ring-2 focus:ring-neutral-900/10 dark:focus:ring-neutral-100/20'

  return (
    <div className="relative flex min-h-screen items-center justify-center bg-white dark:bg-neutral-950 px-4 py-10 text-neutral-900 dark:text-neutral-100">
      <div className="absolute right-4 top-4 sm:right-6 sm:top-6">
        <ThemeToggle />
      </div>
      <div className="w-full max-w-md rounded-md border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-6 sm:p-8">
        <div className="mb-6">
          <h1 className="text-xl font-semibold tracking-tight text-neutral-900 dark:text-neutral-100">
            Create Account
          </h1>
          <p className="mt-1 text-sm text-neutral-500">
            Start tracking your courses, sessions, and goals.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div>
            <label htmlFor="reg-username" className="mb-1.5 block text-sm font-medium text-neutral-900 dark:text-neutral-100">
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
            <label htmlFor="reg-email" className="mb-1.5 block text-sm font-medium text-neutral-900 dark:text-neutral-100">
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
            <label htmlFor="reg-password" className="mb-1.5 block text-sm font-medium text-neutral-900 dark:text-neutral-100">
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
                className={`${inputClass} pr-16`}
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute inset-y-0 right-0 flex items-center rounded-r-md px-3 text-xs font-medium text-neutral-500 transition-colors hover:text-neutral-900 dark:hover:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-neutral-900 dark:focus:ring-neutral-100"
              >
                {showPassword ? 'Hide' : 'Show'}
              </button>
            </div>
            <FieldError message={fieldErrors.password} />
          </div>

          <div>
            <label className="flex items-start gap-2.5 text-sm text-neutral-700 dark:text-neutral-300 cursor-pointer">
              <input
                type="checkbox"
                checked={acceptedConsent}
                onChange={(event) => {
                  setAcceptedConsent(event.target.checked)
                  if (event.target.checked) {
                    setFieldErrors((prev) => ({ ...prev, consent: '' }))
                  }
                }}
                className="mt-0.5 h-4 w-4 rounded border-neutral-300 dark:border-neutral-700 text-neutral-900 dark:text-neutral-100 focus:ring-2 focus:ring-neutral-900 dark:focus:ring-neutral-100"
              />
              <span>
                I have read and agree to the{' '}
                <Link
                  to="/terms"
                  className="font-medium text-neutral-900 dark:text-neutral-100 underline underline-offset-4 hover:text-neutral-700 dark:hover:text-neutral-300"
                >
                  Terms &amp; Conditions
                </Link>{' '}
                and{' '}
                <Link
                  to="/privacy"
                  className="font-medium text-neutral-900 dark:text-neutral-100 underline underline-offset-4 hover:text-neutral-700 dark:hover:text-neutral-300"
                >
                  Privacy Policy
                </Link>
                .
              </span>
            </label>
            <FieldError
              message={
                fieldErrors.consent ||
                fieldErrors.terms_accepted ||
                fieldErrors.privacy_accepted
              }
            />
          </div>

          <ErrorAlert message={error} />

          <Button
            type="submit"
            size="lg"
            className="w-full"
            disabled={submitting || !acceptedConsent}
          >
            {submitting ? 'Creating account...' : 'Create Account'}
          </Button>
        </form>

        <div className="my-5 flex items-center gap-3" aria-hidden="true">
          <div className="h-px flex-1 bg-neutral-200" />
          <span className="text-xs font-medium uppercase tracking-wider text-neutral-500">
            OR
          </span>
          <div className="h-px flex-1 bg-neutral-200" />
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
            className="font-medium text-neutral-900 dark:text-neutral-100 underline underline-offset-4 hover:text-neutral-700 dark:hover:text-neutral-300 focus:outline-none focus:ring-2 focus:ring-neutral-900 dark:focus:ring-neutral-100 rounded-sm"
          >
            Sign in
          </Link>
        </p>
        <div className="mt-4 text-center">
          <InstallDesktopButton variant="link" />
        </div>
      </div>
    </div>
  )
}

export default Register
