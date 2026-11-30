import { useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import Icon from '../components/layout/Icon'
import LandingPage from '../landing/LandingPage'
import { accountRequest, getInitialAuthLink, supabase } from './auth'
import { AccountContext } from './AccountContext'
import './stage12.css'

// New passwords. Supabase may require more (Authentication > Providers > Email).
export const MIN_PASSWORD_LENGTH = 8

const EXPIRED_LINK = 'This email link has expired or was already used. Request a new one below.'

export default function Stage12Shell({ children }) {
  // An invitation or password reset link this page was opened from.
  const [initialLink] = useState(getInitialAuthLink)
  const [ready, setReady] = useState(false)
  const [session, setSession] = useState(null)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [mode, setMode] = useState(initialLink.error ? 'forgot' : 'sign-in') // or 'sign-up', 'forgot'
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(initialLink.error || '')
  const [notice, setNotice] = useState('')
  // 'invite' or 'recovery' while the signed-in user must choose a password.
  const [passwordLink, setPasswordLink] = useState(initialLink.type)
  // After sign-in, check once that the server can open this account.
  const [account, setAccount] = useState({ status: 'idle' })
  const userId = session?.user?.id
  const userEmail = session?.user?.email || ''
  const { pathname } = useLocation()
  const navigate = useNavigate()
  // Signed-out visitors at "/" see the public landing page; "/login" and every
  // other path show the sign-in form. An email link (invitation, reset or its
  // error) always goes straight to the sign-in and password screens.
  const showLanding = pathname === '/' && !initialLink.type && !initialLink.error

  useEffect(() => {
    if (!supabase) { setReady(true); return }
    let live = true
    supabase.auth.getSession().then(({ data, error }) => {
      if (!live) return
      const current = data?.session || null
      if (error) setError(error.message)
      if (!current && initialLink.type) {
        // The link carried no usable session.
        setPasswordLink(null)
        setMode('forgot')
        if (!error) setError(EXPIRED_LINK)
      }
      setSession(current)
      setReady(true)
    })
    const { data } = supabase.auth.onAuthStateChange((event, updated) => {
      if (!live) return
      if (event === 'PASSWORD_RECOVERY') setPasswordLink('recovery')
      if (event === 'SIGNED_OUT') setPasswordLink(null)
      setSession(updated)
      setReady(true)
    })
    return () => { live = false; data.subscription.unsubscribe() }
  }, [initialLink])

  useEffect(() => {
    if (!userId) { setAccount({ status: 'idle' }); return undefined }
    let live = true
    setAccount({ status: 'checking' })
    accountRequest('/me')
      .then(() => { if (live) setAccount({ status: 'ready' }) })
      .catch((err) => {
        if (!live) return
        // 409: saved data under this email must be linked by an administrator.
        // 403: the sign-in has no verified email. Other failures (server down)
        // are reported by each page, as before.
        if (err.status === 409 || err.status === 403) setAccount({ status: 'blocked', code: err.status, message: err.message })
        else setAccount({ status: 'ready' })
      })
    return () => { live = false }
  }, [userId])

  function switchMode(next) {
    setMode(next); setError(''); setNotice(''); setPassword('')
  }

  async function submit(event) {
    event.preventDefault()
    setBusy(true); setError(''); setNotice('')
    try {
      if (mode === 'forgot') {
        const address = email.trim()
        const { error: resetError } = await supabase.auth.resetPasswordForEmail(address, {
          redirectTo: `${window.location.origin}/`,
        })
        if (resetError) throw resetError
        // The same message whether or not the account exists.
        setNotice(`If ${address} has a MergeMind account, we've sent it a link to choose a new password. The link works once.`)
        return
      }
      const credentials = { email: email.trim(), password }
      const { data, error: authError } = mode === 'sign-in'
        ? await supabase.auth.signInWithPassword(credentials)
        : await supabase.auth.signUp(credentials)
      if (authError) throw authError
      setPassword('')
      if (mode === 'sign-up' && !data.session) setError('Check your email to confirm your account before signing in.')
    } catch (err) { setError(err.message) }
    finally { setBusy(false) }
  }

  async function logout() {
    setError('')
    const { error: logoutError } = await supabase.auth.signOut()
    if (logoutError) setError(logoutError.message)
    else setPasswordLink(null)
  }

  function passwordSaved() {
    setPasswordLink(null)
    setNotice('Your password is saved. Sign in with your email and this password from now on.')
  }

  const accountValue = useMemo(() => ({ email: userEmail, logout }), [userEmail])

  if (!ready) return <div className="s12-center">Checking your session…</div>
  if (!supabase) return <div className="s12-center s12-error">Stage 12 needs VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY.</div>
  if (!session && showLanding) return <LandingPage onSignIn={() => navigate('/login')} />
  if (!session) return (
    <main className="s12-center">
      <div className="s12-auth-layout">
        <section className="s12-auth-intro" aria-label="About MergeMind">
          <span className="s12-auth-brand">
            <span className="s12-symbol s12-symbol-sm" aria-hidden="true"><Icon name="logo" size={18} strokeWidth={2} /></span>
            MergeMind
          </span>
          <p className="s12-auth-title">Code review that explains <span>the why</span>.</p>
          <ul className="s12-auth-points">
            <li><Icon name="check" size={16} />Reviews of your code and public GitHub pull requests</li>
            <li><Icon name="check" size={16} />AI findings checked against Semgrep and Bandit</li>
            <li><Icon name="check" size={16} />Plain-language explanations, saved with each review</li>
          </ul>
          <p className="s12-muted">Access is invite-only. Ask your instructor or team administrator for an invite.</p>
        </section>
      <form className="s12-login" onSubmit={submit}>
        <div className="s12-symbol" aria-hidden="true"><Icon name="logo" size={22} strokeWidth={2} /></div>
        <h1>{mode === 'forgot' ? 'Reset your password' : 'MergeMind'}</h1>
        <p>
          {mode === 'sign-in' && 'Sign in to your private projects and reviews'}
          {mode === 'sign-up' && 'Create your developer account'}
          {mode === 'forgot' && "Enter your account's email and we'll send a link to choose a new password. Invited but never chose a password? Use this too."}
        </p>
        <label>Email<input type="email" required autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} /></label>
        {mode !== 'forgot' && (
          <label>Password<input type="password" required minLength={mode === 'sign-in' ? 6 : MIN_PASSWORD_LENGTH} autoComplete={mode === 'sign-in' ? 'current-password' : 'new-password'} value={password} onChange={e => setPassword(e.target.value)} /></label>
        )}
        {error && <p className="s12-error" role="alert">{error}</p>}
        {notice && <p className="s12-notice" role="status">{notice}</p>}
        <button type="submit" disabled={busy}>
          {busy ? 'Please wait…' : { 'sign-in': 'Sign in', 'sign-up': 'Sign up', forgot: 'Send reset link' }[mode]}
        </button>
        {mode === 'sign-in' && <button className="s12-link" type="button" onClick={() => switchMode('forgot')}>Forgot password?</button>}
        {mode === 'forgot'
          ? <button className="s12-link" type="button" onClick={() => switchMode('sign-in')}>Back to sign in</button>
          : <button className="s12-link" type="button" onClick={() => switchMode(mode === 'sign-in' ? 'sign-up' : 'sign-in')}>{mode === 'sign-in' ? 'Create an account' : 'Already have an account? Sign in'}</button>}
        {pathname !== '/' && <button className="s12-link" type="button" onClick={() => navigate('/')}>Back to MergeMind home</button>}
      </form>
      </div>
    </main>
  )
  if (passwordLink) return <SetPassword kind={passwordLink} email={userEmail} onSaved={passwordSaved} onLogout={logout} logoutError={error} />
  if (account.status === 'idle' || account.status === 'checking') return <div className="s12-center" role="status">Opening your account…</div>
  if (account.status === 'blocked') return (
    <main className="s12-center">
      <section className="s12-login" aria-labelledby="account-blocked-title">
        <div className="s12-symbol" aria-hidden="true"><Icon name="logo" size={22} strokeWidth={2} /></div>
        <h1 id="account-blocked-title">
          {account.code === 409 ? 'This account needs to be linked' : 'This account can’t be opened'}
        </h1>
        <p role="alert">
          {account.code === 409
            ? 'MergeMind already has saved reviews under this email. An administrator must link them to your sign-in before you can continue. Your saved data has not been changed.'
            : account.message}
        </p>
        <p>Signed in as <strong>{userEmail}</strong></p>
        {notice && <p className="s12-notice" role="status">{notice}</p>}
        {error && <p className="s12-error" role="alert">{error}</p>}
        <button type="button" onClick={logout}>Log out</button>
      </section>
    </main>
  )
  return <AccountContext.Provider value={accountValue}>{children}</AccountContext.Provider>
}

