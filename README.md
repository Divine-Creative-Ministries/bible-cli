![Bible CLI. Open the Word. Follow the light. The phone app is open to John 1, with verse 5 highlighted in gold, in front of the fan of 66 pages that is the logo.](docs/readme/hero.webp)

<p align="center">
  <a href="https://biblecli.org/#get"><img alt="iPhone and Apple Watch: in beta" src="https://img.shields.io/badge/iPhone_%26_Watch-beta-f4b13e?style=flat-square&labelColor=12131c"></a>
  <a href="https://app.biblecli.org"><img alt="Browser: open it" src="https://img.shields.io/badge/Browser-open_it-f4b13e?style=flat-square&labelColor=12131c"></a>
  <a href="https://biblecli.org/#computer"><img alt="Mac, Windows and Linux: download it" src="https://img.shields.io/badge/Mac%2C_Windows_%26_Linux-download-f4b13e?style=flat-square&labelColor=12131c"></a>
  <a href="#in-your-terminal"><img alt="Version on npm" src="https://img.shields.io/npm/v/@divine-creative-ministries/bible-cli?style=flat-square&label=Terminal&color=f4b13e&labelColor=12131c"></a>
  <a href="#connect-an-ai-app"><img alt="MCP server: 27 tools" src="https://img.shields.io/badge/MCP-27_tools-f4b13e?style=flat-square&labelColor=12131c"></a>
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-f3ecdd?style=flat-square&labelColor=12131c"></a>
</p>

<p align="center">
  <a href="https://biblecli.org"><b>Website</b></a> &nbsp;·&nbsp;
  <a href="https://app.biblecli.org"><b>Read in your browser</b></a> &nbsp;·&nbsp;
  <a href="https://biblecli.org/#get"><b>Get the beta</b></a> &nbsp;·&nbsp;
  <a href="#in-your-terminal"><b>Terminal</b></a> &nbsp;·&nbsp;
  <a href="#connect-an-ai-app"><b>Connect an AI</b></a> &nbsp;·&nbsp;
  <a href="#what-each-app-does"><b>What each app does</b></a> &nbsp;·&nbsp;
  <a href="#develop"><b>Develop</b></a>
</p>

Bible CLI is for reading the Bible, hearing it, and studying it from the text itself. It's free, it has no ads, and it
works offline. Divine Creative Ministries makes it, and the apps, the server and the Bible data are all built from this
repository.

## Why it exists

Many people ask an AI about the Bible now. It answers from memory, and mostly repeats what others have said. It's easy to
read that way ourselves: a verse here, a comment there.

Bible CLI is for going back to the text. Read the whole passage first. Notice what it says. Follow its words through the
rest of the Bible, and look for the verse that would prove you wrong. Then say what the text says, and what's only your
view. An AI that uses it has to work the same way, and it shows you the verses, so you can check.

What you find should come from the Bible itself. Scholars' notes are here, each with its scholar's name on it, and no
answer rests on them.

The Greek and Hebrew, the maps and the word studies are for anybody, not only for people with a library or a degree. So
it's free, with no ads and nothing behind a paywall. Divine Creative Ministries, a nonprofit, makes it, and gifts pay for
it. You can read without an account or a connection, and what you write belongs to you.

It comes as several apps because people read in different places: on a phone, out on a walk, at a desk, in a terminal, or
beside the AI they already use. It's one Bible and one study in all of them.

