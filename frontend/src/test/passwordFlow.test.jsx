import { act, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ROUTER_FUTURE } from '../routerFuture'
import Stage12Shell from '../stage12/Stage12Shell'
import { clearLinkError, readAuthLink } from '../stage12/authLink'

// A Supabase client the tests control: the session, the link the page was
// opened from, auth events, and each auth call's result.
const fake = vi.hoisted(() => ({}))

vi.mock('../stage12/auth', () => ({
  API_BASE: 'http://localhost:8000',
  authFetch: (url, options) => fetch(url, options),
  accountRequest: (path) => fake.me(path),
  getInitialAuthLink: () => fake.link,
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: fake.session }, error: null }),
      onAuthStateChange: (listener) => {
        fake.emit = (event, session) => act(() => listener(event, session))
        return { data: { subscription: { unsubscribe() {} } } }
      },
      signInWithPassword: (...args) => fake.signInWithPassword(...args),
      signUp: (...args) => fake.signUp(...args),
      resetPasswordForEmail: (...args) => fake.resetPasswordForEmail(...args),
      updateUser: (...args) => fake.updateUser(...args),
      signOut: (...args) => fake.signOut(...args),
    },
  },
}))

const SESSION = { user: { id: 'user-1', email: 'alice@example.com' } }
const NEW_PASSWORD = 'correct-horse-battery'
const CONSOLE = ['log', 'info', 'warn', 'error', 'debug']

// The sign-in form lives at /login; "/" shows the public landing page when signed out.
function renderShell(route = '/login') {
  return render(
    <MemoryRouter initialEntries={[route]} future={ROUTER_FUTURE}>
      <Stage12Shell><p>MergeMind app</p></Stage12Shell>
    </MemoryRouter>,
  )
}

function type(label, value) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } })
}

function choosePassword(password, confirm = password) {
  type('New password', password)
  type('Confirm new password', confirm)
  fireEvent.click(screen.getByRole('button', { name: 'Save password' }))
}

beforeEach(() => {
  fake.session = null
  fake.link = { type: null, error: null }
  fake.me = vi.fn(async () => ({ id: 1, email: 'alice@example.com' }))
  fake.signInWithPassword = vi.fn(async () => ({ data: { session: SESSION }, error: null }))
  fake.signUp = vi.fn(async () => ({ data: { session: null }, error: null }))
  fake.resetPasswordForEmail = vi.fn(async () => ({ data: {}, error: null }))
  fake.updateUser = vi.fn(async () => ({ data: { user: SESSION.user }, error: null }))
  fake.signOut = vi.fn(async () => ({ error: null }))
  for (const method of CONSOLE) vi.spyOn(console, method)
})

afterEach(() => {
  // Never logs or stores a password.
  for (const method of CONSOLE) {
    expect(JSON.stringify(console[method].mock.calls)).not.toContain(NEW_PASSWORD)
  }
  expect(JSON.stringify({ ...localStorage })).not.toContain(NEW_PASSWORD)
  expect(JSON.stringify({ ...sessionStorage })).not.toContain(NEW_PASSWORD)
  vi.restoreAllMocks()
})

describe('Signing in', () => {
  it('still signs in with email and password', async () => {
    renderShell()
    await screen.findByRole('button', { name: 'Sign in' })
    type('Email', ' alice@example.com ')
    type('Password', NEW_PASSWORD)
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))

    await waitFor(() => expect(fake.signInWithPassword).toHaveBeenCalledWith({ email: 'alice@example.com', password: NEW_PASSWORD }))
    fake.emit('SIGNED_IN', SESSION)
    expect(await screen.findByText('MergeMind app')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: /password/i })).not.toBeInTheDocument()
  })

  it('shows a failed sign-in without clearing the form', async () => {
    fake.signInWithPassword = vi.fn(async () => ({ data: {}, error: new Error('Invalid login credentials') }))
    renderShell()
    await screen.findByRole('button', { name: 'Sign in' })
    type('Email', 'alice@example.com')
    type('Password', 'wrong-password')
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Invalid login credentials')
    expect(screen.getByLabelText('Email')).toHaveValue('alice@example.com')
  })
})

