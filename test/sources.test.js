import assert from 'node:assert/strict';
import { test } from 'node:test';
import { demoCalendar } from '../src/core/calendar.js';
import { addDays, assertTimeZone, dateInTimeZone, weekEnd } from '../src/core/dates.js';
import { fetchGitea, fetchGitlab } from '../src/core/fetch.js';
import {
  demoMergedCalendar,
  fetchMergedCalendar,
  fromDayMap,
  mergeDayMaps,
  parseSources,
} from '../src/core/sources.js';

const NOW = new Date('2026-12-16T12:00:00Z'); // a Wednesday

function mockFetch(t, handler) {
  const original = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    calls.push({ url: String(url), init });
    return handler(String(url), init);
  };
  t.after(() => {
    globalThis.fetch = original;
  });
  return calls;
}

function jsonResponse(body, { status = 200, headers = {} } = {}) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
}

test('date helpers bucket timestamps by time zone', () => {
  assert.equal(dateInTimeZone(Date.UTC(2026, 0, 1, 23, 30), 'UTC'), '2026-01-01');
  assert.equal(dateInTimeZone(Date.UTC(2026, 0, 1, 23, 30), 'Europe/London'), '2026-01-01');
  assert.equal(dateInTimeZone(Date.UTC(2026, 0, 2, 0, 30), 'America/New_York'), '2026-01-01');
  assert.equal(addDays('2025-12-31', 1), '2026-01-01');
  assert.equal(weekEnd('2026-12-16'), '2026-12-19');
  assert.equal(weekEnd('2026-12-19'), '2026-12-19');
  assert.equal(weekEnd('2026-12-20'), '2026-12-26');
  assert.throws(() => assertTimeZone('Not/AZone'), /Invalid time zone/);
});

test('parseSources validates and normalizes sources', () => {
  const sources = parseSources(`[
    {"type":"github","user":"alice"},
    {"type":"Codeberg","user":"bob"},
    {"type":"gitea","user":"carol","baseUrl":"https://gitea.example.com/","tokenEnv":"MY_TOKEN"},
    {"type":"gitlab","user":"dave"}
  ]`);
  assert.deepEqual(sources, [
    { type: 'github', user: 'alice', baseUrl: null, tokenEnv: 'GITHUB_TOKEN' },
    { type: 'codeberg', user: 'bob', baseUrl: 'https://codeberg.org', tokenEnv: 'CODEBERG_TOKEN' },
    { type: 'gitea', user: 'carol', baseUrl: 'https://gitea.example.com', tokenEnv: 'MY_TOKEN' },
    { type: 'gitlab', user: 'dave', baseUrl: 'https://gitlab.com', tokenEnv: 'GITLAB_TOKEN' },
  ]);
  assert.throws(() => parseSources('[]'), /At least one source/);
  assert.throws(() => parseSources('not json'), /Invalid sources JSON/);
  assert.throws(() => parseSources([{ type: 'gitea', user: 'a' }]), /requires "baseUrl"/);
  assert.throws(() => parseSources([{ type: 'forgejo', user: 'a' }]), /requires "baseUrl"/);
  assert.throws(() => parseSources([{ type: 'github', user: 'a', baseUrl: 'https://x.test' }]), /not supported for GitHub/);
  assert.throws(() => parseSources([{ type: 'github', user: 'a', token: 'secret' }]), /tokenEnv/);
  assert.throws(() => parseSources([{ type: 'github', user: 'a', colour: 'red' }]), /unknown option/);
  assert.throws(() => parseSources([{ type: 'nope', user: 'a' }]), /unknown type/);
  assert.throws(() => parseSources([{ type: 'github', user: ' ' }]), /"user" is required/);
  assert.throws(() => parseSources([{ type: 'gitea', user: 'a', baseUrl: 'ftp://x' }]), /http/);
});

test('parseSources is idempotent on normalized sources', () => {
  const once = parseSources([
    { type: 'github', user: 'alice' },
    { type: 'codeberg', user: 'bob' },
  ]);
  assert.deepEqual(parseSources(once), once);
});

