![Bible CLI. Open the Word. Follow the light. The phone app is open to John 1, with verse 5 highlighted in gold, in front of the fan of 66 pages that is the logo.](docs/readme/hero.webp)

<p align="center">
  <a href="https://biblecli.org"><b>Website</b></a> &nbsp;·&nbsp;
  <a href="#get-it"><b>Get it</b></a> &nbsp;·&nbsp;
  <a href="#why-it-exists"><b>Why it exists</b></a> &nbsp;·&nbsp;
  <a href="#what-you-can-do"><b>What you can do</b></a> &nbsp;·&nbsp;
  <a href="#what-each-app-does"><b>What each app does</b></a> &nbsp;·&nbsp;
  <a href="#develop"><b>Develop</b></a>
</p>

<p align="center">
  <a href="#in-your-terminal"><img alt="Version on npm" src="https://img.shields.io/npm/v/@divine-creative-ministries/bible-cli?style=flat-square&label=npm&color=f4b13e&labelColor=12131c"></a>
  <a href="#connect-an-ai-app"><img alt="MCP server: 27 tools" src="https://img.shields.io/badge/MCP-27_tools-f4b13e?style=flat-square&labelColor=12131c"></a>
  <a href="LICENSE"><img alt="MIT license" src="https://img.shields.io/badge/license-MIT-f4b13e?style=flat-square&labelColor=12131c"></a>
</p>

**Read the Bible, hear it, and study it from the text itself.** Bible CLI is one Bible and one study, on your phone, your
watch, your computer, in a browser, in a terminal, and in the AI you already use. It's free, it has no ads, and it works
offline.

## Get it

