import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../context/useAuth'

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
      <ellipse cx={cx} cy="70" rx="13" ry="16" fill="black" />
      <g transform={`translate(${look.x} ${look.y})`}>
        <circle cx={cx} cy="70" r="6" fill="#38bdf8" />
        <circle cx={cx + 2} cy="67" r="2.5" fill="white" />
      </g>
    </g>
  )

  const closedEye = (cx) => (
    <path
      d={`M ${cx - 12} 70 Q ${cx} 82 ${cx + 12} 70`}
      fill="none"
      stroke="#0f172a"
      strokeWidth="4"
      strokeLinecap="round"
    />
  )

  const hiding = mode === 'hiding'
  const peeking = mode === 'peeking'

  return (
    <div ref={ghostRef} className="ghost-float mx-auto w-36" aria-hidden="true">
      <svg viewBox="0 0 160 170" className="w-full drop-shadow-lg">
        {/* body */}
        <path
          d="M25 80 C25 40 50 15 80 15 C110 15 135 40 135 80 L135 150 Q124 165 113 150 Q102 135 91 150 Q80 165 69 150 Q58 135 47 150 Q36 165 25 150 Z"
          fill="white"
          stroke="black"
          strokeWidth="1"
          strokeLinejoin="round"
        />

        {/* eyes */}
        {hiding || peeking ? closedEye(60) : openEye(60)}
        {hiding ? closedEye(100) : openEye(100)}

        {/* blush */}
        <ellipse cx="44" cy="92" rx="9" ry="5" fill="#f9a8d4" opacity="0.8" />
        <ellipse cx="116" cy="92" rx="9" ry="5" fill="#f9a8d4" opacity="0.8" />

        {/* mouth */}
        {peeking ? (
          <circle cx="80" cy="98" r="5" fill="#0f172a" />
        ) : (
          <path
            d={sad ? 'M70 102 Q80 92 90 102' : 'M70 95 Q80 106 90 95'}
            fill="none"
            stroke="#0f172a"
            strokeWidth="3.5"
            strokeLinecap="round"
          />
        )}

        {/* little hands that come up to cover the eyes */}
        <g
          className="transition-all duration-300 ease-out"
          style={{ transform: hiding ? 'translateY(-38px)' : 'translateY(0)', opacity: hiding ? 1 : 0 }}
        >
          <ellipse cx="42" cy="118" rx="17" ry="12" fill="#dbeafe" stroke="#2563eb" strokeWidth="3" />
          <ellipse cx="118" cy="118" rx="17" ry="12" fill="#dbeafe" stroke="#2563eb" strokeWidth="3" />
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
  const [submitting, setSubmitting] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const [passwordFocused, setPasswordFocused] = useState(false)

  // watching: follows cursor | hiding: eyes shut | peeking: one eye open
  const ghostMode = !passwordFocused ? 'watching' : showPassword ? 'peeking' : 'hiding'

  const handleSubmit = async (event) => {
    event.preventDefault()
    setError('')
    setSubmitting(true)

    try {
      await login({ username, password })
      navigate('/dashboard')
    } catch (err) {
      const message = err.response?.data?.detail
      setError(message || 'Login failed. Check your credentials.')
    } finally {
      setSubmitting(false)
    }
  }

  const inputClass =
    'w-full rounded-xl border-2 border-slate-200 bg-white px-4 py-3 text-slate-900 placeholder-slate-400 outline-none transition focus:border-blue-600 focus:ring-4 focus:ring-blue-100'

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden bg-white px-4 py-10">
      <style>{animations}</style>

      <div className="relative w-full max-w-md">
        <div className="relative z-10 -mb-8">
          <Ghost mode={ghostMode} sad={Boolean(error)} />
        </div>

        <div className={`rounded-3xl  border border-slate-200 bg-white p-8 pt-12 shadow-xl ${error ? 'card-shake' : ''}`}>
          <div className="mb-8 text-center">
            <h1 className="text-3xl font-bold text-blue-600">
              ProTracker
            </h1>
            <p className="mt-2 text-slate-500">Sign in to continue your learning journey.</p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label htmlFor="username" className="mb-2 block text-sm font-medium text-slate-700">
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
                className={inputClass}
              />
            </div>

            <div>
              <label htmlFor="password" className="mb-2 block text-sm font-medium text-slate-700">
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
                  className={`${inputClass} pr-12`}
                />
                <button
                  type="button"
                  // keeps focus in the input so the ghost doesn't flicker
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => setShowPassword((value) => !value)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute inset-y-0 right-0 flex items-center px-4 text-slate-400 transition hover:text-blue-600"
                >
                  <EyeIcon open={showPassword} />
                </button>
              </div>
            </div>

            {error && (
              <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-600">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={submitting}
              className="w-full rounded-xl bg-blue-600 px-4 py-3 font-semibold text-white shadow-md transition hover:scale-[1.02] hover:bg-blue-700 active:scale-95 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {submitting ? 'Signing in...' : 'Sign In'}
            </button>
          </form>
        </div>
      </div>
    </div>
  )
}

export default Login