test('fromDayMap builds a full 53 × 7 grid ending on the current week', () => {
  const cal = fromDayMap('alice', {
    '2025-12-14': 2, // first Sunday of the window
    '2026-12-19': 5, // last Saturday
    '2026-12-20': 9, // next day: clipped
    '2024-01-01': 7, // far in the past: clipped
  }, { now: NOW });
  assert.equal(cal.user, 'alice');
  assert.equal(cal.cols, 53);
  assert.equal(cal.days.length, 53 * 7);
  assert.equal(cal.total, 7);
  assert.equal(cal.days[0].date, '2025-12-14');
  assert.deepEqual([cal.days[0].x, cal.days[0].y], [0, 0]);
  assert.equal(cal.days[0].level, 1);
  assert.equal(cal.days.at(-1).date, '2026-12-19');
  assert.deepEqual([cal.days.at(-1).x, cal.days.at(-1).y], [52, 6]);
  assert.equal(cal.days.at(-1).count, 5);
  assert.equal(cal.days.filter((d) => d.count === 0).length, 369);

  // The week containing "now" depends on the time zone of "now".
  const ny = fromDayMap('alice', {}, { now: new Date('2026-12-20T02:00:00Z'), timezone: 'America/New_York' });
  assert.equal(ny.days.at(-1).date, '2026-12-19');
  const utc = fromDayMap('alice', {}, { now: new Date('2026-12-20T02:00:00Z'), timezone: 'UTC' });
  assert.equal(utc.days.at(-1).date, '2026-12-26');
  assert.throws(() => fromDayMap('alice', {}, { timezone: 'Nope/Nope' }), /Invalid time zone/);
});

test('mergeDayMaps sums counts per date', () => {
  assert.deepEqual(mergeDayMaps([
    { '2026-12-15': 2, '2026-12-14': 1 },
    { '2026-12-15': 3 },
  ]), { '2026-12-15': 5, '2026-12-14': 1 });
});

test('fetchGitea buckets heatmap timestamps by time zone', async (t) => {
  const calls = mockFetch(t, () => jsonResponse([
    { timestamp: Date.UTC(2026, 0, 1, 23, 30) / 1000, contributions: 2 },
    { timestamp: Date.UTC(2026, 0, 1, 23, 45) / 1000, contributions: 3 },
    { timestamp: Date.UTC(2026, 0, 2, 0, 15) / 1000, contributions: 1 },
    { timestamp: 0, contributions: 0 },
  ]));
  const days = await fetchGitea('alice', {
    baseUrl: 'https://codeberg.org/',
    token: 'test-token',
    timezone: 'Europe/London',
  });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://codeberg.org/api/v1/users/alice/heatmap');
  assert.equal(calls[0].init.headers.Authorization, 'token test-token');
  assert.deepEqual(days, { '2026-01-01': 5, '2026-01-02': 1 });
});

test('fetchGitea omits Authorization without a token and reports failures', async (t) => {
  const calls = mockFetch(t, (url) => {
    if (url.includes('/bad/')) return new Response('nope', { status: 404 });
    return jsonResponse([]);
  });
  assert.deepEqual(await fetchGitea('alice', { baseUrl: 'https://gitea.example.com' }), {});
  assert.equal(calls[0].init.headers.Authorization, undefined);
  await assert.rejects(fetchGitea('bad', { baseUrl: 'https://gitea.example.com' }), /404 nope/);
});

test('fetchGitlab uses GraphQL contributionCalendar when available', async (t) => {
  const calls = mockFetch(t, () => jsonResponse({
    data: {
      user: {
        contributionCalendar: {
          days: [{ date: '2026-12-10', count: 1 }, { date: '2026-12-15', count: 4 }],
        },
      },
    },
  }));
  const days = await fetchGitlab('alice', {
    baseUrl: 'https://gitlab.example.com/',
    token: 'gl-token',
    timezone: 'UTC',
    now: NOW,
  });
  assert.deepEqual(days, { '2026-12-15': 4, '2026-12-10': 1 });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://gitlab.example.com/api/graphql');
  assert.equal(calls[0].init.headers.Authorization, 'Bearer gl-token');
  assert.match(JSON.parse(calls[0].init.body).query, /contributionCalendar/);
});

