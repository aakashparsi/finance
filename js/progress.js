// Counts the requests in flight so the top progress bar can show while anything is loading or saving.
// onChange(active) fires only when the state flips; end() without a start() never goes below zero.
export function createProgress(onChange = () => {}) {
  let n = 0;
  return {
    start() { n += 1; if (n === 1) onChange(true); },
    end() { if (n === 0) return; n -= 1; if (n === 0) onChange(false); },
    pending: () => n,
    /** Wrap an async function so every call counts as one request in flight. */
    track(fn) {
      return async (...args) => {
        this.start();
        try { return await fn(...args); } finally { this.end(); }
      };
    }
  };
}