describe('Forgot password', () => {
  it('sends a reset link back to this app and answers the same whether or not the account exists', async () => {
    renderShell()
    fireEvent.click(await screen.findByRole('button', { name: 'Forgot password?' }))

    expect(screen.getByRole('heading', { name: 'Reset your password' })).toBeInTheDocument()
    expect(screen.queryByLabelText('Password')).not.toBeInTheDocument()
    type('Email', ' alice@example.com ')
    fireEvent.click(screen.getByRole('button', { name: 'Send reset link' }))

    expect(await screen.findByRole('status')).toHaveTextContent(/If alice@example.com has a MergeMind account, we've sent it a link/)
    expect(fake.resetPasswordForEmail).toHaveBeenCalledWith('alice@example.com', { redirectTo: `${window.location.origin}/` })
    expect(fake.signInWithPassword).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'Back to sign in' }))
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it("explains when Supabase can't send the email, for example its email rate limit", async () => {
    fake.resetPasswordForEmail = vi.fn(async () => ({ data: null, error: new Error('Email rate limit exceeded') }))
    renderShell()
    fireEvent.click(await screen.findByRole('button', { name: 'Forgot password?' }))
    type('Email', 'alice@example.com')
    fireEvent.click(screen.getByRole('button', { name: 'Send reset link' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Email rate limit exceeded')
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })
})

describe('Invitation links', () => {
  beforeEach(() => {
    fake.link = { type: 'invite', error: null }
    fake.session = SESSION
  })

  it('asks the invited user to choose a password before opening the app', async () => {
    renderShell()
    expect(await screen.findByRole('heading', { name: 'Choose your password' })).toBeInTheDocument()
    expect(screen.getByText('alice@example.com')).toBeInTheDocument()
    expect(screen.queryByText('MergeMind app')).not.toBeInTheDocument()
    expect(screen.getByLabelText('New password')).toHaveAttribute('autocomplete', 'new-password')
    expect(screen.getByLabelText('New password')).toHaveAttribute('type', 'password')

    choosePassword(NEW_PASSWORD)
    await waitFor(() => expect(fake.updateUser).toHaveBeenCalledWith({ password: NEW_PASSWORD }))
    expect(await screen.findByText('MergeMind app')).toBeInTheDocument()
  })

  it('refuses a short password or two different passwords without calling Supabase', async () => {
    renderShell()
    await screen.findByRole('heading', { name: 'Choose your password' })

    choosePassword('short')
    expect(await screen.findByRole('alert')).toHaveTextContent('Use at least 8 characters.')
    choosePassword(NEW_PASSWORD, `${NEW_PASSWORD}!`)
    expect(await screen.findByRole('alert')).toHaveTextContent('The two passwords don’t match.')
    expect(fake.updateUser).not.toHaveBeenCalled()
  })

  it("keeps the form and shows Supabase's reason when the password isn't accepted", async () => {
    fake.updateUser = vi.fn(async () => ({ data: null, error: new Error('Password is known to be weak and easy to guess') }))
    renderShell()
    await screen.findByRole('heading', { name: 'Choose your password' })
    choosePassword(NEW_PASSWORD)

    expect(await screen.findByRole('alert')).toHaveTextContent('Password is known to be weak')
    expect(screen.getByRole('button', { name: 'Save password' })).toBeEnabled()
    expect(screen.queryByText('MergeMind app')).not.toBeInTheDocument()
  })

  it('comes before the account linking screen, which then confirms the password was saved', async () => {
    fake.me = vi.fn(async () => { throw Object.assign(new Error('Existing account requires administrator linking'), { status: 409 }) })
    renderShell()
    await screen.findByRole('heading', { name: 'Choose your password' })
    choosePassword(NEW_PASSWORD)

    expect(await screen.findByRole('heading', { name: 'This account needs to be linked' })).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Your password is saved.')
  })

  it('can be cancelled by logging out', async () => {
    renderShell()
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel and log out' }))
    await waitFor(() => expect(fake.signOut).toHaveBeenCalledTimes(1))
    fake.emit('SIGNED_OUT', null)
    expect(await screen.findByRole('button', { name: 'Sign in' })).toBeInTheDocument()
  })

  it('asks for a new link when the invitation gave no session', async () => {
    fake.session = null
    renderShell()
    expect(await screen.findByRole('alert')).toHaveTextContent('This email link has expired or was already used.')
    expect(screen.getByRole('button', { name: 'Send reset link' })).toBeInTheDocument()

    // Signing in normally later doesn't reopen the password screen.
    fireEvent.click(screen.getByRole('button', { name: 'Back to sign in' }))
    fake.emit('SIGNED_IN', SESSION)
    expect(await screen.findByText('MergeMind app')).toBeInTheDocument()
  })
})

describe('Password reset links', () => {
  it('opens Set a new password on the PASSWORD_RECOVERY event', async () => {
    fake.session = SESSION
    renderShell()
    expect(await screen.findByText('MergeMind app')).toBeInTheDocument()

    fake.emit('PASSWORD_RECOVERY', SESSION)
    expect(await screen.findByRole('heading', { name: 'Set a new password' })).toBeInTheDocument()
    choosePassword(NEW_PASSWORD)
    await waitFor(() => expect(fake.updateUser).toHaveBeenCalledWith({ password: NEW_PASSWORD }))
    expect(await screen.findByText('MergeMind app')).toBeInTheDocument()
  })

  it('opens Set a new password from a recovery link read when the page loaded', async () => {
    fake.link = { type: 'recovery', error: null }
    fake.session = SESSION
    renderShell()
    expect(await screen.findByRole('heading', { name: 'Set a new password' })).toBeInTheDocument()
  })

  it('shows an expired or used link on the reset form', async () => {
    fake.link = { type: null, error: 'This email link has expired or was already used. Request a new one below.' }
    renderShell()
    expect(await screen.findByRole('heading', { name: 'Reset your password' })).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('expired or was already used')
  })
})

describe('Reading Supabase email links', () => {
  it('recognizes invitation and recovery links without keeping their tokens', () => {
    expect(readAuthLink('#access_token=secret-token&refresh_token=r&type=invite')).toEqual({ type: 'invite', error: null })
    expect(readAuthLink('#access_token=secret-token&type=recovery')).toEqual({ type: 'recovery', error: null })
    expect(JSON.stringify(readAuthLink('#access_token=secret-token&type=invite'))).not.toContain('secret-token')
  })

  it('ignores other links and fragments', () => {
    expect(readAuthLink('#access_token=t&type=signup')).toEqual({ type: null, error: null })
    expect(readAuthLink('#access_token=t&type=magiclink')).toEqual({ type: null, error: null })
    expect(readAuthLink('#type=recovery')).toEqual({ type: null, error: null }) // no session in it
    expect(readAuthLink('#/history')).toEqual({ type: null, error: null })
    expect(readAuthLink('', '')).toEqual({ type: null, error: null })
  })

  it('explains expired links and other link errors, in the fragment or the query string', () => {
    const expired = '#error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired'
    expect(readAuthLink(expired).error).toMatch(/expired or was already used/)
    expect(readAuthLink('', '?error=server_error&error_description=Unable+to+exchange').error)
      .toBe("This email link didn't work: Unable to exchange")
    expect(readAuthLink('#error=access_denied').error).toMatch(/expired or was already used/)
  })

  it('removes only the error from the address bar', () => {
    const history = { state: { key: 1 }, replaceState: vi.fn() }
    clearLinkError({ href: 'http://localhost:5173/reviews?tab=1&error=x&error_code=otp_expired#error=x' }, history)
    expect(history.replaceState).toHaveBeenCalledWith({ key: 1 }, '', 'http://localhost:5173/reviews?tab=1')
  })
})
