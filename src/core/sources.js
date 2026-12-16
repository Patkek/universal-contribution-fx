// Multi-source contribution calendars: configuration, per-platform fetching,
// merging counts per day and placing the result on a full 53 × 7 grid.

import { demoCalendar, fromDailyList } from './calendar.js';
import { addDays, assertTimeZone, dateInTimeZone, weekEnd } from './dates.js';
import { fetchCalendar, fetchGitea, fetchGitlab } from './fetch.js';

export const WEEKS = 53;

// type → default base URL (null = required) and default token environment variable.
const PLATFORMS = {
  github: { baseUrl: null, tokenEnv: 'GITHUB_TOKEN' },
  gitea: { baseUrl: null, tokenEnv: 'GITEA_TOKEN' },
  forgejo: { baseUrl: null, tokenEnv: 'FORGEJO_TOKEN' },
  codeberg: { baseUrl: 'https://codeberg.org', tokenEnv: 'CODEBERG_TOKEN' },
  gitlab: { baseUrl: 'https://gitlab.com', tokenEnv: 'GITLAB_TOKEN' },
};

const SOURCE_KEYS = new Set(['type', 'user', 'baseUrl', 'tokenEnv']);

function normalizeBaseUrl(value, where) {
  if (typeof value !== 'string' || !value.trim()) throw new Error(`${where}: "baseUrl" must be a URL`);
  const url = value.trim().replace(/\/+$/, '');
  if (!/^https?:\/\/[^/]+/i.test(url)) throw new Error(`${where}: "baseUrl" must start with http:// or https://`);
  try {
    new URL(url);
  } catch {
    throw new Error(`${where}: invalid "baseUrl" "${value}"`);
  }
  return url;
}

function normalizeSource(raw, index) {
  const where = `Source ${index + 1}`;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error(`${where} must be an object`);
  if ('token' in raw) throw new Error(`${where}: use "tokenEnv" (an environment variable name) instead of a literal token`);
  for (const key of Object.keys(raw)) {
    if (!SOURCE_KEYS.has(key)) throw new Error(`${where}: unknown option "${key}"`);
  }
  const rawType = typeof raw.type === 'string' ? raw.type.trim().toLowerCase() : '';
  const platform = PLATFORMS[rawType];
  if (!platform) {
    throw new Error(`${where}: unknown type "${raw.type ?? ''}". Available: ${Object.keys(PLATFORMS).join(', ')}`);
  }
  const user = typeof raw.user === 'string' ? raw.user.trim() : '';
  if (!user) throw new Error(`${where}: "user" is required`);
  let baseUrl = platform.baseUrl;
  if (raw.baseUrl !== undefined && raw.baseUrl !== null) {
    if (rawType === 'github') throw new Error(`${where}: "baseUrl" is not supported for GitHub sources`);
    baseUrl = normalizeBaseUrl(raw.baseUrl, where);
  }
  if (!baseUrl && rawType !== 'github') throw new Error(`${where}: "${rawType}" requires "baseUrl" (your instance URL)`);
  let tokenEnv = platform.tokenEnv;
  if (raw.tokenEnv !== undefined) {
    if (typeof raw.tokenEnv !== 'string' || !raw.tokenEnv.trim()) {
      throw new Error(`${where}: "tokenEnv" must be a non-empty environment variable name`);
    }
    tokenEnv = raw.tokenEnv.trim();
  }
  return { type: rawType, user, baseUrl, tokenEnv };
}

/** Validate a list of source objects; returns normalized copies. */
export function normalizeSources(list) {
  if (!Array.isArray(list) || !list.length) throw new Error('At least one source is required');
  return list.map((raw, i) => normalizeSource(raw, i));
}

