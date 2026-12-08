// Talks to the Apps Script web app. Requests are sent as text/plain so the browser does not need a CORS preflight.
export class ApiError extends Error {
  constructor(code, message, details) {
    super(message);
    this.code = code;
    this.details = details || null;
  }
}

const NETWORK_MESSAGE = 'Cannot reach the server. Check your connection and try again.';
// After the phone has been in another app, its first request often fails although the internet is fine (iOS drops the
// idle connection). A short wait and a second try opens a fresh connection. Two retries, then the error is shown.
const DEFAULT_RETRY_DELAYS_MS = [500, 1500];

const KEEP_RECENT = 40;

export function createApi({ url, getToken, onUnauthorized, fetchImpl, timeoutMs = 30000, retryDelaysMs = DEFAULT_RETRY_DELAYS_MS, sleep, clock }) {
  const doFetch = fetchImpl || ((...a) => fetch(...a));
  const wait = sleep || ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  const now = clock || (() => (typeof performance !== 'undefined' ? performance.now() : Date.now()));
  // The last few replies' round-trip times with the server's own timing, for the Settings speed check (open item 11).
  const recent = [];

  /** One round trip. Throws ApiError('NETWORK') when the request or the reply did not arrive. */
  async function roundTrip(token, action, params) {
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    let timedOut = false;
    const timer = ctrl ? setTimeout(() => { timedOut = true; ctrl.abort(); }, timeoutMs) : null;
    try {
      let res;
      try {
        res = await doFetch(url, {
          method: 'POST', redirect: 'follow', signal: ctrl ? ctrl.signal : undefined,
          headers: { 'Content-Type': 'text/plain;charset=utf-8' },
          body: JSON.stringify({ token, action, params })
        });
      } catch (e) {
        const err = new ApiError('NETWORK', NETWORK_MESSAGE);
        err.timedOut = timedOut;
        throw err;
      }
      try {
        return await res.json();
      } catch (e) {
        // A TypeError means the connection broke while the reply was arriving; a SyntaxError means the reply was not JSON.
        if (e instanceof TypeError) { const err = new ApiError('NETWORK', NETWORK_MESSAGE); err.timedOut = timedOut; throw err; }
        throw new ApiError('BAD_RESPONSE', 'The server sent an unexpected reply.');
      }
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async function call(action, params = {}, retried = false) {
    const token = await getToken();
    let body, started = now(), attempts = 1;
    for (let attempt = 0; ; attempt++) {
      try {
        started = now();
        attempts = attempt + 1;
        body = await roundTrip(token, action, params);
        break;
      } catch (e) {
        // A timeout is not retried: it already cost 30 seconds, and the request may have reached the server.
        const retryable = e.code === 'NETWORK' && !e.timedOut && attempt < retryDelaysMs.length;
        if (!retryable) throw e;
        await wait(retryDelaysMs[attempt]);
      }
    }
    recent.push({ action, at: Date.now(), ms: now() - started, attempts, ok: !!(body && body.ok), timing: (body && body.timing) || null });
    if (recent.length > KEEP_RECENT) recent.shift();
    if (body && body.ok) return body.data;
    const err = (body && body.error) || { code: 'BAD_RESPONSE', message: 'The server sent an unexpected reply.' };
    if (err.code === 'UNAUTHORIZED' && !retried && onUnauthorized) {
      await onUnauthorized();
      return call(action, params, true);
    }
    throw new ApiError(err.code, err.message, err.details);
  }

  /**
   * Quiet wake-up: a plain GET of the health address (no data, no sign-in). It makes the phone open a fresh connection and
   * wakes the Apps Script instance, so the next real request is quick. Never throws, never shows anything.
   */
  async function warm() {
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctrl ? setTimeout(() => ctrl.abort(), 10000) : null;
    try {
      const res = await doFetch(url, { method: 'GET', redirect: 'follow', cache: 'no-store', signal: ctrl ? ctrl.signal : undefined });
      return !!res && res.ok !== false;
    } catch (e) {
      return false;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  return { call, warm, recent: () => recent.slice() };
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