// Shown after an invitation or password reset link signs the user in. The
// password goes only to Supabase (updateUser over HTTPS); it is kept in this
// form's state until saved, never stored or logged.
function SetPassword({ kind, email, onSaved, onLogout, logoutError }) {
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(event) {
    event.preventDefault()
    setError('')
    if (password.length < MIN_PASSWORD_LENGTH) { setError(`Use at least ${MIN_PASSWORD_LENGTH} characters.`); return }
    if (password !== confirm) { setError('The two passwords don’t match.'); return }
    setBusy(true)
    try {
      const { error: updateError } = await supabase.auth.updateUser({ password })
      if (updateError) throw updateError
      setPassword(''); setConfirm('')
      onSaved()
    } catch (err) {
      setError(err.message || 'Your password couldn’t be saved. Try again.')
      setBusy(false)
    }
  }

  return (
    <main className="s12-center">
      <form className="s12-login" onSubmit={submit} aria-labelledby="set-password-title">
        <div className="s12-symbol" aria-hidden="true"><Icon name="logo" size={22} strokeWidth={2} /></div>
        <h1 id="set-password-title">{kind === 'invite' ? 'Choose your password' : 'Set a new password'}</h1>
        <p>
          {kind === 'invite' ? 'Welcome to MergeMind! Choose a password ' : 'Choose a new password '}
          for <strong>{email}</strong>. You’ll use it to sign in.
        </p>
        {/* Lets password managers save the new password under this email. */}
        <input type="email" name="username" autoComplete="username" value={email} readOnly hidden />
        <label>New password<input type="password" required minLength={MIN_PASSWORD_LENGTH} autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)} /></label>
        <label>Confirm new password<input type="password" required minLength={MIN_PASSWORD_LENGTH} autoComplete="new-password" value={confirm} onChange={e => setConfirm(e.target.value)} /></label>
        <p className="s12-muted">At least {MIN_PASSWORD_LENGTH} characters.</p>
        {(error || logoutError) && <p className="s12-error" role="alert">{error || logoutError}</p>}
        <button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save password'}</button>
        <button className="s12-link" type="button" onClick={onLogout}>Cancel and log out</button>
      </form>
    </main>
  )
}
