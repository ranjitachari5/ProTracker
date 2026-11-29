import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../../context/useAuth'
import { useTheme } from '../../context/useTheme'
import { parseApiError } from '../../services/errorUtils'

const GIS_SCRIPT_SRC = 'https://accounts.google.com/gsi/client'

let gisLoadPromise = null

function loadGoogleIdentityScript() {
  if (window.google?.accounts?.id) {
    return Promise.resolve()
  }
  if (gisLoadPromise) {
    return gisLoadPromise
  }

  gisLoadPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${GIS_SCRIPT_SRC}"]`)
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true })
      existing.addEventListener(
        'error',
        () => reject(new Error('Failed to load Google Sign-In script.')),
        { once: true }
      )
      return
    }

    const script = document.createElement('script')
    script.src = GIS_SCRIPT_SRC
    script.async = true
    script.defer = true
    script.onload = () => resolve()
    script.onerror = () => {
      gisLoadPromise = null
      reject(new Error('Failed to load Google Sign-In script.'))
    }
    document.head.appendChild(script)
  })

  return gisLoadPromise
}

function GoogleGLogo() {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5 shrink-0" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.3 0 6.08-1.09 8.1-2.96l-3.88-3.05c-1.08.72-2.45 1.16-4.22 1.16-3.24 0-5.99-2.19-6.97-5.13H1.03v3.14C3.05 21.17 7.21 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.03 14.02c-.25-.74-.39-1.53-.39-2.34s.14-1.6.39-2.34V6.2H1.03A11.97 11.97 0 0 0 0 11.68c0 1.93.46 3.76 1.03 5.48l4-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.79 0 3.4.62 4.67 1.83l3.5-3.5C18.07 1.19 15.3 0 12 0 7.21 0 3.05 2.83 1.03 6.2l4 3.14c.98-2.94 3.73-4.59 6.97-4.59Z"
      />
    </svg>
  )
}

function GoogleLoginButton({
  disabled = false,
  rememberMe = false,
  text = 'continue_with',
  onSuccess,
  onError,
}) {
  const { googleLogin, googleDesktopLogin } = useAuth()
  const { theme } = useTheme()
  const isDesktop = Boolean(
    typeof window !== 'undefined' && window.protrackerDesktop?.isDesktop
  )

  const buttonContainerRef = useRef(null)
  const inFlightRef = useRef(false)
  const rememberMeRef = useRef(rememberMe)
  const onSuccessRef = useRef(onSuccess)
  const onErrorRef = useRef(onError)

  const [submitting, setSubmitting] = useState(false)
  const [gisReady, setGisReady] = useState(false)

  const clientId = (import.meta.env.VITE_GOOGLE_CLIENT_ID || '').trim()

  useEffect(() => {
    rememberMeRef.current = rememberMe
    onSuccessRef.current = onSuccess
    onErrorRef.current = onError
  }, [rememberMe, onSuccess, onError])

  useEffect(() => {
    if (isDesktop || !clientId) return

    let active = true

    loadGoogleIdentityScript()
      .then(() => {
        if (!active || !window.google?.accounts?.id || !buttonContainerRef.current) {
          return
        }

        window.google.accounts.id.initialize({
          client_id: clientId,
          callback: async (response) => {
            if (!response?.credential || inFlightRef.current) return
            inFlightRef.current = true
            setSubmitting(true)
            onErrorRef.current?.('')

            try {
              await googleLogin(response.credential, rememberMeRef.current)
              onSuccessRef.current?.()
            } catch (err) {
              const parsed = parseApiError(
                err,
                'Google Sign-In failed. Please try again.'
              )
              onErrorRef.current?.(parsed.message)
            } finally {
              inFlightRef.current = false
              setSubmitting(false)
            }
          },
          ux_mode: 'popup',
        })

        const container = buttonContainerRef.current
        container.innerHTML = ''
        const width = Math.min(Math.max(container.offsetWidth || 320, 220), 400)

        window.google.accounts.id.renderButton(container, {
          type: 'standard',
          theme: 'outline',
          size: 'large',
          text,
          shape: 'rectangular',
          logo_alignment: 'left',
          width,
        })

        setGisReady(true)
      })
      .catch(() => {
        if (active) {
          setGisReady(false)
        }
      })

    return () => {
      active = false
    }
  }, [isDesktop, clientId, googleLogin, text, theme])

  const handleDesktopClick = async () => {
    if (inFlightRef.current) return
    inFlightRef.current = true
    setSubmitting(true)
    onErrorRef.current?.('')

    try {
      await googleDesktopLogin()
      onSuccessRef.current?.()
    } catch (err) {
      const parsed = parseApiError(
        err,
        'Google Sign-In failed. Please try again.'
      )
      onErrorRef.current?.(parsed.message)
    } finally {
      inFlightRef.current = false
      setSubmitting(false)
    }
  }

  const handleFallbackClick = () => {
    if (!clientId) {
      onError?.('Google Sign-In is not configured (missing VITE_GOOGLE_CLIENT_ID).')
      return
    }
    onError?.('Google Sign-In could not be loaded. Please check your connection and try again.')
  }

  if (isDesktop) {
    return (
      <div className="relative w-full">
        <button
          type="button"
          disabled={disabled || submitting}
          onClick={handleDesktopClick}
          className="flex w-full items-center justify-center gap-3 rounded-md border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 px-4 py-2.5 text-sm font-medium text-neutral-900 dark:text-neutral-100 transition-colors hover:bg-neutral-50 dark:hover:bg-neutral-900 disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-neutral-900 dark:focus:ring-neutral-100"
        >
          <GoogleGLogo />
          <span>
            {submitting
              ? 'Signing in in browser...'
              : text === 'signup_with'
                ? 'Sign up with Google'
                : 'Continue with Google'}
          </span>
        </button>

        {submitting && (
          <p className="mt-2 text-center text-xs text-neutral-500">
            Complete Google sign-in in your browser...
          </p>
        )}
      </div>
    )
  }

  return (
    <div className="relative w-full">
      {clientId && (
        <div
          ref={buttonContainerRef}
          className={`flex w-full justify-center overflow-hidden rounded-md ${disabled || submitting ? 'pointer-events-none opacity-50' : ''
            }`}
        />
      )}

      {(!clientId || !gisReady) && (
        <button
          type="button"
          disabled={disabled || submitting}
          onClick={handleFallbackClick}
          className="flex w-full items-center justify-center gap-3 rounded-md border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-neutral-950 px-4 py-2.5 text-sm font-medium text-neutral-900 dark:text-neutral-100 transition-colors hover:bg-neutral-50 dark:hover:bg-neutral-900 disabled:cursor-not-allowed disabled:opacity-50 focus:outline-none focus:ring-2 focus:ring-neutral-900 dark:focus:ring-neutral-100"
        >
          <GoogleGLogo />
          <span>
            {submitting
              ? 'Signing in with Google...'
              : text === 'signup_with'
                ? 'Sign up with Google'
                : 'Continue with Google'}
          </span>
        </button>
      )}

      {submitting && (
        <p className="mt-2 text-center text-xs text-neutral-500">
          Verifying Google account...
        </p>
      )}
    </div>
  )
}

export default GoogleLoginButton