![The same chapter, John 1, in a browser window, a terminal, a phone and a watch. The words light up as they're read aloud.](docs/readme/everywhere.webp)

| Where | What it is | |
|---|---|---|
| **Phone and watch** | In beta on iPhone and Apple Watch. Android is on its way | [Get the beta](https://biblecli.org/#get) |
| **Browser** | Nothing to install | [app.biblecli.org](https://app.biblecli.org) |
| **Mac, Windows and Linux** | The Bible, your study and your AI in one window | [Download it](https://biblecli.org/#computer) |
| **Terminal** | The `bible` command | [Install it](#in-your-terminal) |
| **Your AI app** | 27 Bible tools for Claude, ChatGPT, Cursor and others. No account | [Connect it](#connect-an-ai-app) |

## In your terminal

On a Mac or Linux:

```sh
curl -fsSL https://biblecli.org/install.sh | sh
```

On Windows:

```powershell
powershell -c "irm https://biblecli.org/install.ps1 | iex"
```

Nothing has to be there first, and it never asks for a password. If you have [Node](https://nodejs.org) 22.13 or newer
and would rather use npm: `npm install -g @divine-creative-ministries/bible-cli`.

Then open a new terminal window, and type `bible`. The first time, it shows you around: more Bibles to read offline, your study, and the Bible in the agents you already
have (Claude Code, Codex, OpenCode, Gemini CLI and Grok). The 37 study tools are in the same command. What they can find,
and how the data is made, is in [the command's own README](apps/bible-cli/README.md).

## Connect an AI app

Add this as a remote MCP server. It needs no account, API key or install:

```text
https://mcp.biblecli.org/mcp
```

Here are the steps for [Claude](apps/bible-cli/README.md#claude), [ChatGPT](apps/bible-cli/README.md#chatgpt),
[Cursor](apps/bible-cli/README.md#cursor) and [Grok Bot](apps/bible-cli/README.md#grok-bot). To let an agent use your own
notes too, connect it from the app, under Agents.

## Press play. Follow along.

![John 1:4 and 5 on a gold page. Each word turns dark as the reader says it: In Him was life, and that life was the light of men. The Light shines in the darkness, and the darkness has not overcome it.](docs/readme/listen.webp)

The whole Bible is read aloud, and each word lights up as you hear it. Keep all of it on your phone or your watch, and
it plays with no connection.

## Pick up where you stopped

![The foot of three screens, tied together with gold threads: a browser offering John 1:4, a phone offering John 1 from verse 4, and a terminal offering Romans 8:12 and John 1:4.](docs/readme/pickup.webp)

Stop reading or listening anywhere, and your other devices offer you the same place. Nothing moves or plays by itself.
[How it works](docs/one-study.md#picking-up-where-you-stopped)

## Go deeper than the English

![Three phones. A Greek word from John 1:5 opened under its verse, the verse's cross-references as threads over the fan, and a search for light with each book lit by how many of its verses have it.](docs/readme/word.webp)

- **Press a word** for the Greek or Hebrew under it, what it means, and everywhere else it's used.
- **Follow a verse** to the passages that take it up.
- **Compare** translations side by side, or set the original under each line.

## See the world around it

![Three phones. A map of Paul's voyage to Rome with its 14 stops, Ruth's family as a small tree, and a photo of the Great Isaiah Scroll.](docs/readme/around.webp)

Maps, journeys, families, timelines, and things archaeologists have found, each beside the passage it belongs to.
Every fact names its source.

<sub>Photo of the Great Isaiah Scroll: Ardon Bar Hama, public domain.</sub>

## Bring the AI you already use

![A question about John 1:5, three Bible commands the agent ran with what came back, and an answer built on those verses.](docs/readme/agents.webp)

Connect ChatGPT, Claude, Grok Bot or an agent on your own computer. It works from the text and shows you its verses, so
you can check them. If you let it, it can read your notes, answer the questions you leave, and save what it finds.

## Your study is yours

![Two copies of your study. The one for your own devices is locked before it leaves. If you log in, we keep a key to it too, unless you turn that off. The one for the AI you connect exists only if you say yes.](docs/readme/yours.webp)

## What each app does

They share one Bible and one study, so most of this is the same wherever you are. ● means yes.

| | Phone | Watch | Desktop | Browser | Terminal |
|---|---|---|---|---|---|
| Read | ● | ● along with what you hear | ● | ● | ● |
| Listen, with the words lit | ● | ● | ● | ● | ● |
| Greek and Hebrew | ● | – | ● | ● | ● |
| Search by words or meaning | ● | – | ● | ● | ● |
| Maps, people, timelines, finds | ● | – | ● | ● | – |
| Notes and highlights | ● | Speak them | ● | ● | ● |
| Prayers | ● | ● | ● | ● | ● |
| Plans | ● | Today's reading | ● | ● | ● |
| Ask an AI | Sends it to your AI's app | – | In the same window | Sends it to your AI's app | In the terminal |
| Works offline | ● | ● once downloaded | ● | ● once visited | ● |
| Out now | Beta | Beta | ● | ● | ● |

### Phone and tablet

The iPhone and iPad app is in beta through TestFlight. Android is built from the same code and is not out yet.

- **Read** in four free translations (the same four in every app): Berean Standard Bible to start, plus King James
  Version, World English Bible and American Standard Version. Flip page by page or scroll, put two versions on one
  page, or set interlinear Greek or Hebrew under every verse in original or English order. Turn verse numbers,
  headings and one verse per line on or off, and pick your typeface, size and light, sepia or dark look.
- **Listen** to the whole Bible read aloud in a full-screen player with each word lit as it is said: the Berean
  Standard Bible read by Barry Hays, and the King James Version by "David", who is most likely a computer's voice.
  Change the speed, set a sleep timer, or download the whole Bible to hear offline.
- **Find** a passage by a word, a reference, or however you remember it with search by meaning on the phone itself.
  Point the camera at a page of a printed English Bible to open the same page, or look up Greek and Hebrew words by
  their English.
- **Study** a verse by holding any word for the Greek or Hebrew behind the English: how it sounds, its form, its
  meaning, where else it is used, and the Septuagint (the Greek Old Testament) too. Check cross-references, compare
  versions and make posters to share.
- **Look around** a passage (in the desktop app and the browser too): 3,079 people and 1,225 places with what is known
  about them, family trees, maps, timelines and 5 journeys on a map (Egypt to the Jordan, Paul's three journeys and
  his voyage to Rome). There are 46 finds by archaeologists with photos, a Bible dictionary, and study notes from
  Tyndale House, labelled as theirs.
- **Write** notes with headings, lists and bold text, kept in folders alongside sermon notes and questions to come
  back to. Highlight in five colors that you name, talk and the phone writes it down without sending it anywhere, or
  scan handwriting into text. Track prayers with the days you prayed and how they were answered, and recover items
  from recently deleted for 30 days.
- **Plans** count what you have read, not days you missed. Pick from seven ready ones (John in three weeks, The Psalms
  in a month, The Gospels in a month, Proverbs in a month, The New Testament in three months, The Bible in a year, and
  M'Cheyne's Bible in a year), make your own, or use one an AI makes for you.
- **On your phone's own screens:** seven widgets (your place, a verse for today, today's reading, your highlights,
  your year in the Bible, agents at work, and one you make yourself or ask your AI to make), a daily verse
  notification and reminders to pray.
- **Share** a note, report, plan or question by a link that only people who have it can open.
- **Back up** everything to one file, and restore it whenever you need.

### Apple Watch

The Apple Watch app is in beta with the iPhone app. It plays chapters on your watch and sends spoken notes back to
your phone.

- **Listen** to any chapter and read along with the words lit. Turn the crown for volume while it plays or to scroll
  when it is paused, and set the speed or a sleep timer.
- **Download** the whole Bible to the watch so it plays without the iPhone.
- **Speak** a note or a prayer and it turns into words on the iPhone. You can also mark the days you prayed.
- **See** today's verse and today's reading. There are four things for the watch face: record a note, keep listening,
  today's reading and light for today.
- **Ask Siri:** "Keep listening in Bible CLI", "Listen to John in Bible CLI", "Highlight that in Bible CLI" and
  "Record a note in Bible CLI".

### Mac, Windows and Linux

The desktop app puts the Bible on one side of a single window and a talk with your AI on the other, on Mac (Apple
silicon and Intel), Windows and Linux (`.deb` and AppImage). Download it at
[biblecli.org/#computer](https://biblecli.org/#computer) or see [the desktop README](apps/desktop/README.md).

- **Your agents** run on your computer, with your own sign-in: Claude Code, Codex, Antigravity, OpenCode, Cursor, Grok
  Build and more. If you have none, the app helps you set one up.
- **Pick verses** and ask about them. The agent looks things up with the Bible tools, its steps can be seen, and every
  verse it names opens beside the talk.
- **Everything from the phone's reading and study** is here too: interlinear, two versions side by side, listening
  with lit words, people, places, maps, journeys, timelines, finds, a Bible dictionary and study notes, and your own
  notes with recordings, questions, prayers, plans, reports, posters and highlights.
- **Offline** from the first start. Every Bible comes with the app, and only asking an AI needs a connection.
- **New versions** put themselves in place on a Mac. On Windows and Linux, the app says when there is one.
- **Opening it the first time:** Apple has checked the Mac app. The Windows one isn't signed yet, so Windows warns you
  first: choose **More info**, then **Run anyway**.
- **What it's built on:** An unofficial fork based on the T3 Code source code. T3 Tools doesn't make, endorse or
  support it.

### Browser

Open [app.biblecli.org](https://app.biblecli.org) on a computer or a phone for the desktop app's own rooms, with
nothing to install. More details are in [the browser README](apps/web/README.md).

- **On a phone** it has tabs at the foot of the page, like the phone app.
- **Offline** once you have visited it. The app opens without a connection, and Bibles are kept in the browser as you
  use them. Your study is kept in the browser's own private storage.
- **Asking** hands the passage to your AI's own app, since no agent can run inside a browser.

### Terminal

The `bible` command runs on Mac, Windows and Linux with Node 22.13 or newer (the study tools alone run on Node 20).
See [the terminal README](apps/terminal/README.md) and [the study tools README](apps/bible-cli/README.md).

```sh
bible                               # today's verse, where you stopped, your plan
bible open John 15                  # read full screen with Greek or Hebrew beside it
bible listen                        # hear it with each word lit
bible follow light                  # one word through the whole Bible, book by book
bible ask "…" --on "John 15:4"      # ask an agent on your computer
```

- **The first time,** `bible` shows you around.
- **Your study** is right there: read, write and change notes, prayers, highlights, questions, plans and reports. Run
  `bible login` to bring the same study as on the phone.
- **37 study tools** cover the text, the Greek and Hebrew, the connections between passages, and the data itself. They
  print plain text, or JSON for a program.
- **Connect agents** with `bible agents connect` to put the Bible in Claude Code, Codex, OpenCode, Gemini CLI and
  Grok.

### Your AI app

Connect the Bible to Claude, ChatGPT, Cursor, Grok Bot or anything else that speaks MCP. Use the open server for the
Bible alone, or your own address if you want an agent to work with your study.

- **Open server** at `https://mcp.biblecli.org/mcp` gives 27 read-only Bible tools, with no account and no key.
- **Your address** at `https://my.biblecli.org/mcp` has the same Bible tools, and 54 more for showing what it found
  and for working with your study. With your yes, an agent can read the notes you have not hidden, and save notes,
  reports, reading plans and answers to your questions. It can also highlight and make widgets.
- **Cards in the chat** show verses, maps, family trees, timelines and word studies in any AI app that can show them.
- **You decide** what each agent can do: full access, ask me first, or read only. No agent can read what you wrote
  until you say yes, and you can take that back.
- **Every change** has the agent's name on it and can be undone for 30 days. Each agent is capped at 100 saves a day,
  unless you take the limit off.

### Your study, on all of them

Everything you write is on your own device first. Nobody has to log in.

- **A private account** keeps a copy of it, even if you never log in. The copy is locked on your device before it leaves,
  and you can turn it off.
- **Log in** with Apple, Google or an emailed code, and the same study is on every device you log in on. So is the
  place where you stopped reading or listening.
- **The key to it** has a copy on our server once you log in, so that logging in is all it takes. You can turn that
  off too, and then only your own devices can open it.

## How it's built

![The apps are the phone, desktop, browser and terminal. All four share the Bible, your study and your account. On the internet there are my.biblecli.org, mcp.biblecli.org, and the packs and audio.](docs/readme/parts.webp)

[One study, everywhere](docs/one-study.md) explains the whole design, and the
[product spec](apps/bible-cli/docs/mobile-app-plan.md) says why each part is there.

<details>
<summary><b>Every folder, and what's in it</b></summary>
<br>

| Path | What |
|---|---|
| `apps/mobile` | Expo (SDK 58, Expo Router) app: offline reader, Greek & Hebrew, journal |
| `apps/gateway` | Cloudflare Worker: one MCP server for ChatGPT / Claude / Grok Bot (OAuth 2.1 + personal access tokens), forwards the Scripture tools |
| `apps/files` | Cloudflare Worker: `audio.biblecli.org` and `packs.biblecli.org`, our addresses for the recordings and Bible packs, kept in Cloudflare R2 |
| `apps/terminal` | What `bible` opens: the reader, your study, and asking any agent on the computer. See its [README](apps/terminal/README.md) |
| `apps/desktop` | The app for Mac, Windows and Linux: T3 Code's desktop app at a pinned version, with our reader, study and look laid over it. See its [README](apps/desktop/README.md) |
| `apps/web` | The app in a browser: the desktop app's pages, with the Bible and your study kept in the browser. See its [README](apps/web/README.md) |
| `apps/bible-cli` | `@divine-creative-ministries/bible-cli` on npm: the study tools, the Scripture MCP server at `mcp.biblecli.org`, and the pipeline that builds the Bible data. See its [README](apps/bible-cli/README.md) |
| `packages/agents` | Asking the agents on a computer, through T3 Code's engine. Used by the terminal and the desktop app |
| `packages/api-schema` | Sync records + MCP user-tool schemas/annotations shared by app and gateway |
| `packages/study` | Your study on each of your devices: the local database, and the locked sync between them. Used by the phone, the terminal, the desktop app and the web app |
| `packages/account` | An account on a computer or in a browser: signing in by code, devices, agents, keeping in step. Used by the terminal, the desktop app and the web app |
| `packages/asks` | What the desktop app's pages can ask for, by name. Used by the desktop app and the web app |
| `packages/scripture` | The Bible from the packs: passages, search, Greek and Hebrew, links, today's verse. Used by the phone and the computers |
| `packages/report-view` | Study reports as a page, for chats that can show one |
| `packages/open-light` | The fan, thread and icon drawings, shared by the apps and the phone's widgets |
| `packages/bible-core` | The canon, the reference parser, plan units and parsing labels. A copy of `apps/bible-cli/packages/bible-core`: change it there, then `npm run sync:bible-core` |

</details>

## Develop

```bash
npm run all:install                          # every package, and the Bible files
npm run all:check                            # typecheck and test it all
npm run build -w @bible-cli/terminal         # then BIBLE_CLI_HOME=/tmp/bible node apps/terminal/dist/bible.mjs
npm run dev -w @bible-cli/web                # the web app
npm run packs:serve -w @bible-cli/mobile     # the Bibles people download, for the phone app, on :8790
npm run start -w @bible-cli/mobile           # Metro; open in Expo Go (SDK 58)
```

It needs Node 24 or newer. The Bible files are too big for git, so `npm run packs` gets the published ones
and checks them: what the apps come with, or every one with `-- all`, which is what `all:install` does.
To build them from their sources instead, see `apps/bible-cli/pipeline` and `packages/scripture/tools`.

The BSB, search by meaning, [word studies](packages/scripture/tools/words/README.md) and the
[Septuagint](packages/scripture/tools/septuagint/README.md) come with the app; KJV, WEB, ASV, cross-references
and the Greek & Hebrew pack download on demand (dev: from the local pack server).
Release builds get them, and the recordings, from `packs.biblecli.org` and
`audio.biblecli.org` ([`apps/files`](apps/files/README.md)). To use another place, set
`EXPO_PUBLIC_PACKS_BASE_URL` or `EXPO_PUBLIC_AUDIO_BASE_URL` to an `https` address.

`npm test -w @bible-cli/mobile` runs the app's data tests (search,
cross-references, backup and restore). Most make their own small database; the
ones that hold the recordings against the words on the page read the Bible files.

Expo Go shows its own icon and splash. To see the app's, make a build from
`apps/mobile`: `npx expo run:ios --device` (Xcode 26.4 or newer) or
`npx expo run:android --device`.

Design: the app wears the **Open Light** brand. Interaction patterns follow
familiar Bible-reader conventions, and colors, type and spacing live in
`apps/mobile/src/theme/tokens.ts`. See `docs/design-direction.md`.

The pictures on this page are drawn from the apps and from real counts: see [`tools/readme`](tools/readme/README.md).

`apps/bible-cli` has its own lockfile and isn't an npm workspace, because it's what npm publishes. How it's released, and the
rules for its data, are in its [CLAUDE.md](apps/bible-cli/CLAUDE.md).

## What isn't here

- **The website**, biblecli.org. It isn't open source.
- **T3 Code**, which the desktop app is built on. `apps/desktop` fetches it at a pinned version, so
  it can follow the original.
- **The brand library** (`logo-graphic-library`), which other projects use too.
- **The launch video**, which is 13 GB of footage and renders.

## License

The software and documentation here are under the [MIT License](./LICENSE). We want people to build on this work, so you're welcome to fork, change, self-host, and share the code.

MIT doesn't cover the Bible CLI name, wordmark, logos, icons, or branding, which belong to Divine Creative Ministries. Public forks, apps, store listings, websites, packages, or servers need their own name, logo, icons, splash screens, and artwork, and must clearly say they're unofficial. See [TRADEMARK.md](./TRADEMARK.md).

Some folders have terms of their own:

- `packages/dictionary`, `packages/senses` and `packages/study-notes`: CC BY-SA 4.0, each with its own `LICENSE`.
- `packages/finds` and `packages/facts`: the code is MIT. The photos and data keep the licenses named in [the finds' README](packages/finds/README.md) and [the facts' README](packages/facts/tools/README.md).

The Bible texts and other data are listed at [biblecli.org/attributions](https://biblecli.org/attributions). Other companies' logos and the other fonts belong to their owners, and so do T3 Code's name and logo (T3 Tools Inc.).
