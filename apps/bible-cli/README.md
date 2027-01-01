![Bible CLI. Study the Bible from the text itself. A terminal runs bible passage "John 1:5" in front of the fan of 66 pages that is the logo.](docs/readme/hero.webp)

<p align="center">
  <a href="https://www.npmjs.com/package/@divine-creative-ministries/bible-cli"><img alt="Version on npm" src="https://img.shields.io/npm/v/@divine-creative-ministries/bible-cli?style=flat-square&label=npm&color=f4b13e&labelColor=12131c"></a>
  <a href="https://github.com/Divine-Creative-Ministries/bible-cli/actions/workflows/ci.yml"><img alt="Tests" src="https://img.shields.io/github/actions/workflow/status/Divine-Creative-Ministries/bible-cli/ci.yml?branch=main&style=flat-square&label=tests&color=f4b13e&labelColor=12131c"></a>
  <a href="#connect-an-ai-app"><img alt="MCP server: 27 tools" src="https://img.shields.io/badge/MCP-27_tools-f4b13e?style=flat-square&labelColor=12131c"></a>
  <img alt="Works offline" src="https://img.shields.io/badge/works-offline-f3ecdd?style=flat-square&labelColor=12131c">
  <a href="LICENSE"><img alt="Code license: MIT" src="https://img.shields.io/badge/code-MIT-f3ecdd?style=flat-square&labelColor=12131c"></a>
</p>

<p align="center">
  <a href="#start-in-a-minute"><b>Start</b></a> &nbsp;·&nbsp;
  <a href="#read-listen-and-ask"><b>Read</b></a> &nbsp;·&nbsp;
  <a href="#what-you-can-ask"><b>What you can ask</b></a> &nbsp;·&nbsp;
  <a href="#connect-an-ai-app"><b>Connect an AI</b></a> &nbsp;·&nbsp;
  <a href="#commands"><b>Commands</b></a> &nbsp;·&nbsp;
  <a href="#the-data"><b>The data</b></a> &nbsp;·&nbsp;
  <a href="https://biblecli.org"><b>Website</b></a>
</p>

AI models know the Bible roughly, from memory, along with whatever people have said about it. Bible CLI gives them the
text instead: every Hebrew and Greek word, what each clause says and who it's about, and the places that echo each other.
An agent can read first, look closely, and show you the verse behind everything it says.

You can use it by hand too. It's one command, `bible`, and it works offline.

## Start in a minute

