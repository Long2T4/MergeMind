import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import { ROUTER_FUTURE } from '../routerFuture'
import * as api from '../services/api'
import Stage12Shell from '../stage12/Stage12Shell'
import { mockApi } from './fixtures'

// A Supabase client the tests control, and the account check the shell runs.
const fake = vi.hoisted(() => ({}))

vi.mock('../services/api')
vi.mock('../stage12/auth', () => ({
  API_BASE: 'http://localhost:8000',
  authFetch: (url, options) => fetch(url, options),
  accountRequest: (...args) => fake.accountRequest(...args),
  getInitialAuthLink: () => fake.link,
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: fake.session }, error: null }),
      onAuthStateChange: (listener) => {
        fake.emit = (event, session) => act(() => listener(event, session))
        return { data: { subscription: { unsubscribe() {} } } }
      },
      signInWithPassword: async () => ({ data: { session: null }, error: null }),
      signOut: async () => ({ error: null }),
    },
  },
}))

const SESSION = { user: { id: 'user-1', email: 'alice@example.com' } }

function LocationProbe() {
  const location = useLocation()
  return <output data-testid="location">{location.pathname}</output>
}

function renderShell(route = '/', children = <p>MergeMind app</p>) {
  return render(
    <MemoryRouter initialEntries={[route]} future={ROUTER_FUTURE}>
      <Stage12Shell>{children}</Stage12Shell>
      <LocationProbe />
    </MemoryRouter>,
  )
}

beforeEach(() => {
  vi.resetAllMocks()
  mockApi(api)
  fake.session = null
  fake.link = { type: null, error: null }
  fake.accountRequest = vi.fn(async () => ({ id: 1, email: 'alice@example.com' }))
  vi.spyOn(globalThis, 'fetch')
})

afterEach(() => vi.restoreAllMocks())

describe('Public landing page', () => {
  it('greets signed-out visitors at / without calling any API', async () => {
    renderShell('/')

    expect(await screen.findByRole('heading', { level: 1, name: /Code review that explains the why/ })).toBeInTheDocument()
    expect(screen.getAllByRole('button', { name: /Sign in/ }).length).toBeGreaterThan(0)
    expect(screen.getByRole('button', { name: 'Explore features' })).toBeInTheDocument()
    for (const feature of ['Manual reviews', 'GitHub pull request reviews', 'Confidence scores', 'Semgrep + Bandit', 'Explain like I\'m new', 'History and Learning']) {
      expect(screen.getByRole('heading', { level: 3, name: feature })).toBeInTheDocument()
    }
    expect(screen.queryByText('MergeMind app')).not.toBeInTheDocument()
    // Static page: no backend, account or AI requests for public visitors.
    expect(globalThis.fetch).not.toHaveBeenCalled()
    expect(fake.accountRequest).not.toHaveBeenCalled()
    expect(api.getHealth).not.toHaveBeenCalled()
  })

  it('offers no public sign-up, and says access is invite-only', async () => {
    renderShell('/')
    await screen.findByRole('heading', { level: 1 })
    expect(screen.queryByRole('button', { name: /Create an account|Sign up/i })).not.toBeInTheDocument()
    expect(screen.getByText(/invite-only/i)).toBeInTheDocument()
  })

  it('opens the existing sign-in form at /login, and can go back', async () => {
    renderShell('/')
    fireEvent.click((await screen.findAllByRole('button', { name: /Sign in/ }))[0])

    expect(screen.getByTestId('location')).toHaveTextContent('/login')
    expect(screen.getByLabelText('Email')).toBeInTheDocument()
    expect(screen.getByLabelText('Password')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Forgot password?' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Back to MergeMind home' }))
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/$/)
    expect(screen.getByRole('heading', { level: 1, name: /Code review that explains/ })).toBeInTheDocument()
  })

  it('still asks signed-out visitors to sign in on other pages', async () => {
    renderShell('/reviews/17')
    expect(await screen.findByLabelText('Email')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: /Code review that explains/ })).not.toBeInTheDocument()
  })

  it('sends email links straight to the sign-in screens, not the landing page', async () => {
    fake.link = { type: null, error: 'This email link has expired or was already used. Request a new one below.' }
    renderShell('/')
    expect(await screen.findByRole('heading', { name: 'Reset your password' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: /Code review that explains/ })).not.toBeInTheDocument()
  })

  it('shows the dashboard, not the landing page, to signed-in users at /', async () => {
    fake.session = SESSION
    renderShell('/')
    expect(await screen.findByText('MergeMind app')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: /Code review that explains/ })).not.toBeInTheDocument()
  })

  it('shows the landing page again after signing out at /', async () => {
    fake.session = SESSION
    renderShell('/')
    await screen.findByText('MergeMind app')
    fake.emit('SIGNED_OUT', null)
    expect(await screen.findByRole('heading', { level: 1, name: /Code review that explains/ })).toBeInTheDocument()
  })
})

describe('Sign-in address when already signed in', () => {
  it('sends /login to the dashboard', async () => {
    fake.session = SESSION
    renderShell('/login', <App />)
    expect(await screen.findByRole('heading', { level: 1, name: /Let's ship cleaner code/ })).toBeInTheDocument()
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/$/)
  })
})

describe('Sample review', () => {
  it('highlights the chosen finding\'s line and explains it for beginners', async () => {
    renderShell('/')
    const sample = await screen.findByRole('region', { name: 'Example code under review' })
    const flagged = () => sample.querySelector('.code-line.is-flagged .code-line-number').textContent
    expect(flagged()).toBe('6')

    fireEvent.click(screen.getByRole('button', { name: /Division by zero when the list is empty/ }))
    expect(flagged()).toBe('11')
    expect(screen.getByText('Evidence: AI')).toBeInTheDocument()

    const section = screen.getByRole('region', { name: 'See what a review looks like' })
    fireEvent.click(within(section).getByRole('button', { name: 'Explain like I\'m new' }))
    expect(within(section).getByText(/Dividing by zero is impossible/)).toBeInTheDocument()
  })
})
