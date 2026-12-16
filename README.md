<div align="center">

# contribution-fx

**Your contribution graph, but alive.**

Turn your GitHub contribution graph into animated SVG art for your profile README.<br>
Many effects · five palettes · light & dark · one GitHub Action · zero dependencies.

<a href="https://sur1ive.github.io/contribution-fx/"><b>▶ Try it with your username</b></a> ·
<a href="#quick-start">Quick start</a> ·
<a href="#themes">Themes</a> ·
<a href="#options">Options</a> ·
<a href="README.zh-CN.md">中文</a>

<br><br>

<img alt="contribution-fx fx2 theme" src="examples/fx2-light.svg">

[![CI](https://github.com/Sur1ive/contribution-fx/actions/workflows/ci.yml/badge.svg)](https://github.com/Sur1ive/contribution-fx/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)
![Dependencies: 0](https://img.shields.io/badge/dependencies-0-brightgreen.svg)
[![Stars](https://img.shields.io/github/stars/Patkek/universal-contribution-fx?style=social)](https://github.com/Patkek/universal-contribution-fx/stargazers)

</div>

## Upstream

Based on [Sur1ive/contribution-fx](https://github.com/Sur1ive/contribution-fx) (MIT), original work by Sur1ive.

Added in this repository:
- merged contribution calendars from GitHub, Gitea, Forgejo/Codeberg and GitLab
- `sources`, `timezone` and `on_source_error` Action inputs, plus CLI `--source`, `--timezone`, `--on-source-error`
- tests and documentation for the above

## Themes

All examples below are real output of this action (rendered from demo data), shown in light unless noted. Every theme loops forever, respects `prefers-reduced-motion`, and falls back to your normal graph when animations are off.

### `fx1`
Your graph bends into a candlestick chart, one candle per week, and trades under your username. Then the market crashes off the screen and every day flies back home.

<img alt="fx1" src="examples/fx1-light.svg">

### `fx2`  <sub>shown with `mode=dark`</sub>
Each week's busy days stack into a candle, so active weeks rally and quiet ones slide. Then the chart tumbles off and every day flies back home.

<img alt="fx2" src="examples/fx2-dark.svg">

### `circuit`
Your graph becomes a circuit board: copper traces etch between the days and signals light them up like LEDs.

<img alt="circuit" src="examples/circuit-light.svg">

### `neon`
Your graph becomes a neon sign that stutters to life block by block, hums, buzzes and cuts out.

<img alt="neon" src="examples/neon-light.svg">

### `life`
Your graph seeds [Conway's Game of Life](https://en.wikipedia.org/wiki/Conway%27s_Game_of_Life). Watch a year of commits evolve, generation by generation.

<img alt="life" src="examples/life-light.svg">

### `replay`
Your year replays as a time-lapse: every day pops in behind a playhead while the counter ticks up to your total.

<img alt="replay" src="examples/replay-light.svg">

### `constellation`
Your year as a night sky: busy days twinkle as stars and draw themselves into constellations.

<img alt="constellation" src="examples/constellation-light.svg">

### `railgun`
A railgun charges up and fires across your graph, its shockwave blasting the days aside.

<img alt="railgun" src="examples/railgun-light.svg">

### `ripple`  <sub>shown with `palette=ocean`</sub>
Your busiest days hit the graph like raindrops on water and send shockwaves across the year.

<img alt="ripple" src="examples/ripple-light.svg">

### `sort`
Every day travels to its sorted position until the year becomes a perfect gradient — then everything flies home.

<img alt="sort" src="examples/sort-light.svg">

### `splitflap`
Your graph becomes an airport departure board, every day clattering through its flaps.

<img alt="splitflap" src="examples/splitflap-light.svg">

### `fireworks`  <sub>shown with `palette=sunset`</sub>
Your best days launch fireworks. Because shipping deserves a celebration.

<img alt="fireworks" src="examples/fireworks-light.svg">

### `naiwa`  <sub>easter egg</sub>
Naiwa (奶蛙), a Chinese internet meme, hops across your graph, faceplants, then laughs so hard that every busy day starts laughing too.

<img alt="naiwa" src="examples/naiwa-light.svg">

## Quick start

It takes about two minutes. You need a [profile repository](https://docs.github.com/en/account-and-profile/setting-up-and-managing-your-github-profile/customizing-your-profile/managing-your-profile-readme) (a public repo named exactly like your username).

**1. Add a workflow** to your profile repo as `.github/workflows/contribution-fx.yml`:

```yaml
name: contribution-fx

on:
  schedule:
    - cron: "0 0 * * *" # refresh daily
  workflow_dispatch:

permissions:
  contents: write

jobs:
  generate:
    runs-on: ubuntu-latest
    steps:
      - uses: Sur1ive/contribution-fx@v1
        with:
          github_user_name: ${{ github.repository_owner }}
          outputs: |
            dist/contribution-fx.svg?theme=circuit
            dist/contribution-fx-dark.svg?theme=circuit&mode=dark

      - uses: crazy-max/ghaction-github-pages@v5
        with:
          target_branch: output
          build_dir: dist
        env:
          GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}
```

**2. Run it once** from the *Actions* tab (*contribution-fx → Run workflow*). It creates an `output` branch with your SVGs.

**3. Paste this into your `README.md`** (replace `USERNAME`):

```html
<a href="https://github.com/Sur1ive/contribution-fx">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/USERNAME/USERNAME/output/contribution-fx-dark.svg" />
    <img alt="contribution-fx" src="https://raw.githubusercontent.com/USERNAME/USERNAME/output/contribution-fx.svg" />
  </picture>
</a>
```

Done. The workflow refreshes your art every day.

> [!TIP]
> Not sure which theme to pick? The [playground](https://sur1ive.github.io/contribution-fx/) previews every theme and palette with **your** graph and generates both snippets for you.

## Options

Each line of `outputs` is a file path followed by options in query-string form. Generate as many files as you like in one run:

```yaml
outputs: |
  dist/life.svg?theme=life&palette=ocean
  dist/life-dark.svg?theme=life&palette=ocean&mode=dark
  dist/party.svg?theme=fireworks&palette=sunset&mode=dark&speed=1.5&label=true
```

| Option       | Values                                              | Default       |
| ------------ | --------------------------------------------------- | ------------- |
| `theme`      | `fx1` `fx2` `circuit` `neon` `life` `replay` `constellation` `railgun` `ripple` `sort` `splitflap` `fireworks` `naiwa` `equalizer` `warp` `gravity` | `gravity` |
| `palette`    | `github` `ocean` `sunset` `purple` `halloween`      | `github`      |
| `mode`       | `light` `dark`                                      | `light`       |
| `speed`      | any positive number (`2` = twice as fast)           | `1`           |
| `background` | any CSS color, e.g. `#0d1117`                       | transparent   |
| `label`      | `true` adds “@you · N contributions in the last year” | `false`     |

Action inputs:

| Input              | Description                                                   | Default                       |
| ------------------ | ------------------------------------------------------------- | ----------------------------- |
| `github_user_name` | Whose graph to render                                         | the repository owner          |
| `github_token`     | Token for the GraphQL API (the built-in one is enough)        | `${{ github.token }}`         |
| `sources`          | JSON array of sources to merge per day; overrides `github_user_name` (see [Multiple sources](#multiple-sources)) | — |
| `timezone`         | IANA time zone for grouping timestamps into days              | `UTC`                         |
| `on_source_error`  | `fail` aborts the run; `warn` skips the failed source         | `fail`                        |
| `outputs`          | Files to generate, one per line (see above)                   | `dist/contribution-fx.svg`    |

## Multiple sources

Besides GitHub, you can merge activity from Gitea, Forgejo (including Codeberg) and GitLab into the same 53 × 7 calendar. Counts are summed per day; missing days count as zero.

Use `sources` with a JSON array (when it is set, `github_user_name` is ignored):

```yaml
- uses: Sur1ive/contribution-fx@v1
  with:
    sources: |
      [
        {"type":"github","user":"alice"},
        {"type":"codeberg","user":"alice","tokenEnv":"CODEBERG_TOKEN"},
        {"type":"gitlab","user":"alice","tokenEnv":"GITLAB_TOKEN"}
      ]
    outputs: dist/contribution-fx.svg?theme=circuit
  env:
    CODEBERG_TOKEN: ${{ secrets.CODEBERG_TOKEN }}
    GITLAB_TOKEN: ${{ secrets.GITLAB_TOKEN }}
```

| Field      | Description |
| ---------- | ----------- |
| `type`     | `github`, `gitea`, `forgejo`, `codeberg` (Forgejo hosted at codeberg.org) or `gitlab` |
| `user`     | Username on that platform (every source may use a different username) |
| `baseUrl`  | Instance URL; required for `gitea`/`forgejo`, optional for `codeberg`/`gitlab` (defaults: `https://codeberg.org`, `https://gitlab.com`) |
| `tokenEnv` | Name of the environment variable holding the token. Defaults: `GITHUB_TOKEN`, `GITEA_TOKEN`, `FORGEJO_TOKEN`, `CODEBERG_TOKEN`, `GITLAB_TOKEN`. Literal tokens in the config are rejected. |

In the Action, the `github_token` input is used for GitHub sources that keep the default `GITHUB_TOKEN` `tokenEnv`; other tokens must come from environment variables/secrets.

On the CLI, pass one `--source` per source:

```bash
node bin/cli.js \
  --source '{"type":"github","user":"alice"}' \
  --source '{"type":"codeberg","user":"alice","tokenEnv":"CODEBERG_TOKEN"}' \
  --timezone Europe/Istanbul --theme circuit -o merged.svg
node bin/cli.js --demo --source '{"type":"github","user":"alice"}' --source '{"type":"gitlab","user":"bob"}' -o merged.svg
```

`--timezone` (Action: `timezone`, default `UTC`) groups timestamps into calendar days. `--on-source-error` (Action: `on_source_error`) is `fail` (default) or `warn`: with `warn`, a failed source is reported and skipped and the remaining sources are rendered; if every source fails, the run still fails.

What each platform provides:

- **GitHub** — unchanged: the GraphQL calendar with a token, or the public token-free API.
- **Gitea / Forgejo / Codeberg** — the official `GET /api/v1/users/{username}/heatmap` endpoint: 15-minute buckets over the last year, grouped into days in the configured `timezone`. With a token, private contributions visible to that token are included.
- **GitLab** — the official GraphQL `User.contributionCalendar` when the instance supports it (introduced as an experiment in GitLab 19.5) and the token can read the user; otherwise the official `GET /api/v4/users/:username/events` endpoint (public without a token), paginated and grouped by `created_at` in `timezone` using GitLab's contribution-event rules. The events API does not return epic or merge-request events (so counts can be lower than the profile heatmap) and is subject to GitLab's event retention and rate limits. The unofficial `calendar.json` endpoint is not used.

Notes:

- Activity visible on two platforms (for example a mirrored repository) is counted twice; the APIs offer no reliable way to deduplicate.
- For merged calendars, levels are recomputed from the merged daily counts with the same quartile method.
- GitHub-only configurations (`github_user_name` / `--user` without `sources` / `--source`) keep the original code path and output.

## CLI & library

No install needed — Node 20+ is enough:

```bash
git clone https://github.com/Sur1ive/contribution-fx && cd contribution-fx
node bin/cli.js --user torvalds --theme life --mode dark -o life.svg
node bin/cli.js --demo --theme fireworks -o fireworks.svg   # offline, demo data
node bin/cli.js --help
```

Without `GITHUB_TOKEN` the CLI uses the token-free [github-contributions-api](https://github.com/grubersjoe/github-contributions-api). For multiple sources see [Multiple sources](#multiple-sources).

The renderer is plain ESM with no Node APIs, so it runs in the browser too (that is how the playground works):

```js
import { render, fetchPublic } from './src/index.js';

const calendar = await fetchPublic('octocat');
const svg = render(calendar, { theme: 'ripple', palette: 'purple', mode: 'dark' });
```

## How it works

1. The action reads your contribution calendar from the GitHub GraphQL API, or merges several sources per day when `sources` is set.
2. A theme turns the 53 × 7 grid into SVG plus pure CSS `@keyframes` — no JavaScript, so it plays inside GitHub's image proxy.
3. Output is deterministic: same graph, same bytes, so the daily job only commits when your graph changed.

## Add your own theme

A theme is a single file in [`src/themes/`](src/themes) exporting `render(ctx) → { style, body }`. [`gravity.js`](src/themes/gravity.js) is about 70 lines and a good template. Run `npm test` and `npm run examples`, open `examples/preview.html`, and send a PR — new effects are very welcome!

Ideas looking for an author: *snake*, *tetris*, *matrix rain*, *starfield*, *pixel-art text*, *seasons*.

## FAQ

<details>
<summary><b>The image does not update / shows an old version.</b></summary>

GitHub caches images through its camo proxy for a few minutes. Also check the workflow run succeeded and that the `output` branch exists.
</details>

<details>
<summary><b>Are private contributions included?</b></summary>

The graph matches what your public profile shows. Enable *Include private contributions on my profile* in your GitHub profile settings to include private activity counts (no repository details are exposed).
</details>

<details>
<summary><b>The animation does not play.</b></summary>

Your OS or browser may have *reduce motion* enabled; in that case the SVG intentionally shows your normal, static graph.
</details>

## Credits

Inspired by [Platane/snk](https://github.com/Platane/snk), the snake that started it all. Playground data via [grubersjoe/github-contributions-api](https://github.com/grubersjoe/github-contributions-api).

If contribution-fx made your profile a little more alive, a ⭐ helps others find it!

## License

[MIT](LICENSE)
