// GitHub Action entry point. Zero dependencies: inputs come from INPUT_* env vars.
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { fetchCalendar } from './core/fetch.js';
import { fetchMergedCalendar, parseSources } from './core/sources.js';
import { parseOutputs } from './outputs.js';
import { render } from './render.js';

function input(name) {
  return (process.env[`INPUT_${name.toUpperCase()}`] ?? '').trim();
}

async function loadCalendar() {
  const sourcesInput = input('sources');
  if (!sourcesInput) {
    const user = input('github_user_name') || process.env.GITHUB_REPOSITORY_OWNER;
    if (!user) throw new Error('Input "github_user_name" is required');
    console.log(`Fetching contributions for @${user}...`);
    const cal = await fetchCalendar(user, input('github_token'));
    console.log(`Found ${cal.total} contributions over ${cal.cols} weeks.`);
    return cal;
  }

  const sources = parseSources(sourcesInput);
  const env = { ...process.env };
  // The built-in github.token input is still usable for GitHub sources that keep the default tokenEnv.
  if (!env.GITHUB_TOKEN && input('github_token')) env.GITHUB_TOKEN = input('github_token');
  console.log(`Fetching contributions from ${sources.length} source${sources.length === 1 ? '' : 's'}...`);
  const cal = await fetchMergedCalendar(sources, {
    timezone: input('timezone') || 'UTC',
    onSourceError: input('on_source_error') || 'fail',
    env,
    warn: (message) => console.log(`::warning::${message}`),
  });
  console.log(`Found ${cal.total} contributions over ${cal.cols} weeks.`);
  return cal;
}

async function main() {
  const outputs = parseOutputs(input('outputs') || 'dist/contribution-fx.svg');
  const cal = await loadCalendar();

  for (const { file, options } of outputs) {
    const svg = render(cal, options);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, svg);
    console.log(`✓ ${file} (${(svg.length / 1024).toFixed(1)} KB)`);
  }
}

main().catch((err) => {
  console.log(`::error::${err.message}`);
  process.exit(1);
});
