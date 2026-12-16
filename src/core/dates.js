// Calendar-date helpers. Dates are plain "YYYY-MM-DD" strings; timestamp
// bucketing uses the built-in Intl time zone database (no dependencies).

const DAY_MS = 86400000;
const formatters = new Map();

function formatter(timeZone) {
  let f = formatters.get(timeZone);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
    formatters.set(timeZone, f);
  }
  return f;
}

/** Throws a helpful error unless `timeZone` is a valid IANA name. */
export function assertTimeZone(timeZone) {
  try {
    formatter(timeZone);
  } catch {
    throw new Error(`Invalid time zone "${timeZone}". Use an IANA name like "UTC" or "Europe/Istanbul".`);
  }
  return timeZone;
}

/** "YYYY-MM-DD" of a timestamp (milliseconds) in the given time zone. */
export function dateInTimeZone(ms, timeZone = 'UTC') {
  const parts = formatter(timeZone).formatToParts(new Date(ms));
  const p = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${p.year}-${p.month}-${p.day}`;
}

export function formatDate(date) {
  return date.toISOString().slice(0, 10);
}

export function parseDate(date) {
  return new Date(`${date}T00:00:00Z`);
}

/** Add (or subtract) whole days to a "YYYY-MM-DD" date. */
export function addDays(date, days) {
  return formatDate(new Date(parseDate(date).getTime() + days * DAY_MS));
}

/** 0 = Sunday … 6 = Saturday. */
export function weekdayOf(date) {
  return parseDate(date).getUTCDay();
}

/** The Saturday that ends the Sunday–Saturday week containing `date`. */
export function weekEnd(date) {
  return addDays(date, 6 - weekdayOf(date));
}