![One tool, three doors. In your terminal, bible passage "John 1:5". For agents on your computer, bible mcp. For any AI app, https://mcp.biblecli.org/mcp, with nothing to install and no account.](docs/readme/doors.webp)

**In an AI app**, add this as a remote MCP server. It needs no account, API key or install:

```text
https://mcp.biblecli.org/mcp
```

Here are the steps for [Claude](#claude), [ChatGPT](#chatgpt), [Cursor](#cursor) and [Grok Bot](#grok-bot).

**In a terminal**, on a Mac or Linux:

```sh
curl -fsSL https://biblecli.org/install.sh | sh
```

On Windows:

```powershell
powershell -c "irm https://biblecli.org/install.ps1 | iex"
```

Then open a new terminal window, and type `bible`. Nothing has to be there first: it brings a copy of Node that only it
uses, and never asks for a password. The same line gets you the newest version later, and
[the scripts](https://github.com/Divine-Creative-Ministries/bible-cli/tree/main/apps/bible-cli/install) say how to take
it away. If you have [Node](https://nodejs.org) 22.13 or newer and would rather use npm:

```sh
npm install -g @divine-creative-ministries/bible-cli
```

The first time, `bible` shows you around. It can download more Bibles to read offline, open your study, and put the Bible
in the agents you already have: Claude Code, Codex, OpenCode, Gemini CLI and Grok. After that it opens where you
stopped. [Read, listen and ask](#read-listen-and-ask) has the rest.

The study tools are in the same command, and they run on Node 20 too:

```sh
bible passage "John 3:16"
```

Their databases download by themselves the first time (about 90 MB, checked against their checksums), and after that
nothing needs a connection. Two more are there when you want them:

```sh
bible db download-syntax    # who does what to whom
bible db download-lxx       # the Greek Old Testament, and what the New Testament takes from it
```

To try them without installing anything, run `npx @divine-creative-ministries/bible-cli passage "John 3:16"`. To choose
when to download, set `BIBLE_CLI_NO_AUTO_DOWNLOAD=1` and use `bible db download`.

**For a coding agent** (Claude Code, Codex, opencode, or anything with a shell), add the study method to your project:

```sh
bible agent-setup claude          # this project: .claude/skills/bible-study/SKILL.md
bible agent-setup claude --user   # every session on this machine: ~/.claude/skills/
bible agent-setup generic         # appends a section to AGENTS.md (codex, opencode, …)
```

## Read, listen and ask

```sh
bible open John 15          # read, full screen, with the Greek beside it
bible listen                # hear it read, with each word lit as it's said
bible follow light          # one word through the whole Bible
bible notes add "It was night." --on "John 13:30"
bible ask "Why does John say it was night?" --on "John 13:30"
```

`bible ask` uses an agent you already have on your computer, with its own account and models. It can look up everything
below while it answers. Your notes and highlights stay on your computer. If you'd like the same study on your phone and
in the browser, `bible login` does that. `bible help` has every command.

## What you can ask

### Who does what

![Where does God remember? bible syntax --subject H430 --verb H2142 finds 23 clauses, and only 4 of them write the word God: Genesis 5, Exodus 2, Leviticus 4, Nehemiah 6, Psalms 4, Hosea 2.](docs/readme/remembers.webp)

A word search for “God remembered” misses most of these, because the verse often says only “I” or “He.” `bible syntax`
searches the clauses, and knows who each verb and pronoun is about. It needs `bible db download-syntax`.

### Where a word falls

![Covenant on the fan of 66 books. The Hebrew word comes 284 times, most in Genesis and Deuteronomy with 27 each, then Jeremiah 24, Joshua 22, Psalms 21, Ezekiel 18 and 2 Chronicles 17. The Greek word comes 33 times, 17 of them in Hebrews.](docs/readme/covenant.webp)

```sh
bible freq --strongs H1285 --by-book     # the Hebrew word
bible freq --strongs G1242 --by-book     # the Greek one
```

### What the New Testament is hearing

![1,107 gold threads over the fan of 66 books. Each one joins a New Testament verse to an Old Testament verse that shares five Greek words or more in a row with it.](docs/readme/threads.webp)

The links are worked out from the Greek: the New Testament's words beside the Greek Old Testament's. These are only the
strongest ones, five words or more in a row, with chance matches left out. They need `bible db download-lxx`.

```sh
bible quotes "Heb 10:5-7"         # what these verses take up
bible before "John 1:5"           # what a reader has already heard on the way here
bible parallels "2 Kings 18:13"   # the same story told elsewhere
```

### And word by word

```sh
bible interlinear "John 1:5"      # every word: the Greek, its form, its meaning, and who "it" is
bible word G2638                  # what a word means, and how it's used
bible compare "John 1:5" -t all   # where the translations differ
bible variants "John 1:18"        # where the Greek editions differ
```

## The study method

![Five steps. Read the whole passage first, and what's around it. Notice: write down what it says before asking anybody. Follow every other place its words come up, earlier ones first. Test: look for the verse that would prove you wrong. Tell: say what the text says, and what's only your view.](docs/readme/method.webp)

The study method comes with the tool, as a skill for coding agents and as instructions from the MCP server. It keeps
three things apart: what the text says, what was counted, and what somebody concludes. Commentary is other people's
reading, so it's named as that and never leaned on. The whole method is in [docs/METHODOLOGY.md](docs/METHODOLOGY.md).

## What's inside

![443,074 words, each one taken apart: 300,602 Hebrew, 4,826 Aramaic and 137,646 Greek. Also 344,799 cross-references, 145,959 clauses, 26,125 places with the same wording, 4,269 people and places, 23,692 dictionary entries, and 4 open English translations.](docs/readme/inside.webp)

Everything is free to share, and everything names its source. [The data](#the-data) has the whole list.

## Connect an AI app

The hosted server needs no account, API key, or install. Add
`https://mcp.biblecli.org/mcp` to your client as a remote MCP server, using the
steps below. Menu labels and availability depend on your client's plan and on
any workspace policy your admin has set.

The hosted server provides 27 read-only tools. The `sql` and `study_*` tools are
available only from the [local MCP server](#local-mcp-server).

### Cursor

**Plugin:** this repository contains a Cursor plugin, with the MCP server and the
`bible-study` skill. Once it is listed in the
[Cursor Marketplace](https://cursor.com/marketplace), open **Customize** in the
sidebar, find Bible CLI, select **Install**, and choose a project or user scope.

To use the plugin before then, copy it into Cursor's local plugin folder, run
**Developer: Reload Window**, and confirm it appears under **Customize**:

```sh
git clone --depth 1 https://github.com/Divine-Creative-Ministries/bible-cli /tmp/bible-cli
cp -R /tmp/bible-cli/apps/bible-cli/plugins/bible-cli ~/.cursor/plugins/local/bible-cli
```

On Enterprise plans, the **Allow Local Plugin Imports** setting must be on, and
it is off by default.

**Manual setup:** to add only the MCP server, put this in `.cursor/mcp.json` in a
project, or in `~/.cursor/mcp.json` for all projects:

```json
{
  "mcpServers": {
    "bible-cli": {
      "url": "https://mcp.biblecli.org/mcp"
    }
  }
}
```

### Grok Bot

If Bible CLI is listed under **Connect apps**, add it there. Otherwise ask a Bot
in chat:

> Add this MCP server: https://mcp.biblecli.org/mcp

Grok Bot can add an MCP server that isn't in its catalog by URL. Once the server
is added, type `@` in chat to attach it to a task. A team's connector policy
applies, so a blocked server shows **Disabled by team admin**.

### Claude

**Claude Code plugin:** this adds the MCP server and the `bible-study` skill. In a
Claude Code session, run:

```text
/plugin marketplace add Divine-Creative-Ministries/bible-cli
/plugin install bible-cli@bible-cli
```

The second command opens the plugin's details. Choose a scope there to finish.

**Claude Code, MCP server only:**

```sh
claude mcp add --transport http bible-cli https://mcp.biblecli.org/mcp
```

**Claude apps (custom connector):** on Free, Pro, Max, and Ultra plans:

1. Go to **Customize > Connectors**.
2. Select **Add custom connector**. If you see **+ Add** first, select it, then
   **Add custom connector**.
3. Enter a name, such as Bible CLI, and `https://mcp.biblecli.org/mcp` as the
   server URL.
4. If asked about authentication, choose **No sign-in**.
5. Select **Add**.

The Free plan allows one custom connector. On Team and Enterprise plans, an Owner
adds the connector under **Organization settings > Connectors** by selecting
**Add**, then **Custom**, then **Web** if asked for a connector type. Members then
select **Connect** under **Customize > Connectors**.

To turn the connector on or off in a chat, select **+**, then **Connectors**.

### ChatGPT

On ChatGPT on the web:

1. Go to [ChatGPT Plugins](https://chatgpt.com/plugins).
2. Select the plus button, then **Add custom MCP server**.
3. Enter a name, such as Bible CLI.
4. Under **Connection**, enter `https://mcp.biblecli.org/mcp` as the server URL.
5. Choose **No authentication**.
6. Review the risk warning and select **I understand and want to continue**.
7. Select **Create as a plugin**.
8. Install the plugin and start a new conversation.
9. Type `@` in the prompt box and select the plugin.

Account and workspace policies decide who can add custom MCP servers, so this
option may not appear on every account.

### Local MCP server

As an alternative to the hosted server, `bible mcp` runs on your own machine over
stdio. It adds the `sql` tool and the `study_*` reading-session tools, for 37
tools in all, and those session tools write to local files. It needs the
[npm package](#start-in-a-minute), and it downloads its databases from this repository's
GitHub releases on first use. It isn't part of the plugin, which is remote-only.
`bible mcp --http` serves the read-only tools over Streamable HTTP instead.

## Commands

Every command takes `--json`, understands loose references (`jn 3 16`, `1jn2:5`, `Gen 1:1-2:3`), can be kept to part of
the Bible (`--book Isaiah`, `--book Gen-Deu`, `--book ot`), and helps when you mistype
(`Unknown book 'Pslams'. Did you mean: Psalms…`).

<details>
<summary><b>All 37 commands</b></summary>
<br>

<!-- commands:start -->
| Command | What it does |
|---|---|
| `passage <ref>` | Read a passage, or several. |
| `read <scope>` | Read the text sequentially, paged into context-sized chunks — study by reading, not just querying. |
| `outline <book>` | The shape of a whole book in one call: every chapter with its opening words, size, and most distinctive vocabulary. |
| `study [command]` | Inductive reading sessions: a durable cursor over a scope plus a verse-anchored notebook — read, observe, record; search follows observation. Start with: bible study start Genesis |
| `search <query>` | Full-text search. |
| `compare <ref>` | Compare a verse across translations. |
| `interlinear <ref>` | Word-by-word original language with English. |
| `original <ref>` | Original-language text of a passage, or several. |
| `syntax` | Clause search over the MACULA treebanks: who did what to whom. |
| `lemma <query>` | Occurrences of a lemma or Strong's number. |
| `word <query>` | Word study: lexicon entries + usage stats. |
| `morph <ref>` | Full parse of every word in a verse. |
| `grep-morph` | Search by grammatical form. |
| `variants <ref>` | Textual variants for a verse or short range, repackaged from the tagged data: per-edition Greek texts with edition-disputed words (NT), Masoretic Ketiv/Qere and LXX-stream readings (OT), and alternate Hebrew/Greek versification. Printed-edition-level evidence, not a manuscript apparatus. |
| `survey <query>` | Corpus dossier for a topic — run this FIRST in any study. Accepts a Strong's number, original-language lemma, English word, or passage. |
| `before <ref>` | What a reader has already heard on the way to a passage, in reading order: earlier places with its wording, its telling words together, or a link readers made, and where its words and names came up first. |
| `quotes <ref>` | OT-in-NT parallels computed from the Greek (LXX vs NT), in confidence tiers: quotation (5+ word run), allusion (4-word run), echo (shared rare vocabulary). |
| `parallels <ref>` | Inner-biblical parallels within a testament, computed from original-language lemma runs (Kings↔Chronicles, Psalm doublets, Synoptics, Jude↔2 Peter), in confidence tiers: parallel (5+ lemma run), allusion (4), echo (3 rare lemmas). |
| `xref <ref>` | Ranked cross-references. |
| `freq` | Frequency distribution. |
| `cooccur [ref]` | Co-occurrence analysis. |
| `similar <ref>` | Passages sharing distinctive vocabulary with a passage (idf-weighted lemma overlap; lexical, not semantic). |
| `name <query>` | Who/what is this? Individualised persons and places. |
| `pattern` | Original-language formula search: find verses where a sequence of Strong's numbers and/or original-script lemmas occurs in order, with observed-vs-expected concentration by book. Original-language only — English words are not accepted (find Strong's numbers with 'bible word'). |
| `books` | List the 66 books with codes, chapter counts, and verse-id ranges |
| `translations` | List available translations |
| `editions` | List Greek NT editions available for --edition filters |
| `morph-codes` | Explain the morphology fields and their possible values |
| `licenses` | Data sources, licenses, and required attributions |
| `ref <text>` | Parse and normalize a reference. |
| `schema [table]` | Show CREATE TABLE statements for the scripture databases (core + attached study/lxx/user), plus notes on verse-id encoding and query conventions. |
| `sql <query>` | Run a read-only SQL query against the scripture databases (core, plus study/lxx/user when installed, attached under those schema names). Discover tables with 'bible schema'. |
| `db [action]` | Manage the local databases: status \| download \| path |
| `mcp` | Run as an MCP (Model Context Protocol) server: stdio by default, or --http for remote connectors (Claude web/mobile, ChatGPT, ...) |
| `agent-setup [harness]` | Write the study-methodology guidance for an agent harness: claude \| codex \| opencode \| generic |
| `import <path>` | Import a translation you have licensed access to (USFM folder/zip/file, or TSV lines of '<ref><TAB><text>') into a local-only database for personal study. |
| `doctor` | Diagnose the installation: platform, native SQLite driver, databases, integrity. Run this first when anything misbehaves. |
<!-- commands:end -->

</details>

## Bring your own translation

Only openly-licensed translations can ship with the tool — but you can import
a translation you have licensed access to (ESV, NIV, NASB, CSB, …) for
personal study:

```sh
bible import ./esv-usfm --id ESV --name "English Standard Version"
```

Accepts a USFM folder, zip, or single file, or a TSV of
`<reference><TAB><text>` lines. The import lands in a **local-only** database
(`bible-user.db`) that is never uploaded, shared, or included in releases —
the same posture as a music player playing your own files. Once imported, the
translation works everywhere a translation id does: `passage -t ESV`,
`compare` (included in `all`), `read`, full-text `search`, `freq --word`, and
`BIBLE_TRANSLATION=ESV` makes it the default. Imported texts carry verse text
only — the original-language layer (morphology, Strong's, interlinear) stays
anchored to the shipped tagged data. Remove with
`bible import x --id ESV --remove`.

## The data

All redistributable, all attributed (see `bible licenses`):

| Layer | Source | License |
|---|---|---|
| English translations | WEB, KJV, ASV ([eBible.org](https://ebible.org)), [BSB](https://berean.bible) | Public domain |
| Hebrew OT + morphology | [STEPBible TAHOT](https://github.com/STEPBible/STEPBible-Data) (WLC, dStrongs, ETCBC morphology, Ketiv/Qere) | CC BY 4.0 |
| Greek NT + morphology | [STEPBible TAGNT](https://github.com/STEPBible/STEPBible-Data) (NA/TR/Byz/SBL words with edition markers) | CC BY 4.0 |
| Lexicons | [BDB Enhanced](https://github.com/unfoldingWord/Brown-Driver-Briggs-Enhanced) (full Brown-Driver-Briggs), STEPBible TBESG (ext. Abbott-Smith), Dodson | PD + CC BY / CC BY 4.0 / CC0 |
| Cross-references | [OpenBible.info](https://www.openbible.info/labs/cross-references/) (~345k, vote-ranked) | CC BY |
| Proper nouns | [STEPBible TIPNR](https://github.com/STEPBible/STEPBible-Data) (individualised persons/places) | CC BY 4.0 |
| Clause trees, who each verb and pronoun is about, and the Septuagint's word for each Hebrew one‡ | [MACULA Hebrew](https://github.com/Clear-Bible/macula-hebrew) and [Greek](https://github.com/Clear-Bible/macula-greek) (Biblica), lined up with the words above and with the Greek respelled and renumbered to match | CC BY 4.0 |
| Septuagint† | [Swete edition](https://github.com/nathans/lxx-swete) + computed NT quotation links | CC BY-SA 4.0 |

† The LXX ships as a **separate optional artifact** (`bible db download-lxx`) because
its digitization carries CC BY-SA; the core and study databases stay public
domain + CC BY only.

‡ Another optional artifact: `bible db download-syntax`.

The databases are built by a reproducible pipeline in this repo
(`npm run pipeline`) with a verification stage that checks canonical verse
counts, versification edge cases (Psalm titles, Malachi 3/4, Joel 2/3),
Ketiv/Qere handling, and morphology-code coverage — the build fails loudly
rather than shipping silently wrong data.

<details>
<summary><b>Design notes</b></summary>
<br>

- **Verse IDs** are integers (`BBCCCVVV`; Gen 1:1 = `1001001`) on a KJV-English
  spine; Hebrew/Greek versification differences are mapped at build time and
  preserved for display. Psalm superscriptions are verse 0.
- **One row per morpheme**: Hebrew prefixes/suffixes and Greek crasis
  components are individually tagged, so `grep-morph` and frequency counts are
  exact. Analytics default to the *default text stream* (Qere; NA-stream Greek)
  so textual variants never inflate counts.
- The CLI is the single source of truth; the MCP server shells into it, so both
  interfaces always agree.
- **Quotation detection is computed, not curated**, in three labeled confidence
  tiers — *quotation* (5+ identical words in a row), *allusion* (4+ word or
  lemma run), *echo* (gated 3-lemma runs or shared rare vocabulary; speculative
  by design and excluded from default output) — at two match levels: surface
  (verbatim) and lemma (inflection-independent, via a dictionary derived from
  the tagged NT; marked ≈). The lemma level is what catches Rev 1:7 ⇐ Dan 7:13.
  Purely thematic connections remain `bible xref`'s domain.
- **The methodology is a text-first protocol**: three lanes matching evidence
  to the claim (lookup / word-passage / study), discovery-before-thesis via
  `survey`, mandatory falsification attempts, and provenance tags separating
  what is OBSERVED, what is PATTERN, and what is INFERENCE — with anything
  from outside the corpus labeled as interpretive tradition.

</details>

<details>
<summary><b>Known limits</b></summary>
<br>

- `--edition` Greek texts are reconstructed from TAGNT's word-set + variant
  apparatus — accurate wording, but not a facsimile of a printed edition's
  punctuation or orthography.
- ~80 Aramaic Strong's numbers lack formal lexicon entries (gaps in the BDB
  mapping); their entries are synthesized from the tagged text's own glosses
  and labeled as such.
- English reverse lookup (`bible word lovingkindness`) is heuristic: lexicon
  glosses first, then which original words underlie verses containing the
  English word.
- The Swete LXX digitization lacks Ecclesiastes; Daniel uses Theodotion (which
  the NT normally follows).

</details>

## Privacy

The [privacy policy](https://biblecli.org/privacy/) covers the hosted server, the
website, and the CLI. See also the [terms](https://biblecli.org/terms/) and the
[support page](https://biblecli.org/support/).

The server's code does not store tool arguments or results. Railway, which hosts
the server, keeps HTTP request logs that include IP address, user agent, path,
timing, and status code. Your AI client's own privacy policy also applies.

## Network endpoints

Installing the plugin downloads it from GitHub. After that, its only network call
is to `https://mcp.biblecli.org/mcp`, which receives the arguments of each tool
call. The plugin has no telemetry and uses no accounts or credentials. It has no
hooks or scripts, and it runs no server on your machine.

The hosted server is read-only and serves 27 tools, without `sql` or the `study_*`
tools.

The `bible` command has no telemetry. It goes online for these, and only when you use them:

| For | It reaches |
|---|---|
| The study tools' databases | This repository's GitHub releases |
| More Bibles to read offline | `packs.biblecli.org` |
| `bible listen` | `audio.biblecli.org` |
| `bible login`, and keeping your devices in step | `my.biblecli.org` |
| `bible ask` | T3 Code's engine, from its GitHub releases the first time. Then your own agent, which reaches its own service |
| `bible agents connect` | Each agent's own command, which gets the address of our server |

## Roadmap

- Semantic similarity via local embeddings
- Pericope/discourse boundaries for context-aware `--context`
- Versification traditions beyond Hebrew/Greek (Vulgate)
- Additional open-licensed translations, non-English included

PRs welcome.

## License

The software and documentation here are under the [MIT License](./LICENSE). We want people to build on this work, so you're welcome to fork, change, self-host, and share the code.

The MIT License doesn't cover the Bible CLI name, wordmark, logos, icons, or branding, which belong to Divine Creative Ministries. Public forks, rebuilt versions, websites, packages, store listings, or hosted servers need their own name, logo, and icons, and must clearly say they're unofficial. See [TRADEMARK.md](./TRADEMARK.md) for the full policy.

The Bible texts and other data keep their own licenses: public domain, CC BY 4.0
and CC0 in the core and study databases, and CC BY-SA 4.0 for the optional LXX
download. See [docs/DATA-SOURCES.md](./docs/DATA-SOURCES.md) or run `bible licenses`.