test('fetchGitlab falls back to paginated events on older instances', async (t) => {
  const events = [
    ...Array.from({ length: 100 }, () => ({
      action_name: 'pushed to', target_type: 'Project', created_at: '2026-12-15T10:00:00Z',
    })),
    { action_name: 'pushed to', target_type: 'Project', created_at: '2026-12-15T11:00:00Z' },
    { action_name: 'imported', target_type: 'Project', created_at: '2026-12-15T11:00:00Z' }, // not a contribution
    { action_name: 'created', target_type: 'Project', created_at: '2026-12-15T11:00:00Z' }, // not a contribution
    { action_name: 'closed', target_type: 'MergeRequest', created_at: '2026-12-14T23:30:00Z' }, // Dec 14 in London (GMT in December)
    { action_name: 'accepted', target_type: 'MergeRequest', created_at: '2026-12-14T20:59:00Z' }, // merged; Dec 14 in London
    { action_name: 'opened', target_type: 'MergeRequest', created_at: '2026-12-13T12:00:00Z' },
    { action_name: 'commented on', target_type: 'Note', created_at: '2026-12-12T12:00:00Z' },
  ];
  const calls = mockFetch(t, (url) => {
    if (url.includes('/api/graphql')) {
      return jsonResponse({ errors: [{ message: "Field 'contributionCalendar' doesn't exist on type 'UserCore'" }] });
    }
    if (!url.includes('page=2')) {
      return jsonResponse(events.slice(0, 100), {
        headers: { link: '<https://gitlab.example.com/api/v4/users/alice/events?page=2>; rel="next"' },
      });
    }
    return jsonResponse(events.slice(100));
  });
  const days = await fetchGitlab('alice', {
    baseUrl: 'https://gitlab.example.com',
    token: 'gl-token',
    timezone: 'Europe/London',
    now: NOW,
  });
  assert.equal(calls.length, 3);
  assert.match(calls[1].url, /\/api\/v4\/users\/alice\/events\?per_page=100&sort=desc&after=2025-12-09&before=2026-12-18/);
  assert.equal(calls[2].url, 'https://gitlab.example.com/api/v4/users/alice/events?page=2');
  assert.equal(calls[1].init.headers.Authorization, 'Bearer gl-token');
  assert.deepEqual(days, { '2026-12-15': 101, '2026-12-14': 2, '2026-12-13': 1, '2026-12-12': 1 });
});

test('fetchGitlab falls back when GraphQL cannot read the user without a token', async (t) => {
  const calls = mockFetch(t, (url) => {
    if (url.includes('/api/graphql')) {
      return jsonResponse({
        errors: [{ message: "The resource that you are attempting to access does not exist or you don't have permission to perform this action" }],
        data: { user: null },
      });
    }
    return jsonResponse([
      { action_name: 'pushed to', target_type: 'Project', created_at: '2026-12-15T10:00:00Z' },
    ], { headers: { 'x-next-page': '' } }); // empty header on the last page
  });
  const days = await fetchGitlab('Patkek', { timezone: 'UTC', now: NOW });
  assert.equal(calls.length, 2);
  assert.deepEqual(days, { '2026-12-15': 1 });
});

test('fetchGitlab falls back when the calendar is null or headers are missing', async (t) => {
  const events = [
    ...Array.from({ length: 100 }, (_, i) => ({
      action_name: 'opened', target_type: 'Issue', created_at: `2026-12-15T10:${String(i % 60).padStart(2, '0')}:00Z`,
    })),
    { action_name: 'opened', target_type: 'Issue', created_at: '2026-12-14T10:00:00Z' },
  ];
  const calls = mockFetch(t, (url) => {
    if (url.includes('/api/graphql')) {
      return jsonResponse({ data: { user: { contributionCalendar: null } } });
    }
    // No Link or x-next-page headers: rely on page counting.
    return jsonResponse(url.includes('page=2') ? events.slice(100) : events.slice(0, 100));
  });
  const days = await fetchGitlab('alice', { timezone: 'UTC', now: NOW });
  assert.equal(calls.length, 3);
  assert.match(calls[1].url, /^https:\/\/gitlab\.com\/api\/v4\/users\/alice\/events\?/);
  assert.equal(calls[2].url.endsWith('&page=2'), true);
  assert.deepEqual(days, { '2026-12-15': 100, '2026-12-14': 1 });
});

test('fetchGitlab surfaces GraphQL and REST errors', async (t) => {
  mockFetch(t, (url) => {
    if (url.includes('/api/graphql')) {
      return jsonResponse({ errors: [{ message: 'boom' }], data: { user: { username: 'alice' } } });
    }
    return new Response('denied', { status: 403 });
  });
  await assert.rejects(fetchGitlab('alice', { now: NOW }), /GitLab GraphQL error: boom/);

  const original = globalThis.fetch;
  globalThis.fetch = async (url) => {
    if (String(url).includes('/api/graphql')) return jsonResponse({ data: { user: { contributionCalendar: null } } });
    return new Response('denied', { status: 403 });
  };
  try {
    await assert.rejects(fetchGitlab('alice', { now: NOW }), /403 denied/);
  } finally {
    globalThis.fetch = original;
  }
});

