import { fromDailyList, fromGraphQL } from './calendar.js';
import { addDays, dateInTimeZone } from './dates.js';

const QUERY = `query($login: String!) {
  user(login: $login) {
    contributionsCollection {
      contributionCalendar {
        weeks { contributionDays { contributionCount contributionLevel date weekday } }
      }
    }
  }
}`;

/** Official GitHub GraphQL API. Needs a token (the default GITHUB_TOKEN in Actions works). */
export async function fetchWithToken(user, token) {
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: {
      Authorization: `bearer ${token}`,
      'Content-Type': 'application/json',
      'User-Agent': 'universal-contribution-fx',
    },
    body: JSON.stringify({ query: QUERY, variables: { login: user } }),
  });
  if (!res.ok) throw new Error(`GitHub GraphQL request failed: ${res.status} ${await res.text()}`);
  const json = await res.json();
  if (json.errors?.length) throw new Error(`GitHub GraphQL error: ${json.errors.map((e) => e.message).join('; ')}`);
  const calendar = json.data?.user?.contributionsCollection?.contributionCalendar;
  if (!calendar) throw new Error(`User "${user}" not found`);
  return fromGraphQL(user, calendar);
}

/** Token-free, CORS-enabled community API (https://github.com/grubersjoe/github-contributions-api). */
export async function fetchPublic(user) {
  const res = await fetch(`https://github-contributions-api.jogruber.de/v4/${encodeURIComponent(user)}?y=last`);
  if (!res.ok) throw new Error(`Could not load contributions for "${user}" (${res.status})`);
  const json = await res.json();
  if (!Array.isArray(json.contributions)) throw new Error(`Unexpected response for "${user}"`);
  return fromDailyList(user, json.contributions);
}

export async function fetchCalendar(user, token) {
  return token ? fetchWithToken(user, token) : fetchPublic(user);
}

function trimBaseUrl(url) {
  return String(url ?? '').trim().replace(/\/+$/, '');
}

/**
 * Gitea / Forgejo / Codeberg heatmap endpoint. Returns a day map
 * `{ [YYYY-MM-DD]: count }`, bucketing 15-minute timestamp buckets in `timezone`.
 */
export async function fetchGitea(user, { baseUrl, token = '', timezone = 'UTC' } = {}) {
  if (!baseUrl) throw new Error('A baseUrl is required for Gitea/Forgejo sources');
  const headers = { Accept: 'application/json', 'User-Agent': 'universal-contribution-fx' };
  if (token) headers.Authorization = `token ${token}`;
  const res = await fetch(`${trimBaseUrl(baseUrl)}/api/v1/users/${encodeURIComponent(user)}/heatmap`, { headers });
  if (!res.ok) throw new Error(`Gitea/Forgejo heatmap request failed for "${user}": ${res.status} ${await res.text()}`);
  const json = await res.json();
  if (!Array.isArray(json)) throw new Error(`Unexpected response for "${user}"`);
  const days = {};
  for (const bucket of json) {
    const timestamp = Number(bucket?.timestamp);
    const count = Number(bucket?.contributions);
    if (!Number.isFinite(timestamp) || !Number.isFinite(count) || count <= 0) continue;
    const date = dateInTimeZone(timestamp * 1000, timezone);
    days[date] = (days[date] ?? 0) + count;
  }
  return days;
}

const GITLAB_QUERY = `query($username: String!) {
  user(username: $username) {
    contributionCalendar {
      days { date count }
      timezone
      totalCount
      utcOffset
    }
  }
}`;

// Contribution events, matching GitLab's Event.contributions scope:
// pushed/commented actions count anywhere; other actions count only on
// contributable target types. `action_name` is the human phrase the events
// API returns (e.g. "commented on", "pushed to", "accepted" for merged).
const GITLAB_ANY_TARGET_ACTIONS = new Set(['pushed to', 'pushed new', 'deleted', 'commented on']);
const GITLAB_TARGET_TYPES = new Set(['MergeRequest', 'Issue', 'WorkItem', 'DesignManagement::Design']);
const GITLAB_TARGET_ACTIONS = new Set(['opened', 'closed', 'accepted', 'approved', 'updated', 'added', 'removed']);

function isGitlabContribution(event) {
  const action = event?.action_name;
  if (GITLAB_ANY_TARGET_ACTIONS.has(action)) return true;
  return GITLAB_TARGET_TYPES.has(event?.target_type) && GITLAB_TARGET_ACTIONS.has(action);
}

