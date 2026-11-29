import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/useAuth'
import { parseApiError } from '../services/errorUtils'
import { ErrorAlert, FieldError } from '../components/Alert'
import Button from '../components/ui/Button'
import ThemeToggle from '../components/ThemeToggle'
import GoogleLoginButton from '../components/auth/GoogleLoginButton'

const animations = `
  @keyframes ghost-float { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-10px); } }
  @keyframes card-shake { 0%, 100% { transform: translateX(0); } 20%, 60% { transform: translateX(-8px); } 40%, 80% { transform: translateX(8px); } }
  .ghost-float { animation: ghost-float 3s ease-in-out infinite; }
  .card-shake { animation: card-shake 0.4s ease-in-out; }
  @media (prefers-reduced-motion: reduce) { .ghost-float, .card-shake { animation: none; } }
`

const purposePoints = [
  'Track courses across YouTube, Udemy, Coursera, and custom sources in one place.',
  'Import YouTube playlists and calculate progress automatically from completed lessons.',
  'Log daily learning sessions to keep a consistent study routine.',
  'Set course completion and daily minute goals that update from your activity.',
]

function Ghost({ mode, sad }) {
  const ghostRef = useRef(null)
  const [look, setLook] = useState({ x: 0, y: 0 })

  useEffect(() => {
    const handleMove = (event) => {
      if (!ghostRef.current) return
      const box = ghostRef.current.getBoundingClientRect()
      const dx = event.clientX - (box.left + box.width / 2)
      const dy = event.clientY - (box.top + box.height / 2)
      const angle = Math.atan2(dy, dx)
      const distance = Math.min(Math.hypot(dx, dy) / 25, 6)
      setLook({ x: Math.cos(angle) * distance, y: Math.sin(angle) * distance })
    }

    window.addEventListener('pointermove', handleMove)
    window.addEventListener('pointerdown', handleMove)
    return () => {
      window.removeEventListener('pointermove', handleMove)
      window.removeEventListener('pointerdown', handleMove)
    }
  }, [])

  const openEye = (cx) => (
    <g>
      <ellipse cx={cx} cy="70" rx="13" ry="16" fill="#171717" />
      <g transform={`translate(${look.x} ${look.y})`}>
        <circle cx={cx} cy="70" r="5" fill="#ffffff" />
      </g>
    </g>
  )

  const closedEye = (cx) => (
    <path
      d={`M ${cx - 12} 70 Q ${cx} 82 ${cx + 12} 70`}
      fill="none"
      stroke="#171717"
      strokeWidth="4"
      strokeLinecap="round"
    />
  )

  const hiding = mode === 'hiding'
  const peeking = mode === 'peeking'

  return (
    <div ref={ghostRef} className="ghost-float mx-auto w-32 sm:w-36" aria-hidden="true">
      <svg viewBox="0 0 160 170" className="w-full">
        <path
          d="M25 80 C25 40 50 15 80 15 C110 15 135 40 135 80 L135 150 Q124 165 113 150 Q102 135 91 150 Q80 165 69 150 Q58 135 47 150 Q36 165 25 150 Z"
          fill="#ffffff"
          stroke="#e5e5e5"
          strokeWidth="2"
          strokeLinejoin="round"
        />

        {hiding || peeking ? closedEye(60) : openEye(60)}
        {hiding ? closedEye(100) : openEye(100)}

        <ellipse cx="44" cy="92" rx="9" ry="5" fill="#e5e5e5" />
        <ellipse cx="116" cy="92" rx="9" ry="5" fill="#e5e5e5" />

        {peeking ? (
          <circle cx="80" cy="98" r="5" fill="#171717" />
        ) : (
          <path
            d={sad ? 'M70 102 Q80 92 90 102' : 'M70 95 Q80 106 90 95'}
            fill="none"
            stroke="#171717"
            strokeWidth="3.5"
            strokeLinecap="round"
          />
        )}

        <g
          className="transition-all duration-300 ease-out"
          style={{ transform: hiding ? 'translateY(-38px)' : 'translateY(0)', opacity: hiding ? 1 : 0 }}
        >
          <ellipse cx="42" cy="118" rx="17" ry="12" fill="#ffffff" stroke="#171717" strokeWidth="2.5" />
          <ellipse cx="118" cy="118" rx="17" ry="12" fill="#ffffff" stroke="#171717" strokeWidth="2.5" />
        </g>
      </svg>
    </div>
  )
}

