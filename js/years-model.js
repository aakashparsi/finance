// Financial years as the screens need them (open item 7, stage S3). Pure functions over the bootstrap reply, so they are unit-tested.
// A year runs April to March and is named by the calendar years it spans: 'FY26-27'. `boot.years` comes from the server:
// [{ fy, start, end, status: 'open' | 'closed' | 'notstarted', can_reopen, can_close }], oldest first.
import { shiftMonth } from './calc.js';

const two = (n) => String(n % 100).padStart(2, '0');

/** 'FY26-27' for any budget month inside that year. */
export function fyLabelOfMonth(month) {
  const y = Number(month.slice(0, 4)), m = Number(month.slice(5, 7));
  const s = m >= 4 ? y : y - 1;
  return `FY${two(s)}-${two(s + 1)}`;
}

/** The known years. A backend that does not send them yet is treated as one open year starting at fy_start. */
export function yearsOf(boot) {
  if (boot && Array.isArray(boot.years) && boot.years.length) return boot.years;
  const start = (boot && boot.settings && boot.settings.fy_start) || '2026-04';
  return [{ fy: fyLabelOfMonth(start), start, end: shiftMonth(start, 11), status: 'open', can_reopen: false, can_close: false }];
}

export const monthsOfYear = (y) => Array.from({ length: 12 }, (_, i) => shiftMonth(y.start, i));

/**
 * [{ fy, status, months }] oldest first: what the month picker shows. `through` ('2026-12') hides the months after it, because a
 * month that has not started has nothing in it; a year with no month left to show is left out.
 */
export function monthGroups(boot, through) {
  return yearsOf(boot).map((y) => ({ fy: y.fy, status: y.status, months: monthsOfYear(y).filter((m) => !through || m <= through) }))
    .filter((g) => g.months.length);
}

export const allMonths = (boot, through) => monthGroups(boot, through).flatMap((g) => g.months);

/** Months where entries and budgets can be added or changed (open years only). */
export const openMonths = (boot, through) => monthGroups(boot, through).filter((g) => g.status === 'open').flatMap((g) => g.months);

/** 'open', 'closed', or 'notstarted' (also for a month in a year the app does not know). */
export function statusOfMonth(boot, month) {
  const g = monthGroups(boot).find((x) => x.months.includes(month));
  return g ? g.status : 'notstarted';
}

/** Why a month cannot be changed, in words for the screen; null when it can. */
export function readOnlyNote(boot, month) {
  const st = statusOfMonth(boot, month), fy = fyLabelOfMonth(month);
  if (st === 'open') return null;
  if (st === 'closed') return `${fy} is closed, so it is read-only. Reopen it in Settings if you need to change it.`;
  return `${fy} has not been started yet. Start it in Settings first.`;
}

/** What the picker calls a year: 'FY25-26 (closed)'. */
export const groupLabel = (g) => (g.status === 'open' ? g.fy : `${g.fy} (${g.status === 'closed' ? 'closed' : 'not started'})`);

/** The month to show when the remembered one is not in the picker: the current month if listed, else the newest month shown. */
export function defaultMonth(boot, current) {
  const months = allMonths(boot, current);
  return months.includes(current) ? current : months[months.length - 1];
}