const MAX_EVENT_PAGES = 200;

function missingCalendarField(errors) {
  return errors.some((e) => {
    const message = String(e?.message ?? '');
    return /contributionCalendar/i.test(message) && /(doesn't exist|does not exist|unknown|not found|no field)/i.test(message);
  });
}

function nextLink(header) {
  if (!header) return null;
  for (const part of header.split(',')) {
    const m = part.match(/<([^>]+)>\s*;\s*rel="next"/);
    if (m) return m[1];
  }
  return null;
}

/**
 * GitLab contribution calendar. Tries the official GraphQL `User.contributionCalendar`
 * (GitLab 19.5+); on older instances or a null calendar falls back to the official
 * REST user events API, paginated and bucketed in `timezone`.
 * Returns a day map `{ [YYYY-MM-DD]: count }`.
 */
export async function fetchGitlab(user, { baseUrl = 'https://gitlab.com', token = '', timezone = 'UTC', now = new Date() } = {}) {
  const root = trimBaseUrl(baseUrl);
  const headers = { 'Content-Type': 'application/json', 'User-Agent': 'universal-contribution-fx' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${root}/api/graphql`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ query: GITLAB_QUERY, variables: { username: user } }),
  });
  if (!res.ok) throw new Error(`GitLab GraphQL request failed: ${res.status} ${await res.text()}`);
  const json = await res.json();
  const errors = json.errors ?? [];
  const data = json.data?.user;
  if (errors.length) {
    // Older instances lack contributionCalendar; unauthenticated requests cannot
    // read the user field at all. Both fall back to the public events API.
    if (missingCalendarField(errors) || !data) return fetchGitlabEvents(user, { baseUrl: root, token, timezone, now });
    throw new Error(`GitLab GraphQL error: ${errors.map((e) => e.message).join('; ')}`);
  }
  if (!data) throw new Error(`User "${user}" not found on GitLab`);
  const calendar = data.contributionCalendar;
  if (!calendar) return fetchGitlabEvents(user, { baseUrl: root, token, timezone, now });
  if (!Array.isArray(calendar.days)) throw new Error(`Unexpected response for "${user}"`);
  const days = {};
  for (const d of calendar.days) {
    const count = Number(d?.count);
    if (typeof d?.date !== 'string' || !Number.isFinite(count) || count <= 0) continue;
    days[d.date] = (days[d.date] ?? 0) + count;
  }
  return days;
}

async function fetchGitlabEvents(user, { baseUrl, token = '', timezone = 'UTC', now = new Date() } = {}) {
  const today = dateInTimeZone(now.getTime(), timezone);
  // Pad the range by a day on each side: the events API uses the instance time
  // zone for day boundaries, while we bucket in `timezone`.
  const after = addDays(today, -372);
  const before = addDays(today, 2);
  const headers = { Accept: 'application/json', 'User-Agent': 'universal-contribution-fx' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const base = `${baseUrl}/api/v4/users/${encodeURIComponent(user)}/events?per_page=100&sort=desc&after=${after}&before=${before}`;
  const days = {};
  let url = base;
  for (let page = 1; url; page++) {
    if (page > MAX_EVENT_PAGES) {
      throw new Error(`GitLab events for "${user}" exceed ${MAX_EVENT_PAGES} pages`);
    }
    const res = await fetch(url, { headers });
    if (!res.ok) throw new Error(`GitLab events request failed for "${user}": ${res.status} ${await res.text()}`);
    const events = await res.json();
    if (!Array.isArray(events)) throw new Error(`Unexpected response for "${user}"`);
    for (const event of events) {
      if (!isGitlabContribution(event)) continue;
      const ms = Date.parse(event.created_at);
      if (!Number.isFinite(ms)) continue;
      const date = dateInTimeZone(ms, timezone);
      days[date] = (days[date] ?? 0) + 1;
    }
    const next = nextLink(res.headers.get('link'));
    if (next && next.startsWith(`${baseUrl}/`)) {
      url = next;
      continue;
    }
    // GitLab.com sends an empty x-next-page header on the last page.
    const xNext = (res.headers.get('x-next-page') ?? '').trim();
    if (xNext) {
      url = `${base}&page=${Number(xNext) || page + 1}`;
      continue;
    }
    // Some GitLab.com responses omit pagination headers; fall back to page counting.
    url = !next && !xNext && events.length === 100 ? `${base}&page=${page + 1}` : null;
  }
  return days;
}