- [**Open it in your browser.**](https://app.biblecli.org) There's nothing to install.
- [**Get the beta for iPhone, iPad and Apple Watch.**](https://biblecli.org/#get) Android is on its way.
- [**Download it for Mac, Windows or Linux.**](https://biblecli.org/#computer) The Bible, your study and your AI are in one window.
- [**Install the `bible` command.**](#in-your-terminal) It's one line in a terminal.
- [**Connect your AI app.**](#connect-an-ai-app) It gets 27 Bible tools, in Claude, ChatGPT, Cursor and others.

### In your terminal

On a Mac or Linux:

```sh
curl -fsSL https://biblecli.org/install.sh | sh
```

On Windows:

```powershell
powershell -c "irm https://biblecli.org/install.ps1 | iex"
```

Then open a new terminal window and type `bible`. Nothing has to be there first, and it never asks for a password. If you
have [Node](https://nodejs.org) 22.13 or newer, `npm install -g @divine-creative-ministries/bible-cli` works too.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/readme/terminal-still.webp">
  <img alt="A terminal. Typing bible shows the logo, a verse for today and where you stopped. Typing bible follow shepherd shows its 62 verses as bars from Genesis to Revelation, then the first, Genesis 48:15, and the last, Revelation 7:17: For the Lamb in the center of the throne will be their shepherd." src="docs/readme/terminal.webp">
</picture>

### Connect an AI app

Add this as a remote MCP server. It needs no account, API key or install:

```text
https://mcp.biblecli.org/mcp
```

Here are the steps for [Claude](apps/bible-cli/README.md#claude), [ChatGPT](apps/bible-cli/README.md#chatgpt),
[Cursor](apps/bible-cli/README.md#cursor) and [Grok Bot](apps/bible-cli/README.md#grok-bot). To let an agent use your own
notes too, connect it from the app, under Agents.

## Why it exists

Many people ask an AI about the Bible now. It answers from memory, and mostly repeats what others have said. It's easy to
read that way ourselves: a verse here, a comment there.

Bible CLI is for going back to the text. **Read the whole passage first. Notice what it says. Follow its words through the
rest of the Bible, and look for the verse that would prove you wrong.** Then say what the text says, and what's only your
view. An AI that uses it is taught to work the same way, and it shows you the verses, so you can check. Scholars' notes are
here, each with its scholar's name on it, and no answer rests on them.

The Greek and Hebrew, the maps and the word studies are for anybody, not only for people with a library or a degree. So
there's nothing behind a paywall. Divine Creative Ministries, a nonprofit, makes it, and gifts pay for it.

## What you can do

### Press play. Follow along.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="docs/readme/listen-still.webp">
  <img alt="John 1:4 and 5 on a gold page. Each word turns dark as the reader says it: In Him was life, and that life was the light of men. The Light shines in the darkness, and the darkness has not overcome it." src="docs/readme/listen.webp">
</picture>

The whole Bible is read aloud, and each word lights up as you hear it. Keep all of it on your phone or your watch, and
it plays with no connection.

### Go deeper than the English

![Three phones. A Greek word from John 1:5 opened under its verse, the verse's cross-references as threads over the fan, and a search for light with each book lit by how many of its verses have it.](docs/readme/word.webp)

Press a word for the Greek or Hebrew under it, what it means, and everywhere else it's used. Follow a verse to the
passages that take it up. Compare translations, or set the original under each line.

### See the world around it

![Three phones. A map of Paul's voyage to Rome with its 14 stops, Ruth's family as a small tree, and a photo of the Great Isaiah Scroll.](docs/readme/around.webp)

Maps, journeys, families, timelines, and things archaeologists have found, each beside the passage it belongs to.
Every fact names its source. <sub>Photo of the Great Isaiah Scroll: Ardon Bar Hama, public domain.</sub>

### Bring the AI you already use

![A question about John 1:5, three Bible commands the agent ran with what came back, and an answer built on those verses.](docs/readme/agents.webp)

Connect ChatGPT, Claude, Grok Bot or an agent on your own computer. It works from the text and shows you its verses. If
you let it, it can read your notes, answer the questions you leave, and save what it finds.

### Pick up where you stopped

![The foot of three screens, tied together with gold threads: a browser offering John 1:4, a phone offering John 1 from verse 4, and a terminal offering Romans 8:12 and John 1:4.](docs/readme/pickup.webp)

Stop reading or listening anywhere, and your other devices offer you the same place. Nothing moves or plays by itself.
[How it works](docs/one-study.md#picking-up-where-you-stopped)

### Keep your study yours

![Two copies of your study. The one for your own devices is locked before it leaves. If you log in, we keep a key to it too, unless you turn that off. The one for the AI you connect exists only if you say yes.](docs/readme/yours.webp)

You can read without an account or a connection, and what you write belongs to you. No AI can read it until you say yes.

## What each app does

![The same chapter, John 1, in a browser window, a terminal, a phone and a watch. The words light up as they're read aloud.](docs/readme/everywhere.webp)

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

Everything in each one, if you'd like the whole list:

<details>
<summary><b>iPhone and iPad</b></summary>
<br>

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

</details>

<details>
<summary><b>Apple Watch</b></summary>
<br>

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

</details>

<details>
<summary><b>Mac, Windows and Linux</b></summary>
<br>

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

</details>

<details>
<summary><b>Browser</b></summary>
<br>

Open [app.biblecli.org](https://app.biblecli.org) on a computer or a phone for the desktop app's own rooms, with
nothing to install. More details are in [the browser README](apps/web/README.md).

- **On a phone** it has tabs at the foot of the page, like the phone app.
- **Offline** once you have visited it. The app opens without a connection, and Bibles are kept in the browser as you
  use them. Your study is kept in the browser's own private storage.
- **Asking** hands the passage to your AI's own app, since no agent can run inside a browser.

</details>

<details>
<summary><b>Terminal</b></summary>
<br>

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

</details>

<details>
<summary><b>Your AI app</b></summary>
<br>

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

</details>

<details>
<summary><b>Your study, on all of them</b></summary>
<br>

Everything you write is on your own device first. Nobody has to log in.

- **A private account** keeps a copy of it, even if you never log in. The copy is locked on your device before it leaves,
  and you can turn it off.
- **Log in** with Apple, Google or an emailed code, and the same study is on every device you log in on. So is the
  place where you stopped reading or listening.
- **The key to it** has a copy on our server once you log in, so that logging in is all it takes. You can turn that
  off too, and then only your own devices can open it.

</details>

## How it's built

![The apps are the phone, desktop, browser and terminal. All four share the Bible, your study and your account. On the internet there are my.biblecli.org, mcp.biblecli.org, and the packs and audio.](docs/readme/parts.webp)

The apps, the server and the Bible data are all built from this repository.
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

It needs Node 24 or newer.

```bash
npm run all:install                     # every package, and the Bible files
npm run all:check                       # typecheck and test it all
npm run dev -w @bible-cli/web           # the web app
npm run build -w @bible-cli/terminal    # the bible command
npm run simulator -w @bible-cli/mobile  # the phone app, on the iPhone simulator you have open
```

[CONTRIBUTING.md](CONTRIBUTING.md) has the rest: what each app needs, where the Bible files come from, and what we ask of a
change.

**Found something wrong, or have an idea?** [Open an issue](https://github.com/Divine-Creative-Ministries/bible-cli/issues).
For a security problem, [tell us privately](SECURITY.md). If you need help with an app, start at
[biblecli.org/support](https://biblecli.org/support).

## License

The software and documentation here are under the [MIT License](./LICENSE). We want people to build on this work, so you're welcome to fork, change, self-host, and share the code.

MIT doesn't cover the Bible CLI name, wordmark, logos, icons, or branding, which belong to Divine Creative Ministries. Public forks, apps, store listings, websites, packages, or servers need their own name, logo, icons, splash screens, and artwork, and must clearly say they're unofficial. See [TRADEMARK.md](./TRADEMARK.md).

Some folders have terms of their own:

- `packages/dictionary`, `packages/senses` and `packages/study-notes`: CC BY-SA 4.0, each with its own `LICENSE`.
- `packages/finds` and `packages/facts`: the code is MIT. The photos and data keep the licenses named in [the finds' README](packages/finds/README.md) and [the facts' README](packages/facts/tools/README.md).

The Bible texts and other data are listed at [biblecli.org/attributions](https://biblecli.org/attributions). Other companies' logos and the other fonts belong to their owners, and so do T3 Code's name and logo (T3 Tools Inc.).
