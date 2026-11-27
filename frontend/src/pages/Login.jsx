import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../context/useAuth'
import { parseApiError } from '../services/errorUtils'
import { ErrorAlert, FieldError } from '../components/Alert'
import ThemeToggle from '../components/ThemeToggle'
import GoogleLoginButton from '../components/auth/GoogleLoginButton'

const animations = `
  @keyframes ghost-float { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-10px); } }
  @keyframes card-shake { 0%, 100% { transform: translateX(0); } 20%, 60% { transform: translateX(-8px); } 40%, 80% { transform: translateX(8px); } }
  .ghost-float { animation: ghost-float 3s ease-in-out infinite; }
  .card-shake { animation: card-shake 0.4s ease-in-out; }
  @media (prefers-reduced-motion: reduce) { .ghost-float, .card-shake { animation: none; } }
`

function Ghost({ mode, sad }) {
  const ghostRef = useRef(null)
  const [look, setLook] = useState({ x: 0, y: 0 })

  // Move the pupils towards the cursor (or finger)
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
      <ellipse cx={cx} cy="70" rx="13" ry="16" fill="#000000" />
      <g transform={`translate(${look.x} ${look.y})`}>
        <circle cx={cx} cy="70" r="5" fill="#ffffff" />
      </g>
    </g>
  )

  const closedEye = (cx) => (
    <path
      d={`M ${cx - 12} 70 Q ${cx} 82 ${cx + 12} 70`}
      fill="none"
      stroke="#000000"
      strokeWidth="4"
      strokeLinecap="round"
    />
  )

  const hiding = mode === 'hiding'
  const peeking = mode === 'peeking'

  return (
    <div ref={ghostRef} className="ghost-float mx-auto w-32 sm:w-36" aria-hidden="true">
      <svg viewBox="0 0 160 170" className="w-full">
        {/* body */}
        <path
          d="M25 80 C25 40 50 15 80 15 C110 15 135 40 135 80 L135 150 Q124 165 113 150 Q102 135 91 150 Q80 165 69 150 Q58 135 47 150 Q36 165 25 150 Z"
          fill="#ffffff"
          stroke="#262626"
          strokeWidth="2"
          strokeLinejoin="round"
        />

        {/* eyes */}
        {hiding || peeking ? closedEye(60) : openEye(60)}
        {hiding ? closedEye(100) : openEye(100)}

        {/* cheek accent */}
        <ellipse cx="44" cy="92" rx="9" ry="5" fill="#d4d4d4" />
        <ellipse cx="116" cy="92" rx="9" ry="5" fill="#d4d4d4" />

        {/* mouth */}
        {peeking ? (
          <circle cx="80" cy="98" r="5" fill="#000000" />
        ) : (
          <path
            d={sad ? 'M70 102 Q80 92 90 102' : 'M70 95 Q80 106 90 95'}
            fill="none"
            stroke="#000000"
            strokeWidth="3.5"
            strokeLinecap="round"
          />
        )}

        {/* little hands that come up to cover the eyes */}
        <g
          className="transition-all duration-300 ease-out"
          style={{ transform: hiding ? 'translateY(-38px)' : 'translateY(0)', opacity: hiding ? 1 : 0 }}
        >
          <ellipse cx="42" cy="118" rx="17" ry="12" fill="#ffffff" stroke="#000000" strokeWidth="2.5" />
          <ellipse cx="118" cy="118" rx="17" ry="12" fill="#ffffff" stroke="#000000" strokeWidth="2.5" />
        </g>
      </svg>
    </div>
  )
}

function EyeIcon({ open }) {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" />
      <circle cx="12" cy="12" r="3" />
      {!open && <path d="M4 4l16 16" />}
    </svg>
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

  // watching: follows cursor | hiding: eyes shut | peeking: one eye open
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
      await login({ username: username.trim(), password })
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
    'w-full rounded-md border border-neutral-200 bg-white px-4 py-3 text-black placeholder-neutral-500 transition-colors focus:border-black focus:outline-none focus:ring-1 focus:ring-black dark:border-neutral-800 dark:bg-black dark:text-white dark:focus:border-white dark:focus:ring-white'

  return (
    <div className="relative flex min-h-screen items-center justify-center bg-white px-4 py-10 text-black dark:bg-black dark:text-white">
      <style>{animations}</style>

      <div className="absolute right-4 top-4">
        <ThemeToggle />
      </div>

      <div className="relative w-full max-w-md">
        <div className="relative z-10 -mb-8">
          <Ghost mode={ghostMode} sad={Boolean(error)} />
        </div>

        <div className={`rounded-xl border border-neutral-200 bg-white p-6 pt-12 dark:border-neutral-800 dark:bg-black sm:p-8 sm:pt-12 ${error ? 'card-shake' : ''}`}>
          <div className="mb-8 text-center">
            <h1 className="text-2xl font-bold tracking-tight text-neutral-800 dark:text-neutral-200 sm:text-3xl">
              ProTracker
            </h1>
            <p className="mt-2 text-sm text-neutral-500">Sign in to continue your learning journey.</p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-5" noValidate>
            <div>
              <label htmlFor="username" className="mb-2 block text-sm font-medium text-neutral-800 dark:text-neutral-200">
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
              <label htmlFor="password" className="mb-2 block text-sm font-medium text-neutral-800 dark:text-neutral-200">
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
                  className={`${inputClass} pr-12`}
                />
                <button
                  type="button"
                  // keeps focus in the input so the ghost doesn't flicker
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => setShowPassword((value) => !value)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute inset-y-0 right-0 flex items-center rounded-r-md px-3 text-neutral-500 transition-colors hover:text-black focus:outline-none focus:ring-2 focus:ring-black dark:hover:text-white dark:focus:ring-white"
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
              className="w-full rounded-md bg-black px-4 py-3 text-sm font-semibold text-white transition-colors hover:bg-neutral-800 disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-black focus:ring-offset-2 focus:ring-offset-white dark:bg-white dark:text-black dark:hover:bg-neutral-200 dark:focus:ring-white dark:focus:ring-offset-black"
            >
              {submitting ? 'Signing in...' : 'Sign In'}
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
            disabled={submitting}
            onSuccess={() => navigate('/dashboard')}
            onError={(message) => setError(message)}
          />

          <p className="mt-6 text-center text-sm text-neutral-500">
            Don&apos;t have an account?{' '}
            <Link
              to="/register"
              className="rounded-sm font-medium text-black underline underline-offset-4 hover:text-neutral-700 focus:outline-none focus:ring-2 focus:ring-black dark:text-white dark:hover:text-neutral-300 dark:focus:ring-white"
            >
              Create one
            </Link>
          </p>
        </div>
      </div>
    </div>
  )
}

export default Login
