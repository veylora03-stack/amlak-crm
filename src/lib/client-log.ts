// ── Client-side log helper ──
// BUG-011: many components left bare `console.error(e)` calls that fire even in
// production and leak stack traces to the browser console. This helper gates
// console output to DEVELOPMENT only (like the server-side `createLogger`), so
// real users never see debug noise while developers keep the logs they need.
//
// Usage (client components only):
//   import { clientLog } from '@/lib/client-log';
//   clientLog.error('[Customers] fetch failed', err);

const isProduction = process.env.NODE_ENV === 'production';

function enabled(): boolean {
  return !isProduction;
}

export const clientLog = {
  debug(...args: unknown[]) {
    if (enabled()) console.debug(...args);
  },
  info(...args: unknown[]) {
    if (enabled()) console.info(...args);
  },
  warn(...args: unknown[]) {
    if (enabled()) console.warn(...args);
  },
  error(...args: unknown[]) {
    if (enabled()) console.error(...args);
  },
};

export default clientLog;
