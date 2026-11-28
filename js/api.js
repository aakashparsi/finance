// Talks to the Apps Script web app. Requests are sent as text/plain so the browser does not need a CORS preflight.
export class ApiError extends Error {
  constructor(code, message, details) {
    super(message);
    this.code = code;
    this.details = details || null;
  }
}

export function createApi({ url, getToken, onUnauthorized, fetchImpl, timeoutMs = 30000 }) {
  const doFetch = fetchImpl || ((...a) => fetch(...a));
  async function call(action, params = {}, retried = false) {
    const token = await getToken();
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
    let res;
    try {
      res = await doFetch(url, {
        method: 'POST', redirect: 'follow', signal: ctrl ? ctrl.signal : undefined,
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ token, action, params })
      });
    } catch (e) {
      throw new ApiError('NETWORK', 'Cannot reach the server. Check your connection and try again.');
    } finally {
      if (timer) clearTimeout(timer);
    }
    let body;
    try {
      body = await res.json();
    } catch (e) {
      throw new ApiError('BAD_RESPONSE', 'The server sent an unexpected reply.');
    }
    if (body && body.ok) return body.data;
    const err = (body && body.error) || { code: 'BAD_RESPONSE', message: 'The server sent an unexpected reply.' };
    if (err.code === 'UNAUTHORIZED' && !retried && onUnauthorized) {
      await onUnauthorized();
      return call(action, params, true);
    }
    throw new ApiError(err.code, err.message, err.details);
  }
  return { call };
}

export function friendlyError(e) {
  if (!(e instanceof ApiError)) return 'Something went wrong. Please try again.';
  switch (e.code) {
    case 'CONFLICT': return 'This entry was changed somewhere else. It has been reloaded; please try again.';
    case 'BUSY': return 'The database is busy. Try again in a moment.';
    case 'RATE_LIMITED': return 'Too many failed sign-ins. Wait a few minutes.';
    case 'UNAUTHORIZED': return 'Please sign in again.';
    case 'NOT_SETUP': case 'SCHEMA_MISMATCH': case 'DATA_CORRUPT': return e.message;
    default: return e.message || 'Something went wrong. Please try again.';
  }
}
