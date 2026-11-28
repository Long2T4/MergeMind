// What a Supabase email link brought the user here to do.
//
// Supabase invitation and password reset emails send the browser back with the
// result in the URL fragment: "#access_token=…&type=invite" or "type=recovery"
// on success, "#error=…&error_code=otp_expired&error_description=…" on failure
// (some errors arrive in the query string instead). supabase-js reads and
// clears the fragment when the client starts, so read it before that.
//
// Only the link type and error are kept, never the tokens.

const PASSWORD_LINKS = new Set(['invite', 'recovery'])

const EXPIRED = 'This email link has expired or was already used. Request a new one below.'

function params(text) {
  return new URLSearchParams((text || '').replace(/^[#?]/, ''))
}

function linkError(values) {
  const code = values.get('error_code')
  const description = values.get('error_description')
  if (!code && !description && !values.get('error')) return null
  if (code === 'otp_expired') return EXPIRED
  return description ? `This email link didn't work: ${description}` : EXPIRED
}

export function readAuthLink(hash = '', search = '') {
  const fragment = params(hash)
  const query = params(search)
  const type = fragment.get('access_token') ? fragment.get('type') : null
  return {
    // "invite" or "recovery": the user must choose a password next.
    type: PASSWORD_LINKS.has(type) ? type : null,
    error: linkError(fragment) || linkError(query),
  }
}

// Removes a failed link's error from the address bar, keeping the page.
export function clearLinkError(location = window.location, history = window.history) {
  const url = new URL(location.href)
  for (const key of ['error', 'error_code', 'error_description']) url.searchParams.delete(key)
  url.hash = ''
  history.replaceState(history.state, '', url.toString())
}