/** Parse the Action's `sources` input: a JSON array of source objects (or an array). */
export function parseSources(value) {
  let list = value;
  if (typeof value === 'string') {
    const text = value.trim();
    if (!text) throw new Error('No sources configured');
    try {
      list = JSON.parse(text);
    } catch (err) {
      throw new Error(`Invalid sources JSON: ${err.message}`);
    }
  }
  return normalizeSources(list);
}

async function fetchSource(source, { env, timezone, now }) {
  const token = env[source.tokenEnv] ?? '';
  switch (source.type) {
    case 'github': {
      const cal = await fetchCalendar(source.user, token);
      const days = {};
      for (const d of cal.days) {
        if (d.count > 0) days[d.date] = (days[d.date] ?? 0) + d.count;
      }
      return days;
    }
    case 'gitea':
    case 'forgejo':
    case 'codeberg':
      return fetchGitea(source.user, { baseUrl: source.baseUrl, token, timezone });
    case 'gitlab':
      return fetchGitlab(source.user, { baseUrl: source.baseUrl, token, timezone, now });
    default:
      throw new Error(`Unsupported source type "${source.type}"`);
  }
}

/** Sum day maps: `{ [YYYY-MM-DD]: count }` across all maps. */
export function mergeDayMaps(maps) {
  const merged = {};
  for (const days of maps) {
    for (const [date, count] of Object.entries(days)) {
      merged[date] = (merged[date] ?? 0) + count;
    }
  }
  return merged;
}

/**
 * Place a day map on a full 53 × 7 grid: 53 Sunday–Saturday weeks whose last
 * week is the week containing `now` (in `timezone`). Days outside the window
 * are dropped and missing days are zero; levels use the usual quartiles.
 */
export function fromDayMap(user, dayMap, { timezone = 'UTC', now = new Date(), endDate } = {}) {
  assertTimeZone(timezone);
  const end = endDate ?? weekEnd(dateInTimeZone(now.getTime(), timezone));
  const total = WEEKS * 7;
  const start = addDays(end, -(total - 1));
  const list = [];
  for (let i = 0; i < total; i++) {
    const date = addDays(start, i);
    list.push({ date, count: dayMap[date] ?? 0 });
  }
  return fromDailyList(user, list);
}

/**
 * Fetch every source, merge counts per day and build one calendar.
 * options: { timezone = 'UTC', onSourceError = 'fail'|'warn', env, now, warn }
 */
export async function fetchMergedCalendar(sources, options = {}) {
  const {
    timezone = 'UTC',
    onSourceError = 'fail',
    env = typeof process !== 'undefined' ? process.env : {},
    now = new Date(),
    warn = (message) => console.warn(message),
  } = options;
  assertTimeZone(timezone);
  if (onSourceError !== 'fail' && onSourceError !== 'warn') {
    throw new Error(`Invalid onSourceError "${onSourceError}". Use "fail" or "warn".`);
  }
  const normalized = normalizeSources(sources);
  const dayMaps = [];
  const failures = [];
  for (const source of normalized) {
    try {
      dayMaps.push(await fetchSource(source, { env, timezone, now }));
    } catch (err) {
      const message = `Source "${source.type}:${source.user}" failed: ${err.message}`;
      if (onSourceError === 'fail') throw new Error(message, { cause: err });
      failures.push(message);
      warn(message);
    }
  }
  if (!dayMaps.length) throw new Error(`All sources failed:\n${failures.join('\n')}`);
  const user = normalized[0].user;
  return fromDayMap(user, mergeDayMaps(dayMaps), { timezone, now });
}

/** Deterministic offline calendar for a list of sources: one demo series per source user, merged. */
export function demoMergedCalendar(sources) {
  const normalized = normalizeSources(sources);
  const dayMaps = normalized.map((source) => {
    const days = {};
    for (const d of demoCalendar(source.user).days) days[d.date] = (days[d.date] ?? 0) + d.count;
    return days;
  });
  return fromDayMap(normalized[0].user, mergeDayMaps(dayMaps), { endDate: '2026-10-10' });
}
