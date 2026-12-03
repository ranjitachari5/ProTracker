import { describe, expect, it, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import axios from 'axios'

import Login from '../pages/Login'
import Register from '../pages/Register'
import App from '../App'
import AuthContext from '../context/authContext'
import ThemeContext from '../context/themeContext'
import api from '../services/api'
import { parseApiError } from '../services/errorUtils'
import { clearTokens, getAccessToken, setTokens } from '../services/tokenStorage'

function renderWithProviders(ui, { authValue = {}, route = '/login' } = {}) {
  const defaultAuth = {
    user: null,
    loading: false,
    login: vi.fn(),
    googleLogin: vi.fn(),
    googleDesktopLogin: vi.fn(),
    register: vi.fn(),
    logout: vi.fn(),
    acceptConsent: vi.fn(),
    ...authValue,
  }
  const defaultTheme = { theme: 'light', toggleTheme: vi.fn() }

  return render(
    <ThemeContext.Provider value={defaultTheme}>
      <AuthContext.Provider value={defaultAuth}>
        <MemoryRouter initialEntries={[route]}>
          <Routes>
            <Route path="/login" element={ui} />
            <Route path="/register" element={ui} />
            <Route path="/dashboard" element={<div>Dashboard Page</div>} />
            <Route path="/terms" element={<div>Terms Page</div>} />
            <Route path="/privacy" element={<div>Privacy Page</div>} />
          </Routes>
        </MemoryRouter>
      </AuthContext.Provider>
    </ThemeContext.Provider>
  )
}

describe('Login component', () => {
  it('validates empty fields and displays server error on failure', async () => {
    const user = userEvent.setup()
    const loginMock = vi.fn().mockRejectedValue({
      response: { status: 429, data: { detail: 'Request was throttled.' } },
    })

    renderWithProviders(<Login />, { authValue: { login: loginMock }, route: '/login' })

    await user.click(screen.getByRole('button', { name: /sign in/i }))
    expect(screen.getByText(/required/i)).toBeInTheDocument()

    await user.type(screen.getByLabelText(/username/i), 'ranjit')
    await user.type(screen.getByLabelText(/password/i, { selector: 'input' }), 'wrongpass')
    await user.click(screen.getByRole('button', { name: /sign in/i }))

    await waitFor(() => {
      expect(loginMock).toHaveBeenCalledTimes(1)
      expect(screen.getByText(/request was throttled/i)).toBeInTheDocument()
    })
  })

  it('submits credentials and navigates to dashboard on success', async () => {
    const user = userEvent.setup()
    const loginMock = vi.fn().mockResolvedValue({ id: 1, username: 'ranjit' })

    renderWithProviders(<Login />, { authValue: { login: loginMock }, route: '/login' })

    await user.type(screen.getByLabelText(/username/i), 'ranjit')
    await user.type(screen.getByLabelText(/password/i, { selector: 'input' }), 'StrongPass123!')
    await user.click(screen.getByRole('button', { name: /sign in/i }))

    await waitFor(() => {
      expect(screen.getByText('Dashboard Page')).toBeInTheDocument()
    })
  })
})

describe('Register component & legal consent', () => {
  it('keeps Create Account disabled until consent checkbox is checked and sends consent flags', async () => {
    const user = userEvent.setup()
    const registerMock = vi.fn().mockResolvedValue({ id: 2, username: 'newuser' })

    renderWithProviders(<Register />, { authValue: { register: registerMock }, route: '/register' })

    const submitBtn = screen.getByRole('button', { name: /create account/i })
    expect(submitBtn).toBeDisabled()
    expect(screen.getByRole('link', { name: /terms & conditions/i })).toHaveAttribute(
      'href',
      '/terms'
    )
    expect(screen.getByRole('link', { name: /privacy policy/i })).toHaveAttribute(
      'href',
      '/privacy'
    )

    await user.type(screen.getByLabelText(/username/i), 'newuser')
    await user.type(screen.getByLabelText(/email/i), 'new@example.com')
    await user.type(screen.getByLabelText(/password/i, { selector: 'input' }), 'StrongPass123!')
    await user.click(screen.getByRole('checkbox'))

    expect(submitBtn).toBeEnabled()
    await user.click(submitBtn)

    await waitFor(() => {
      expect(registerMock).toHaveBeenCalledWith({
        username: 'newuser',
        email: 'new@example.com',
        password: 'StrongPass123!',
        terms_accepted: true,
        privacy_accepted: true,
      })
      expect(screen.getByText('Dashboard Page')).toBeInTheDocument()
    })
  })
})

describe('ProtectedRoute & GuestRoute', () => {
  it('redirects unauthenticated users from /dashboard to /login', () => {
    window.history.pushState({}, '', '/dashboard')
    render(
      <ThemeContext.Provider value={{ theme: 'light', toggleTheme: vi.fn() }}>
        <AuthContext.Provider value={{ user: null, loading: false }}>
          <App />
        </AuthContext.Provider>
      </ThemeContext.Provider>
    )
    expect(screen.getByRole('button', { name: /sign in/i })).toBeInTheDocument()
  })
})

describe('API token refresh & error parsing', () => {
  beforeEach(() => {
    clearTokens()
    vi.restoreAllMocks()
  })

  it('refreshes access token on 401 and retries the failed request', async () => {
    setTokens('expired-access', 'valid-refresh', true)

    const postSpy = vi.spyOn(axios, 'post').mockResolvedValueOnce({
      data: { access: 'fresh-access-token' },
    })

    let calls = 0
    api.defaults.adapter = async (config) => {
      calls += 1
      if (calls === 1) {
        const err = new Error('Unauthorized')
        err.config = config
        err.response = { status: 401, data: { detail: 'Token expired' } }
        throw err
      }
      return {
        data: { ok: true },
        status: 200,
        statusText: 'OK',
        headers: {},
        config,
      }
    }

    const res = await api.get('/courses/')
    expect(res.data).toEqual({ ok: true })
    expect(postSpy).toHaveBeenCalledTimes(1)
    expect(getAccessToken()).toBe('fresh-access-token')
  })

  it('formats 429 and field errors cleanly in parseApiError', () => {
    expect(
      parseApiError({ response: { status: 429 } }).message
    ).toMatch(/too many requests/i)
    expect(
      parseApiError({ response: { status: 400, data: { email: ['Already taken'] } } })
    ).toEqual({
      message: 'Please fix the highlighted fields.',
      fieldErrors: { email: 'Already taken' },
    })
  })
})