test('fetchMergedCalendar merges sources per day and reads tokens from env', async (t) => {
  const calls = mockFetch(t, (url, init) => {
    if (url === 'https://api.github.com/graphql') {
      assert.equal(init.headers.Authorization, 'bearer gh-token');
      return jsonResponse({
        data: {
          user: {
            contributionsCollection: {
              contributionCalendar: {
                weeks: [{
                  contributionDays: [
                    { date: '2026-12-15', weekday: 2, contributionCount: 2, contributionLevel: 'FIRST_QUARTILE' },
                  ],
                }],
              },
            },
          },
        },
      });
    }
    if (url === 'https://codeberg.org/api/v1/users/alice/heatmap') {
      assert.equal(init.headers.Authorization, 'token cb-token');
      return jsonResponse([
        { timestamp: Date.UTC(2026, 11, 15, 9, 0) / 1000, contributions: 3 },
      ]);
    }
    if (url === 'https://gitlab.com/api/graphql') {
      return jsonResponse({
        data: { user: { contributionCalendar: { days: [{ date: '2026-12-15', count: 4 }, { date: '2026-12-14', count: 1 }] } } },
      });
    }
    throw new Error(`unexpected fetch ${url}`);
  });
  const sources = [
    { type: 'github', user: 'alice' },
    { type: 'codeberg', user: 'alice' },
    { type: 'gitlab', user: 'alice' },
  ];
  const env = { GITHUB_TOKEN: 'gh-token', CODEBERG_TOKEN: 'cb-token' };
  const cal = await fetchMergedCalendar(sources, { env, now: NOW, timezone: 'UTC' });
  assert.equal(calls.length, 3);
  assert.equal(cal.user, 'alice');
  assert.equal(cal.cols, 53);
  assert.equal(cal.days.length, 371);
  const byDate = Object.fromEntries(cal.days.map((d) => [d.date, d.count]));
  assert.equal(byDate['2026-12-15'], 2 + 3 + 4);
  assert.equal(byDate['2026-12-14'], 1);
  assert.equal(cal.total, 10);

  const again = await fetchMergedCalendar(sources, { env, now: NOW, timezone: 'UTC' });
  assert.deepEqual(again, cal);
});

test('fetchMergedCalendar fails or warns depending on onSourceError', async (t) => {
  mockFetch(t, (url) => {
    if (url.includes('codeberg.org')) return new Response('boom', { status: 500 });
    return jsonResponse({ data: { user: { contributionCalendar: { days: [{ date: '2026-12-15', count: 2 }] } } } });
  });
  const sources = [
    { type: 'codeberg', user: 'alice' },
    { type: 'gitlab', user: 'alice' },
  ];
  await assert.rejects(
    fetchMergedCalendar(sources, { env: {}, now: NOW }),
    /Source "codeberg:alice" failed: .*500/,
  );

  const warnings = [];
  const cal = await fetchMergedCalendar(sources, {
    env: {},
    now: NOW,
    onSourceError: 'warn',
    warn: (message) => warnings.push(message),
  });
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /Source "codeberg:alice" failed/);
  assert.equal(cal.total, 2);

  await assert.rejects(
    fetchMergedCalendar([{ type: 'codeberg', user: 'alice' }], {
      env: {},
      now: NOW,
      onSourceError: 'warn',
      warn: () => {},
    }),
    /All sources failed/,
  );
  await assert.rejects(fetchMergedCalendar(sources, { now: NOW, onSourceError: 'ignore' }), /Invalid onSourceError/);
});

test('demoMergedCalendar merges deterministic demo data per source', () => {
  const sources = [{ type: 'github', user: 'alice' }, { type: 'gitlab', user: 'bob' }];
  const cal = demoMergedCalendar(sources);
  assert.deepEqual(cal, demoMergedCalendar(sources));
  assert.equal(cal.user, 'alice');
  assert.equal(cal.cols, 53);
  assert.equal(cal.days.length, 371);
  assert.equal(cal.days[0].date, '2025-10-05');
  assert.equal(cal.days.at(-1).date, '2026-10-10');
  assert.equal(cal.total, demoCalendar('alice').total + demoCalendar('bob').total);
});
