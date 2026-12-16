#!/usr/bin/env node
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { parseArgs } from 'node:util';
import { demoCalendar } from '../src/core/calendar.js';
import { fetchCalendar } from '../src/core/fetch.js';
import { PALETTES } from '../src/core/palette.js';
import { demoMergedCalendar, fetchMergedCalendar, parseSources } from '../src/core/sources.js';
import { render } from '../src/render.js';
import { THEMES } from '../src/themes/index.js';

const HELP = `contribution-fx — animated SVG art from your GitHub contribution graph

Usage:
  contribution-fx --user <login> [options]
  contribution-fx --source '<json>' [--source '<json>' ...] [options]

Options:
  -u, --user <login>     GitHub username
      --source <json>    contribution source as JSON (repeatable), merged per day:
                           {"type":"github","user":"alice"}
                           {"type":"forgejo","user":"alice","baseUrl":"https://codeberg.org","tokenEnv":"CODEBERG_TOKEN"}
                           {"type":"gitea","user":"alice","baseUrl":"https://gitea.example.com"}
                           {"type":"gitlab","user":"alice","baseUrl":"https://gitlab.com","tokenEnv":"GITLAB_TOKEN"}
                         types: github | gitea | forgejo | codeberg | gitlab
      --timezone <tz>    IANA time zone for daily buckets  (default: UTC)
      --on-source-error  fail | warn  (default: fail)
  -t, --theme <name>     ${Object.keys(THEMES).join(' | ')}  (default: gravity)
  -p, --palette <name>   ${Object.keys(PALETTES).join(' | ')}  (default: github)
  -m, --mode <mode>      light | dark  (default: light)
  -s, --speed <number>   animation speed multiplier  (default: 1)
  -b, --background <c>   background color, e.g. "#0d1117"  (default: transparent)
  -l, --label            add "@user · N contributions" caption
  -o, --out <file>       output file  (default: stdout)
      --demo             use generated demo data instead of fetching
  -h, --help             show this help

Tokens are read from environment variables (GITHUB_TOKEN for GitHub; the tokenEnv variable for
other sources). Without a GitHub token a public, token-free API is used.`;

const { values } = parseArgs({
  options: {
    user: { type: 'string', short: 'u' },
    source: { type: 'string', multiple: true },
    timezone: { type: 'string', default: 'UTC' },
    'on-source-error': { type: 'string', default: 'fail' },
    theme: { type: 'string', short: 't', default: 'gravity' },
    palette: { type: 'string', short: 'p', default: 'github' },
    mode: { type: 'string', short: 'm', default: 'light' },
    speed: { type: 'string', short: 's', default: '1' },
    background: { type: 'string', short: 'b', default: '' },
    label: { type: 'boolean', short: 'l', default: false },
    out: { type: 'string', short: 'o' },
    demo: { type: 'boolean', default: false },
    help: { type: 'boolean', short: 'h', default: false },
  },
});

const rawSources = values.source ?? [];
const hasSources = rawSources.length > 0;

if (values.help || (!values.user && !values.demo && !hasSources)) {
  console.log(HELP);
  process.exit(values.help ? 0 : 1);
}

function parseSourceArgs(args) {
  return parseSources(args.map((text) => {
    try {
      return JSON.parse(text);
    } catch (err) {
      throw new Error(`Invalid --source JSON: ${err.message}`);
    }
  }));
}

try {
  let cal;
  if (values.demo) {
    cal = hasSources
      ? demoMergedCalendar(parseSourceArgs(rawSources))
      : demoCalendar(values.user || 'octocat');
  } else if (hasSources) {
    cal = await fetchMergedCalendar(parseSourceArgs(rawSources), {
      timezone: values.timezone,
      onSourceError: values['on-source-error'],
      env: process.env,
    });
  } else {
    cal = await fetchCalendar(values.user, process.env.GITHUB_TOKEN);
  }
  const svg = render(cal, values);
  if (values.out) {
    await mkdir(dirname(values.out), { recursive: true });
    await writeFile(values.out, svg);
    console.error(`✓ ${values.out} (${(svg.length / 1024).toFixed(1)} KB)`);
  } else {
    process.stdout.write(svg);
  }
} catch (err) {
  console.error(`✗ ${err.message}`);
  process.exit(1);
}