function Login() {
  const navigate = useNavigate()
  const { login } = useAuth()

  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [fieldErrors, setFieldErrors] = useState({})
  const [submitting, setSubmitting] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [passwordFocused, setPasswordFocused] = useState(false)
  const [rememberMe, setRememberMe] = useState(false)

  const ghostMode = !passwordFocused ? 'watching' : showPassword ? 'peeking' : 'hiding'

  const handleSubmit = async (event) => {
    event.preventDefault()
    setError('')
    setFieldErrors({})

    if (!username.trim() || !password) {
      setError('Username and password are required.')
      return
    }

    setSubmitting(true)
    try {
      await login({ username: username.trim(), password }, rememberMe)
      navigate('/dashboard')
    } catch (err) {
      const parsed = parseApiError(err, 'Login failed. Check your credentials.')
      setError(parsed.message)
      setFieldErrors(parsed.fieldErrors)
    } finally {
      setSubmitting(false)
    }
  }

  const inputClass =
    'w-full rounded-md border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 px-3.5 py-2.5 text-sm text-neutral-900 dark:text-neutral-100 placeholder-neutral-400 transition-colors focus:border-neutral-900 dark:focus:border-neutral-100 focus:outline-none focus:ring-2 focus:ring-neutral-900/10 dark:focus:ring-neutral-100/20'

  return (
    <div className="grid min-h-screen bg-white dark:bg-neutral-950 text-neutral-900 dark:text-neutral-100 lg:grid-cols-2">
      <style>{animations}</style>

      {/* Left Column: Logo & Why ProTracker Was Built */}
      <div className="flex flex-col justify-center bg-black px-6 py-12 text-white sm:px-12 lg:px-16">
        <div className="mx-auto w-full max-w-md space-y-8">
          <img
            src="/logo.jpg"
            alt="ProTracker Learning Progress"
            className="w-56 sm:w-64"
          />

          <div className="space-y-3 border-t border-neutral-800 pt-6">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-neutral-400">
              Why ProTracker
            </h2>
            <ul className="space-y-3 text-sm leading-relaxed text-neutral-300">
              {purposePoints.map((point) => (
                <li key={point} className="flex items-start gap-2.5">
                  <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-white" aria-hidden="true" />
                  <span>{point}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      {/* Right Column: Ghost & Login Form */}
      <div className="relative flex items-center justify-center bg-white dark:bg-neutral-950 px-4 py-10 sm:px-8">
        <div className="absolute right-4 top-4 sm:right-6 sm:top-6">
          <ThemeToggle />
        </div>
        <div className="relative w-full max-w-md">
          <div className="relative z-10 -mb-8">
            <Ghost mode={ghostMode} sad={Boolean(error)} />
          </div>

          <div className={`rounded-md border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 p-6 pt-12 sm:p-8 sm:pt-12 ${error ? 'card-shake' : ''}`}>
            <div className="mb-6">
              <h1 className="text-xl font-semibold tracking-tight text-neutral-900 dark:text-neutral-100">
                ProTracker
              </h1>
              <p className="mt-1 text-sm text-neutral-500">
                Sign in to continue your learning journey.
              </p>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              <div>
                <label htmlFor="username" className="mb-1.5 block text-sm font-medium text-neutral-900 dark:text-neutral-100">
                  Username
                </label>
                <input
                  id="username"
                  type="text"
                  autoComplete="username"
                  value={username}
                  onChange={(event) => setUsername(event.target.value)}
                  placeholder="Enter your username"
                  required
                  aria-invalid={Boolean(fieldErrors.username)}
                  className={inputClass}
                />
                <FieldError message={fieldErrors.username} />
              </div>

              <div>
                <label htmlFor="password" className="mb-1.5 block text-sm font-medium text-neutral-900 dark:text-neutral-100">
                  Password
                </label>
                <div className="relative">
                  <input
                    id="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    onFocus={() => setPasswordFocused(true)}
                    onBlur={() => setPasswordFocused(false)}
                    placeholder="Enter your password"
                    required
                    aria-invalid={Boolean(fieldErrors.password)}
                    className={`${inputClass} pr-16`}
                  />
                  <button
                    type="button"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => setShowPassword((value) => !value)}
                    className="absolute inset-y-0 right-0 flex items-center rounded-r-md px-3 text-xs font-medium text-neutral-500 transition-colors hover:text-neutral-900 dark:hover:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-neutral-900 dark:focus:ring-neutral-100"
                  >
                    {showPassword ? 'Hide' : 'Show'}
                  </button>
                </div>
                <FieldError message={fieldErrors.password} />
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-sm text-neutral-600 dark:text-neutral-400">
                <input
                  id="remember-me"
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(event) => setRememberMe(event.target.checked)}
                  className="h-4 w-4 rounded border-neutral-300 accent-neutral-900 focus:ring-2 focus:ring-neutral-900 dark:border-neutral-700 dark:accent-neutral-100 dark:focus:ring-neutral-100"
                />
                <span>Remember me</span>
              </label>

              <ErrorAlert message={error} />

              <Button type="submit" size="lg" className="w-full" disabled={submitting}>
                {submitting ? 'Signing in...' : 'Sign In'}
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
              disabled={submitting}
              rememberMe={rememberMe}
              onSuccess={() => navigate('/dashboard')}
              onError={(message) => setError(message)}
            />

            <p className="mt-6 text-center text-sm text-neutral-500">
              Don&apos;t have an account?{' '}
              <Link
                to="/register"
                className="font-medium text-neutral-900 dark:text-neutral-100 underline underline-offset-4 hover:text-neutral-700 dark:hover:text-neutral-300 focus:outline-none focus:ring-2 focus:ring-neutral-900 dark:focus:ring-neutral-100 rounded-sm"
              >
                Create one
              </Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}

export default Login
