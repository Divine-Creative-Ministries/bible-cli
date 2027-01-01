# bible, in the terminal

Read, study and ask from a terminal, in step with your phone.

```
bible                      today's verse, where you stopped, your plan
bible welcome              the first steps, which the first `bible` starts by itself
bible open John 15         read, full screen, with the Greek beside it
bible listen               the Bible read aloud, on from where you stopped on any device
bible follow light         one word through the whole Bible
bible ask "…" --on "…"     ask any agent on this computer
bible login                the same study as on your phone
bible agents connect       the Bible in Claude Code, Codex and the others you have
bible help                 everything else
```

People get it in the public package, `@divine-creative-ministries/bible-cli`.
`npm pack` in `apps/bible-cli` builds this folder and puts it in `app/`, and
[`bin/bible.js`](../bible-cli/bin/bible.js) there decides who answers: the study
tools start by themselves, and everything else comes here. It has one version,
the package's.

## Develop

```bash
npm install
npm run build -w @bible-cli/terminal     # writes dist/bible.mjs
BIBLE_CLI_HOME=/tmp/bible node apps/terminal/dist/bible.mjs
npm test -w @bible-cli/terminal
```

Always set `BIBLE_CLI_HOME` while developing, or it's your own study you're
changing. Needs Node 22.13 or newer, for `node:sqlite`.

| | |
|---|---|
| `src/commands` | One file for each command. They print, and `--json` prints for a program |
| `src/screen` | The full-screen views: `reader.ts`, `listen.ts`, `chat.ts`, `models.ts`, and the canvas, keys and text field under them |
| `src/look` | Color, width (Hebrew, Greek and Chinese included), Markdown, reports, the logo |
| `src/sound` | Playing a recording with what the computer has for it (`afplay` on a Mac, PowerShell in Windows, or mpv, ffmpeg or mpg123), and starting one in the middle |
| `src/engine` | T3 Code's engine: starting it, its socket, talks, setting agents up |
| `src/public.ts` | Hands `word`, `xref` and the other study tools to the public package's `dist/cli.js`, when they're asked for through here (`bible help xref`) or this runs by itself |

There's no UI library. A view draws every cell of a `Canvas`, and only the cells
that changed are sent.

## Settings

| Variable | |
|---|---|
| `BIBLE_CLI_HOME` | Where the study, packs and engine are kept. `~/.bible-cli` |
| `BIBLE_CLI_GATEWAY_URL` | `https://my.biblecli.org` |
| `BIBLE_CLI_PACKS_URL` | Where packs are downloaded from |
| `BIBLE_CLI_THEME` | `light` or `dark`, when the terminal doesn't say |
| `BIBLE_CLI_RTL` | `terminal` when your terminal turns Hebrew round itself, `ours` when it doesn't |
| `BIBLE_CLI_PUBLIC` | The public command's `cli.js`, when it isn't found by itself |
| `BIBLE_CLI_DEBUG` | `1` shows where an error came from |
| `NO_COLOR` | No color |

## The engine

`bible ask` runs the agents you already have through T3 Code's open-source engine
(MIT), pinned in `package.json`. It's downloaded the first time you ask, runs in
the background, and stops ten minutes after the last window closes. How it's
kept apart from your own T3 Code, and what an agent may do, is in
[`docs/one-study.md`](../../docs/one-study.md).

There's no engine for Macs with an Intel processor. There, `bible agents connect`
puts the Bible in the agents you already use, or gives the address for an app.

## Your agents

`bible agents connect` (and the first `bible`) puts Bible CLI in Claude Code,
Codex, OpenCode, Gemini and Grok. It runs each one's own `mcp add` and sign-in
commands, listed in `src/commands/connect.ts`, and never writes in their
settings itself. Logged in, they get `my.biblecli.org/mcp`, with your study. Without
an account they get `mcp.biblecli.org/mcp`, the Bible and its tools.

To try that without touching your own, give each a folder of its own:
`CLAUDE_CONFIG_DIR`, `CODEX_HOME`, `GROK_HOME`, and `HOME` for the other two.
