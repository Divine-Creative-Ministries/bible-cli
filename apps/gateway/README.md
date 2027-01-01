# @bible-cli/gateway: agent gateway

This is the Cloudflare Worker behind `https://my.biblecli.org/mcp`, specified in `docs/mobile-app-plan.md` §5. It is a single MCP server for ChatGPT, Claude, Gemini, Grok Bot, Hermes Agent and any other MCP client, and it accepts two kinds of credential on the same endpoint:

- **OAuth 2.1**, for the directory listings and connectors. It uses `@cloudflare/workers-oauth-provider`: authorization code with PKCE S256 only, rotating refresh tokens, DCR at `/register`, CIMD, RFC 8414, RFC 9728, RFC 8707 and RFC 9207.
- **Personal access tokens** (`bcli_pat_…`), for Grok Bot custom connectors, Claude Code, Codex and scripts.

Requests are handled two ways:

- **Scripture tools** are forwarded unchanged to the public upstream `https://mcp.biblecli.org/mcp`. Names, schemas, annotations and titles stay the same. Five descriptions (`SHOW_IT`) get a sentence at the end that says which tool shows the user what this one found, and each call carries an `X-Bible-Gateway` shared-secret header.
- **User tools** come from `@bible-cli/api-schema`. They're answered by a per-user SQLite Durable Object (`UserStore`). Every call enforces consent, data access, the agent's mode (`full | approval | read_only`) and the 100 saves/day limit.

It also serves the **app API** (`/app/v1/*`). The app uses it to make an account, let agents in, see what they do, send them passages, and share the study data the user allows. See [The phone is the key](#the-phone-is-the-key) and [Current reading](#current-reading-device-linking--live-context).

> **Nobody signs in with a password, and nobody has to log in.** An account is made by a phone, and that phone approves everything that connects to it. Someone who wants a way back in can add a login: Apple, Google, an emailed code or a passkey. See [Logging in](#logging-in). Two passwords exist in here. `REVIEWER_PASSWORD` opens one account for an app store's reviewer. `DEMO_PASSWORD` opens a test account for local work and the smoke test, and stays unset in production.

## Run locally

```sh
# from the repo root, once
npm install
cp apps/gateway/.dev.vars.example apps/gateway/.dev.vars   # then set real random values

npm run dev   -w @bible-cli/gateway    # wrangler dev → http://localhost:8787 (local KV + DO state in .wrangler/)
npm run smoke -w @bible-cli/gateway    # end-to-end checks against the dev server, PASS/FAIL per line
npm run typecheck -w @bible-cli/gateway
npm test      -w @bible-cli/gateway    # vitest unit tests (validation, PATs, device tokens, link codes, reading context, local day, tool filtering)
```

The smoke test reads `.dev.vars`. Its search checks use the real model through wrangler's own sign-in, because there's no local one. It covers:

- the 401 contract and both `.well-known` documents
- DCR, then the test account's sign-in, consent, code, PKCE token exchange and refresh-token rotation
- `initialize`, `tools/list` and `passage` over OAuth
- PATs in each mode: read-only (no `save_*` tools), full (`save_*` saves), approval (`pending_approval`)
- ref validation (`Hezekiah 3:1` gets a helpful error), `consent_needed`, and `quotations` returning LXX Greek
- the daily limit (save #101 goes to `pending_approval` with reason `daily_limit`)
- the Questions board: the 5 tools in `tools/list` with annotations, hidden writes for read-only agents, `consent_needed`, status and ref filters, move to Researching, the "use answer_question" error, answers with refs and sources, `save_as_research` (found by `search_research`), approval mode leaving the question unchanged, agent-created questions, bad refs, and the one-save counting rule
- the phone as the key: a private account, an agent asking to connect, the number that has to match, refusals, one-time pickup of the decision, and the tokens the agent ends up with
- what the phone sees: agents and their access, the long-polled feed, a passage sent and followed until it's saved, approvals, hiding, deleting, disconnecting, a second phone, and deleting the account
- finding a note by what it means, with none of its words in the question, and a hidden one being gone at once
- laying a note out, and refusing a layout that loses words
- keeping every report, and turning that off
- MCP prompts
- expired and revoked tokens return 401
- the activity log holds no content
- device linking over HTTP: `link/start`, the signed-out `/link` sign-in, the approval page naming the device, CSRF (forged token 403, no session 401), approve, a wrong `poll_token` reading as pending, the token handed out exactly once, used / unknown / expired code pages, Cancel → `denied`
- logging in, with `scripts/login-stand-in.mjs` standing in for Apple, Google and the post: each way in, a second login on one account, a login that already opens another, wrong and used-up codes, someone else's browser, the reviewer's password, recovery codes, the account page, and deleting an account telling Apple
- credential separation: a device token on `/mcp`, and a PAT or OAuth token on `/app/v1/status`, all get 401
- reading context: accepted PUT → `get_current_reading` live (ref, selection, translation, device label, no verse text or device id), out-of-order seq ignored, navigation, each validation error (chapter range, selection outside chapter, >50 verses, device mismatch 403, future timestamps, bad enum, non-JSON, >8 KB 413), stale after 11 minutes, DELETE → off, a delayed older PUT can't turn sharing back on, PUT again → live, `get_reading_context.current`, `consent_needed`, `access_off`
- isolation between two users (a second user's agent sees `none`; their device token re-pointed at user 1 gets 401), relinking a device revokes its old token, unlink → 401 and the context is gone, and the activity log stays content-free

## User tools

Definitions (names, schemas, annotations) live in `@bible-cli/api-schema` (`USER_TOOLS`). The gateway lists them all, and hides the write tools from `read_only` agents.

| Tool | Kind | Gate | Notes |
|---|---|---|---|
| `get_current_reading` | read | consent + `current_reading` access | What the user is reading in the app right now (see below). `status`: `live` (seen within 10 minutes), `stale`, `off` (sharing turned off) or `none` (no linked device has shared). |
| `get_reading_context` | read | consent + `history` access | Last chapter read, recent chapters within the last year (`history_window_days`), and active plans. `current` is the same object `get_current_reading` returns, or `null` when this agent's `current_reading` access is off. |
| `list_highlights` | read | consent + data access | Filters: `ref`, `color` (the key or the user's own name for it), `tag`, `since`, `limit`. Returns the color legend too. |
| `search_my_study` | read | consent + data access | Finds notes, research and questions by what they mean as well as by their words (see "Finding things" below). `kinds`, `ref`, `since`, `limit`. |
| `search_notes`, `get_note`, `search_research`, `get_research` | read | consent + data access | What the user wrote (except what they hid) together with what agents saved. The searches match words, 50 at a time, and `before` goes further back. A note over 60,000 characters comes in parts (`from`). |
| `list_plans` | read | consent + data access | Each reading plan and where the user is in it. With `id`, one plan with its days, what agents put around it, and what the user wrote along the way (except what they hid). |
| `get_inbox`, `get_share` | read | data access (no consent needed) | Passages and questions the user sent. Reading one marks it picked up, which the user sees. |
| `list_questions` | read | consent + `questions` access | `status` (default `inbox` + `researching`), `ref` (anchor overlap, parsed with bible-core), `limit` (default 50, max 100). Sorted by column, then position, then created time. Answered questions carry `answered: true` and a 280-character `answer_excerpt`. |
| `get_question` | read | consent + `questions` access | The full record, including `answer` (`body_md`, refs, sources, `answered_by`, `answered_at`, `research_id`) and linked `notes` (always empty until sync). An unknown id returns `not_found`. |
| `save_research`, `save_note` | write | mode + daily limit | Passages are optional: a second memory holds more than verses. |
| `format_note` | write | consent + `notes` access, mode + daily limit | Lays out one of the user's own notes with headings, lists and bold. The words have to stay: a layout that drops or adds more than a few is refused. The phone puts it in only if the note still says what the agent read, and keeps how it was so the user can put it back. |
| `save_plan` | write | mode + daily limit | A reading plan: a `scope` at a `pace`, a passage chosen for each day, or one the app has `ready` (`packages/study/src/ready.ts`). It can carry a guide (see "Reading plans" below). |
| `add_to_plan` | write | mode + daily limit | More for a plan that's there already, one the user made or an agent's. `about` and `after` take the place of the old ones, and each day given takes the place of that day. It can't change the readings, how far the user is, or anything they wrote. A pending item is kind `plan`. |
| `show_report` | read | none | Lays out a study report, shows it in the chat (an MCP App view, `ui://bible-cli/report`) and keeps it in the study. The agent names passages and Strong's numbers; the gateway fills in the text and counts from the Scripture tools. With "Keep every report" off, with an agent that asks first, or past the daily limit, it keeps a draft for 7 days instead and returns its `draft_id` (`null` for a read-only agent, which couldn't save it). |
| `save_report` | write | mode + daily limit | `{draft_id}` → a research item with `blocks`, plus the same content as Markdown in `body_md`. Saving a draft twice returns the first save. `replaces` on the draft makes it a new version of an earlier report. |
| `open_report` | read | consent + `research` access | Shows a saved report in the chat again. |
| `show_verse` | read | none | A card with a verse, or up to six short passages, at the point in an answer where they're quoted (an MCP App view, `ui://bible-cli/card`). `mark` underlines words in it, and `open` starts with the interlinear, cross-references or other translations showing. See "Cards in an answer" below. |
| `show_connections` | read | none | The same card with threads from the verse to the passages in `to`, each with a few words on `why`, or to its strongest cross-references. |
| `show_word` | read | none | A Greek or Hebrew word: its meaning, the one it has in `ref`, how often each book uses it, and its verses a book at a time, starting from `ref`. |
| `show_everywhere` | read | none | Everywhere one translation says a word or a phrase: how many verses in each book, and those verses a book at a time, starting from `ref`. `forms` counts its other forms too. When it's nowhere, the card says so, and which translations do say it. |
| `show_person_or_place` | read | none | Someone or somewhere the Bible names, by `name`, with `ref` to pick the right one of several, or by the `which` an earlier answer gave. A person comes with their family tree and the years they lived in, and a place with its map, then and today, and how sure anyone is of where it was. Both have the verses that name them, a book at a time. |
| `show_timeline` | read | none | When something was, on a line of its own time that can be moved: the kings, prophets, empires and letters it crosses. Of a chapter (`ref`), somebody (`name`, or `which` from an earlier answer) or a `year` like "701 BC". An MCP App view, `ui://bible-cli/pictures`. |
| `show_journey` | read | none | The way somebody went, as a line on a map, stop by stop, with the verse that says they came to each place: the Exodus, Paul's three journeys, or his voyage to Rome. Of a passage (`ref`), which finds its own journey and opens on its part of the way, or a whole one (`journey`), at a `stop` if you like. |
| `show_find` | read | none | Something that was dug up, with a photo and who took it, what it has to do with the Bible, how sure scholars are, and its verses. By `name`, or what there is on a passage (`ref`), or by the `which` an earlier answer gave. |
| `show_echoes` | read | none | Where else a chapter's words are heard, drawn as arcs across the whole Bible, with the words both have marked. |
| `show_side_by_side` | read | none | One story or saying in two to four places, with the words they share underlined. `parts` lines up a long one scene by scene. |
| `show_kept` | read | consent + `notes` or `highlights` access | A card with something the user kept (an MCP App view, `ui://bible-cli/cards`), up to six: a line of a note by its `id` and a `quote`, or a passage they highlighted by its `ref`. The words come from the note, and a quote that isn't in it word for word is refused. |
| `show_today` | read | consent + `plans` access | A card with what's next in the plans the user is in the middle of, up to three, or in the one whose `id` is given: the reading for the day they're on, with ways to read it, to hear it and to mark it read. |
| `practice` | read | none | Something to do in the chat (an MCP App view, `ui://bible-cli/practice`): `questions` for a quiz, or `learn` for a verse to learn by heart, up to 8 verses of one chapter. See "Practicing in the chat" below. |
| `open_page` | read | none for the Bible; consent + the matching access for the rest | Shows a page of the app in the chat (an MCP App view, `ui://bible-cli/page`): a chapter, or the user's highlights, notes, research, questions or plans. See "Pages in the chat" below. |
| `turn_page` | read | the same | The page itself calls it when the user turns to somewhere else. `_meta.ui.visibility` is `["app"]`, so chat apps don't offer it to the model. Every page is checked again on its own. |
| `open_in_app` | write | `open` access, not in Read only | Takes the user's own app to a passage or to something of theirs, or starts the audio. The device says what came of it, so the result is `opened`, `asked` or `waiting` (with a link to give). See "Opening things in the app" below. |
| `show_widget` | read | none | Designs a home screen widget for the user's phone and draws it in the chat (`ui://bible-cli/report`), where they can try sizes and colors. `name`, `look`, one to three `blocks` (`verse`, `verses`, `words`, `list`, `countdown`, `question`, `highlight`, `note`, `plan`, `resume`, `word`, `cards`, `buttons`), and `replaces` for a new version of one made here. Passages and Strong's numbers are checked; the words are looked up when it's drawn. It returns a `draft_id` that's kept for a week, unless the agent is Read only. |
| `save_widget` | write | mode + daily limit | Adds a widget to the app: a `draft_id` from `show_widget`, with `look` if they chose another color, or a whole design. The drawing's own Add button calls it too. A pending item is kind `widget`. For both tools, what's drawn keeps to the agent's access: anything of the user's (a question, a highlight, a note, a plan, where they stopped) needs consent and the matching switch, and so does using their own translation. Without it the drawing says it's filled in on the phone. |
| `create_question` | write | mode + daily limit | Adds `text` (500 characters max, optional `refs`) to the Inbox, with the agent as `source`. A pending item is kind `question`. |
| `move_question` | write | mode + daily limit | Moves to `inbox` or `researching`. Researching sets `researching_by` to this agent, and Inbox clears it. Moving to `answered` is rejected with a pointer to `answer_question`. A move that changes nothing returns `saved` with `unchanged: true` and isn't counted. A pending item is kind `question_move`. |
| `answer_question` | write | mode + daily limit | Sets the answer (20,000 characters max; `refs`; up to 20 `sources` of 500 characters each) and moves the question to Answered. `save_as_research` also files a research item: the title is the question text (cut to 120 characters), the refs are the answer's or else the question's, the sources go in `method`, and `question_id` is in the payload. Answer and research count as **one** save. A question that's already answered is rejected. A pending item is kind `question_answer`. |

`prompts/list` and `prompts/get` serve ten ready-made requests (`USER_PROMPTS`), among them: study this page, find something in my study, check my inbox, prepare a group, make a report. Apps that support MCP prompts show them as slash commands.

Agents never edit or delete a question's text. Moving and answering are the only changes they can make to an existing question.

### Pages in the chat

`src/pages.ts` puts together what a page shows, and `packages/report-view` draws it. A chat app that supports MCP Apps shows it in the conversation; any other app gets the same thing as text.

- A chapter is laid out the way the website has it, from `biblecli.org/bible`. When that can't be reached, the plain verses come from the Scripture tools.
- The Bible needs no consent. The user's own highlights and notes are on it only when the agent may see them. A page it may not see comes back as `closed`, and one that's gone as `missing`.
- `save_note`, `save_research`, `save_plan`, `format_note` and `answer_question` give back the page of what they saved, so the user sees it drawn. `answer_question` does that only for an agent that may see questions.
- A note written on a page is saved with `save_note`, by way of the agent the user is talking to, with that agent's mode and daily limit. So are the highlights, plan days and undos done there.
- Those are the user's own, though, and not the agent's. Every page comes with a key in the result's `_meta` (`org.biblecli/page-key`), which a chat gives to the page and not to the model. The page sends it back as `page_key`, and then the item is kept with `yours: true` and shown as the user's (`src/by-hand.ts`). It's good for 30 days, for that user and agent. It never lets anything through that the agent's access wouldn't: all it settles is whose name goes on it.

### Cards in an answer

A card is a small page (`kind: 'card'`), drawn at the point in the chat where the agent called for it. `show_verse`, `show_connections` and `show_word` make them, and `ui://bible-cli/card` is their view.

- The lookup tools (`passage`, `word_study` and the like) have no view of their own. An agent calls them many times before it answers, and each call would leave a card behind. Their descriptions say which tool to use for showing instead.
- An agent passes references and Strong's numbers, never the text of a verse. The words come from the Bible.
- A passage can be listened to where it stands (`src/sound.ts`). The page plays the recording itself, from `audio.biblecli.org`, once the user presses play: a chat won't let it start by itself. It gets the second each verse starts at, so it plays only that passage and a line keeps to the verse being read. There's a recording for the BSB and the KJV, and the other translations have no button, because the voice would say other words than the ones on the card. `resourceDomains` in `src/view.ts` is what lets the page load it. Where a chat plays nothing anyway, the button opens the passage in the app, which does. Chapters and verses to learn have the same button.
- What can be opened under a verse is fetched when the user taps it, unless `open` asked for it.
- A card's link opens the same thing in the app: `?look=interlinear`, `cross_references` or `compare`, and `&word=G3306` for a word. An older app opens the passage.
- `show_everywhere` (`kind: 'everywhere'`, `src/uses.ts`) counts verses and not times, because verses are what there is to read. One search gives up to 500 of them; past that each book that's left is counted by itself. Its link opens the app's own search (`/app/search/living-water`).
- `show_person_or_place` (`kind: 'named'`, `src/named.ts`) gets who and where from `packages/facts`, which is scholars' data with a verse for everything it says, and never from an AI. `name_lookup` on the Scripture server has descriptions an AI wrote, so its text tells an agent to check those. The map is all shapes, which a model has no use for, so it comes in `_meta` (`org.biblecli/map`), like the page's key. Where a chat drops `_meta`, the page asks `turn_page` for it. A person's family tree comes the same way (`org.biblecli/family`), with a verse for every tie in it.
- `show_timeline` (`kind: 'time'`, `src/time.ts`) has only the years on its page. The dates are a list in `packages/facts`, which Claude wrote from the sources, and each says where it was read; where scholars differ, as they do on the Exodus, it has both. What the years cross is worked out by the same code in the app and in the view, so the line moves without asking here. Somebody nobody can date gets the years of a chapter they're in, and the card says so.
- `show_journey` (`kind: 'journey'`, `src/journey.ts`) has a stop only where a verse says they came there (`journeys.ts` in `packages/facts`). The line between them was drawn by a scholar, and it's broken where nobody can be sure of the way. The map comes in `_meta`, like a place's, from close by and as a whole, so going from stop to stop asks nothing here.
- `show_find` (`kind: 'find'`, `src/finds.ts`) has its list and its photos from `packages/finds`. Claude wrote the words there from Tyndale's dictionary and Wikipedia, and its README says what belongs in it. The photos are copied to `public/finds` when the gateway starts (`scripts/library.mjs`), so a chat loads them from here and nowhere else. Every one has to name who took it, beside it.
- `show_echoes` (`kind: 'echoes'`, `src/echoes.ts`) has the passages two sources agree on (`echoes.json` in `packages/study-notes`), and their words come from the Scripture server.
- What draws these is `ui://bible-cli/pictures`, for the same reason `ui://bible-cli/cards` has its own address: an app that kept an older view doesn't know how to.
- `show_side_by_side` (`kind: 'beside'`, `src/beside.ts`) compares passages by their wording in one translation, the longest stretch first (`alike.ts` in `@bible-cli/api-schema`). They're compared as a whole and not scene by scene, so when an agent says a passage leaves a scene out and its words are in another one, the card says where they are.
- `show_kept` puts what the user wrote or highlighted on a card of the same sort (`kind: 'kept'`, `src/their-words.ts`). Its view is `ui://bible-cli/cards`, which the cards made after the first ones share, so an app that has kept the older view doesn't try to draw them with it.
- `show_today` (`kind: 'today'`, `src/today.ts`) has the day a plan is on. Chapters that follow each other are one reading, and one recording after the other. The card asks again when it's opened later or a day is marked, so it never shows an old day for long. A chapter the day's reading ends in has the same button under it (`foot` on `kind: 'bible'`), as it does in the app.
- What an agent is told starts with how to study (the Scripture server's own words, up to their first heading), then the rule that verses are shown and not typed. The two fit in 2,048 characters, because some chat apps cut the rest off. What a tool needs said about it is in its own description.

### What's added to the Scripture tools

They're passed on as they came, but for two.

- `name_lookup` loses the descriptions an AI wrote, and gets the dictionary's or what the verses say (`describeNames` in `src/dictionary.ts`).
- `check_study` gets `by_scholars` beside `already_linked` (`src/seen-before.ts`): where a Tyndale note on one of a finding's passages sends its reader to another of them. The Scripture server has already said whether readers or shared wording tie them. It's there for credit, so nobody calls a find new that isn't. What the note says never comes with it, because an assistant that's handed a scholar's words at the end of a study leans on them, and a study here stands on the text. The notes stay out of the public Scripture server, because their license (CC BY-SA) isn't one it takes.

### Practicing in the chat

`practice` makes a quiz (`kind: 'quiz'`) or a verse to learn (`kind: 'learn'`). It all happens in the view (`packages/report-view/src/practice.ts`), so nothing comes back here. When they've answered in their own words, they can keep that as a note of theirs, with `save_note`.

- A quiz has the same questions as one in a reading plan, checked by the same code. The passages that go with the answers are looked up when it's made, so they're there right away.
- While they're taking it, the agent hears which question they're on. When they've finished it hears what they missed and what they wrote, and a button brings that into the chat in their own voice.
- A verse to learn comes without a psalm's title, and without the user's highlights and notes.

### Opening things in the app

`open_in_app` asks the device the user has in front of them to go somewhere (`src/opening.ts`). The phone app and the desktop app hear of it over the feed, when they send `open=` with the id of what they've heard of already.

- What's asked for is a link of ours, and the app reads it like any other link. Only the newest one is kept. It's erased as soon as a device goes there, and after ten minutes at most. The log says that something was opened, and never what.
- An agent with Full access can have the app go there by itself, for two minutes after it asked, and only from the Bible page with nothing in the user's hands. Otherwise the app says who wants to open what, and waits for a tap. For an agent that has to ask first, it always does.
- A phone comes before a computer, and a passage or something of the user's opens on the first device that takes it. Audio and widgets are for the phone.
- An agent can open only what it may read, or what it saved itself.

### Finding things

`src/find.ts` cuts every note, piece of research and question into parts of a paragraph or so. Each part is kept twice, inside the user's own Durable Object: as words (SQLite FTS5), and as 256 numbers from an embedding model on Workers AI that puts parts with a similar meaning close together. A search asks both and puts the two lists together. Triggers on the tables note what changed, the shared alarm reads it a little later, and a search first reads whatever's still waiting.

- Nothing goes to the model before the user has agreed that agents may read their study, and withdrawing erases everything that came from their own writing.
- What's hidden or deleted can't be found from that moment.
- When the model doesn't answer, words still work, and the result says so.
- `npm run search-average -w @bible-cli/gateway` measures how well it finds things on made-up notes. Run it with `-- --write` after changing the model or its size.


### Reading plans

A plan is its readings and how far along the user is. What an agent puts around it is a **guide** (`packages/api-schema/src/guide.ts`, `src/guide.ts`), kept apart from the plan so an app from before guides still reads the plan as it always has:

- `about`: a few sentences at the top of the plan.
- `days`: a `title`, a `note` to read first, and things to do `after` that day's reading.
- `after`: things to do after every day's reading.

There are four things to do after reading: `question` (answer it), `reflect` (write about it), `pray` (with a list of people the user can change) and `verse` (remember it). The agent picks from these parts and the app draws them. A guide names passages and never holds the words of the Bible.

**What the user writes is their own note**, tagged with the plan, the day and what it was asked by. It follows the same rules as any note: the user's switch decides whether agents can read it. For anyone who agreed to wording from before v4, which said so, prayers and names start hidden. Taking out a guide, or deleting the plan, leaves those notes in the journal.

## Endpoints

| Path | What |
|---|---|
| `POST /mcp` | MCP over streamable HTTP with JSON responses, stateless (no `Mcp-Session-Id`). Handles `initialize`, `notifications/*` (202), `ping`, `tools/list`, `tools/call`, `prompts/list`, `prompts/get`, `resources/list`, `resources/read`. `GET` returns 405 (no SSE). `DELETE` returns 204. |
| `/.well-known/oauth-protected-resource` (and `/…/mcp`) | RFC 9728: `resource: <origin>/mcp`, `authorization_servers: [<origin>]` |
| `/.well-known/oauth-authorization-server` | RFC 8414. Served by the library. |
| `POST /register`, `POST /token` | DCR (RFC 7591); token, refresh and revocation (RFC 7009). Served by the library. |
| `GET /authorize` | The page an agent opens to connect. It shows a QR code, a short code and a number, and waits for the phone. |
| `POST /authorize/wait`, `POST /authorize/finish` | The waiting page's poll, and the exchange of the phone's decision for an authorization code. |
| `GET /connect?code=…`, `GET /app/<kind>/<id>` | Pages with one button that opens the app (from the QR code, and from the `app_url` agents are given). A phone with the app opens it straight away and never loads these. |
| `GET /.well-known/apple-app-site-association` | Which of these addresses iPhones open in the app. The website has a file like it, and `test/connect.test.ts` keeps the two the same. |
| `POST /authorize/sign-in`, `POST /authorize` | The test account's sign-in and consent page (`?bcli_password=1`). Only when `DEMO_PASSWORD` is set. |
| `POST /app/v1/link/start` | `{device_id, device_label, kind?, public_key?}` → `LinkStart` (201). No auth. |
| `POST /app/v1/link/poll` | `{code, poll_token}` → `LinkPoll`: `pending`, `approved` (with the device token, exactly once), `denied` or `expired`. No auth. |
| `GET /app/v1/status` | → `DeviceStatus`. Device token. |
| `PUT /app/v1/reading-context` | `ReadingContextUpdate` → `ReadingContextAck`. Device token. Without consent it isn't kept, and the answer is `accepted: false`. 400 on invalid input, 403 when `device_id` isn't the token's device, 413 over 8 KB. |
| `DELETE /app/v1/reading-context` | Sharing turned off: deletes this device's context → `{ok: true}`. Optional body `{seq}` (see below). Device token. |
| `POST /app/v1/account`, `DELETE /app/v1/account` | Make a private account, or erase it and everything in it. |
| `GET /app/v1/connect?code=…`, `POST /app/v1/connect` | What is asking to connect, and the decision. The account's own phone only. |
| `GET /app/v1/link?code=…`, `POST /app/v1/link/approve` | What's asking to join, and letting it in (`{code, sealed_key?}`). An owner device only. |
| `GET /app/v1/login` | → `{ways}`: which ways in are set up here. No auth. |
| `POST /app/v1/login/start` | `LoginAsk` → `LoginStart`. Starts a try: a nonce for Apple, an address for a browser, an emailed code, or a passkey's challenge. No auth, except to make a passkey. |
| `POST /app/v1/login/finish` | `LoginProof` → `LoginResult`: `in` (with a device token), `added` (to the account whose token was sent), `elsewhere` or `unknown` (nothing has changed; send it again with `go`). |
| `GET /app/v1/logins`, `DELETE /app/v1/logins/:id` | The ways into this account; take one off. An owner device only. |
| `GET/PUT/DELETE /app/v1/study-key` | The copy of the study key that makes logging in all it takes (below). Only a device that came in with a login is given it; an owner device can send it, or erase it for good. |
| `GET/PUT/DELETE /app/v1/recovery` | The study key, locked with a recovery code only its owner has. An owner device only. |
| `/login`, `/login/*` | The pages for logging in with a browser, and where Apple and Google send people back. |
| `GET /account`, `POST /account` | What's on an account, signing out, and deleting it, for someone without the app. |
| `GET /app/v1/devices`, `DELETE /app/v1/devices/:id` | The account's devices; sign one out. |
| `POST /app/v1/sync`, `DELETE /app/v1/sync` | The locked copy of a study that passes between its owner's devices (below). Erase it, for all of them. That's remembered as a no to saving, so the next device to log in doesn't start it again by itself; `?again=1` erases it only to start a new one. |
| `GET /app/v1/shared-links`, `POST /app/v1/shared-links` | The links this account has shared; share one more (`{box, label?}` → `{id}`). An owner device only (below). |
| `PUT /app/v1/shared-links/:id`, `DELETE /app/v1/shared-links/:id` | A new copy under the same link; stop sharing it. An owner device only. |
| `GET /shared-links/<id>` | → `{box, at}`: a copy someone shared, still locked, for anyone who has the link. Open CORS, never stored on the way, 404 once it's stopped. No auth. |
| `GET /app/v1/agents`, `PATCH/DELETE /app/v1/agents/:id` | Connected agents: list, change mode and access, disconnect. |
| `POST /app/v1/agents` | `{name, mode?}` → `{agent, token}` (201). How the terminal and the desktop app let in the agents they run, without a browser. An owner device only. |
| `GET /app/v1/feed` | Activity and changes since the last call, and with `sync_after` whether another device changed the study. `wait` holds it open for up to 25 seconds. |
| `POST /app/v1/opening` | `{id, how}`: what this device does with what an agent asked to open. `how` is `itself`, `asked` or `tapped`. |
| `GET /app/v1/pending`, `POST /app/v1/items/:id` | Saves waiting for approval; approve or reject one. |
| `POST /app/v1/shares`, `GET /app/v1/shares/:id` | Send a passage or question, and see what came of it. |
| `POST /app/v1/study` | Up to 100 highlights, notes, questions, plans and chapters read. Refused without consent, except to take something down. A `widget` can only be taken down. |
| `PUT /app/v1/live`, `DELETE /app/v1/live` | `{start_token?, update_token?}`: Apple's addresses for live cards on this iPhone. Stop sending them. |
| `PUT /app/v1/settings` | `{keep_reports}`: whether every report an agent shows is kept. On unless it's turned off. |
| `PUT /app/v1/consent` | Give or withdraw consent. Withdrawing erases the study copy and every device's current page. Any device can withdraw it; only the account's own phone can give it. |
| `POST /app/v1/unlink` | Revokes this device token and deletes its context → `{ok: true}`. Device token. |
| `GET /link[?code=…]`, `POST /link` | Browser half of linking: code entry form, sign-in, the approval page (Approve / Cancel), and result pages. |
| `/dev/*` | **Dev only.** Enabled only when `DEV_ADMIN_SECRET` is set, and guarded by `Authorization: Bearer <DEV_ADMIN_SECRET>`. See below. |
| `GET /fonts/*` | The report view's typefaces, served as static files with open CORS so the view can load them inside a chat. |
| `GET /healthz` | 200 JSON |

A missing, invalid, revoked or expired credential on `/mcp` gets `401` with `WWW-Authenticate: Bearer resource_metadata="<origin>/.well-known/oauth-protected-resource"`. When a token was presented, the header also carries `error="invalid_token"`.

### Dev routes

```sh
H="Authorization: Bearer $DEV_ADMIN_SECRET"
curl -X POST localhost:8787/dev/tokens -H "$H" -d '{"name":"My Grok Bot","mode":"full","expires_days":90}'  # token shown once
curl -X DELETE localhost:8787/dev/tokens/<last4-or-agent-id> -H "$H"
curl -X POST localhost:8787/dev/consent  -H "$H" -d '{"granted":true}'          # onboarding consent on/off
curl -X POST localhost:8787/dev/settings -H "$H" -d '{"tz":"America/Chicago"}'  # daily-limit day boundary
curl -X POST localhost:8787/dev/questions -H "$H" -d '{"text":"What does abide mean?","refs":["John 15:5"]}'  # a user-authored question (status inbox|researching)
curl localhost:8787/dev/agents -H "$H"                                           # agents + recent activity
curl -X POST localhost:8787/dev/devices -H "$H" -d '{"device_id":"ios-1","device_label":"iPhone"}'  # device token, skipping the browser
curl -X DELETE localhost:8787/dev/devices -H "$H"                                # unlink all devices (test hygiene)
curl -X POST localhost:8787/dev/agents/<agent-id>/data-access -H "$H" -d '{"current_reading":false}'  # per-agent data-access toggle
curl -X POST localhost:8787/dev/link/expire -H "$H" -d '{"code":"K7QF-2M9X"}'    # expire a pending link code now
```

For tests, `/dev/tokens` also accepts `expires_in_seconds` and a `daily_limit` override (`null` turns the limit off). Every `/dev` route acts on the demo user unless it gets a `user_id` (in the JSON body, or `?user_id=` on GET and DELETE), so isolation between two users can be tested. Dev users show as `Dev user <id>`.

## Secrets

Set these in `.dev.vars` locally, and with `wrangler secret put` in production.

| Name | Purpose |
|---|---|
| `DEMO_PASSWORD` | Turns on the password sign-in to the test account. Leave it unset in production. |
| `SESSION_SECRET` | HMAC key for device tokens, session cookies and the names logins are kept under. Must be 32 or more characters. Changing it signs every phone out, and no login would open its account any more. |
| `GATEWAY_UPSTREAM_SECRET` | Sent as `X-Bible-Gateway` to upstream so the gateway can be rate-limited separately. Upstream doesn't check it yet. |
| `DEV_ADMIN_SECRET` | Enables the `/dev/*` routes. **Don't set it in production.** |
| `APNS_KEY`, `APNS_KEY_ID`, `APNS_TEAM_ID` | Live cards on iPhones: the text of a `.p8` key with Apple Push Notifications on, its ID, and the team ID. Without all three the gateway sends none, and the app doesn't offer them. |
| `APNS_HOST` | Local testing only: a stand-in for Apple's servers. |
| `APPLE_LOGIN_KEY`, `APPLE_LOGIN_KEY_ID`, `APPLE_TEAM_ID` | Apple logins: the text of a `.p8` key with Sign in with Apple on, its ID, and the team ID. |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google logins: a **web** client. |
| `REVIEWER_EMAIL`, `REVIEWER_PASSWORD` | One address that's asked for a password instead of being sent a code, for app store reviewers. The password must be 20 or more characters, or it's off. |
| `AUDIO_ORIGIN` | Local testing only: where the recordings are, such as `http://localhost:8796` with `npx wrangler dev --port 8796 --host audio.biblecli.org` running in `apps/files`. |
| `LOGIN_HOST` | Local testing only: a stand-in for Apple, Google and the post. It works only when `PUBLIC_ORIGIN` is this computer. |

`PUBLIC_ORIGIN` (the issuer and resource origin), `UPSTREAM_MCP_URL`, `EMAIL_ON` and `PASSKEY_SITE` are plain vars in `wrangler.jsonc`. `.dev.vars` overrides `PUBLIC_ORIGIN` to `http://localhost:8787`. The library accepts `http` only on loopback.

## Deploying

It's live at `https://my.biblecli.org`, in the Cloudflare account that has `biblecli.org`.

```sh
cd apps/gateway
npx wrangler deploy
npm run live-check       # plays a phone and an AI app against the real thing, then cleans up
```

- **`PUBLIC_ORIGIN` is for good.** Sign-in tokens are made for that address, so changing it disconnects every agent.
- **Never replace `SESSION_SECRET`.** Every device's sign-in is made with it, and so are the names logins are kept under. Replacing it, or deleting the Worker, signs out every phone at once and leaves no way back in.
- **`STUDY_KEY_SECRET`** wraps the copies of study keys: `openssl rand -hex 32 | npx wrangler secret put STUDY_KEY_SECRET`, once, and never the same as `SESSION_SECRET`. The apps say on their login page that we keep the key, so it has to be there. Replacing it makes every copy useless until a device that has the key sends it again, and someone with no device left would need their recovery code.
- **Never set `DEMO_PASSWORD` or `DEV_ADMIN_SECRET` there.** The live check fails if they are.
- **Live cards** need Apple's three: `wrangler secret put APNS_KEY` (the `.p8` file), `APNS_KEY_ID` and `APNS_TEAM_ID`. Until then the gateway sends no pushes, and everything else works.
- **`GATEWAY_UPSTREAM_SECRET`** isn't set, because the server at `mcp.biblecli.org` doesn't look for it yet.
- **Move to Workers Paid ($5 a month) before launch.** An open app keeps a request waiting on its account's Durable Object. The free plan allows 13,000 GB-s of that a day, which is about 28 hours of open apps, counting everyone. Past it, requests fail until midnight UTC.
- **Migrations** in `wrangler.jsonc` run by themselves. Never edit one that has been deployed: add another. `wrangler rollback` can't go back past one, so the way back from such a deploy is to deploy the older code with the newer migrations, and their classes, still in it.
- Optional: a Cron Trigger that calls `purgeExpiredData()` to sweep KV.

### Turning on logins

Each way in shows up in the app once its settings are here, and not before. So this code can be deployed first, and the ways turned on one at a time.

All four are on since December 26, 2026. Google's contact address is hello@divinecreative.org, which has the "OAuth Config Editor" role on the project for that reason. Google has checked the brand, so its page shows "Bible CLI" and the logo. That rests on the `google-site-verification` TXT record for biblecli.org: leave it there. Changing the name, the logo or the links means pressing "Verify branding" and then "Publish branding" again. `npm run live-check` says which are on.

1. **Apple.** In the developer portal: Sign in with Apple on the App ID `org.biblecli.app`; a Services ID `org.biblecli.signin` grouped with it, with the domain `my.biblecli.org` and the return URL `https://my.biblecli.org/login/apple`; and a key with Sign in with Apple on. Then `wrangler secret put APPLE_LOGIN_KEY` (the `.p8` file), `APPLE_LOGIN_KEY_ID` and `APPLE_TEAM_ID`. Changing the App ID cancels its App Store provisioning profile, so make that again too.
2. **Google.** In a Google Cloud project: the consent screen (External, published, only the `openid` and `email` scopes), and an OAuth client of the type **Web application** with the redirect URI `https://my.biblecli.org/login/google`. Then `wrangler secret put GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. The apps need no client of their own: they open a browser.
3. **The emailed code.** `wrangler email sending enable biblecli.org` adds the DNS records that let Cloudflare send for the domain. Send one to an address outside it, and look at where it lands. Then set `EMAIL_ON` to `"1"` in `wrangler.jsonc` and deploy.
4. **Passkeys.** `https://biblecli.org/.well-known/apple-app-site-association` has to be live before an app that offers them, and the app needs the Associated Domains entitlement. **`PASSKEY_SITE` is for good:** changing it loses every passkey made before.
5. **The reviewer.** `wrangler secret put REVIEWER_EMAIL` and `REVIEWER_PASSWORD`, when an app goes to review. Take them out afterwards.

## The phone is the key

```
 agent's browser                      gateway                                 the user's phone
  │ GET /authorize?… ───────────────▶ ConnectBroker[code] = pending,
  │ ◀─ QR code, K7QF-2M9X, number 47    SHA-256(wait token), 10 min TTL
  │                                                          scan, tap or type ─▶ biblecli://approve?code=…
  │                                   ◀──────── GET /app/v1/connect ───────────── who's asking, from where, 3 numbers
  │ POST /authorize/wait (every 2 s)  ◀──────── POST /app/v1/connect ──────────── tap 47, choose access
  │ ◀─ approved
  │ POST /authorize/finish ─────────▶ claim the decision (once), create the agent, issue the code
  │ ◀─ redirect_to the agent
```

- **Accounts have no name.** `POST /app/v1/account` makes `usr_<ulid>` and one device token. No email, no password, unless someone adds a login later. The device that made it is its **owner**, and so is any phone an owner lets in with `link/approve`. Only owners can approve agents, change their access, or give consent. Lose every owner phone, with no login on the account, and it can't be recovered. The app says so.
- **The number is the approval.** Anyone can start a request and send its link or code to someone else. The app shows what's asking and from where, and approving means tapping the number the browser shows, out of three. One wrong tap ends the request. It isn't skipped when both sides share an IP address: that would trust everyone on the same church Wi-Fi.
- **The browser has to be the same one.** Finishing needs the page's wait token and the OAuth library's binding cookie, so another browser can't collect the approval. The decision is handed over once.
- **The feed is a long poll.** `activity` is what agents did (tool, status, count). `changes` is what they made, in order, by `rev`. The app keeps the last `seq` and `rev` it saw and asks for what's newer.
- **Study data is a copy.** It goes up only with consent, never includes hidden notes, and is deleted when consent is withdrawn.
- **What was sent to an agent goes after 30 days**, and a report that was shown but not kept goes after 7. The Durable Object's one alarm does it, shared with the live card and the search (`UserStore.arm`), so it happens even if no agent or phone ever comes back.
- **Hidden isn't deleted.** Hiding something an agent saved keeps it from every agent but not from the user's phones. Deleting it on the phone removes it here too.

## Logging in

Nobody has to. An account works without a login, and its phone is the key to it. A login is for getting back in when the phone is gone, and for a new device with no old one beside it. `src/login.ts` has the rules, and `packages/api-schema/src/login.ts` the contract.

- **Every way in ends the same:** in a device token, or in one more login on the account that token opens. Someone can have several, and they all open the same account.
- **Logging in is all it takes.** The study is locked, and a login is given the key: the gateway keeps a copy of it, wrapped with `STUDY_KEY_SECRET` and the account's id (`src/study-key.ts`). So we could open a study. No code here does, and the privacy policy says both things. Only a device that somebody logged in on is given the key, not one that another device let in. One that was let in without the study can't add a login (`left_out`), which would be a way around that.
- **Nobody's key is taken without their knowing.** The page of an account's first login says it's kept. Someone who had a login before that was told we couldn't open their study, so they're asked, and nothing goes up until they answer. A no is remembered and erases the copy, and no device turns that around by itself.
- **With a no, a login opens the account and not the study.** A new device then finds the key in the phone's own backup (iCloud Keychain, or Google's Block Store), gets it from another device, or opens it with a recovery code.
- **The copy goes** when saving is turned off or started again, when the last login is taken off, and with the account. Changing `STUDY_KEY_SECRET` makes every copy useless, and devices that have the key send it again.
- **Accounts are never joined because an email address matches.** Someone who owns an address today may not be who had it last year. A login that opens another account says so, and the person decides.
- **What's kept:** the email address a login came with, so its owner can tell which is which, and when it was added and last used. No name, no picture. The index from login to account is one Durable Object per login (`LoginBook`), addressed by a keyed hash, so a list of them says nothing about anyone.
- **A try at logging in** is a Durable Object of its own (`LoginTry`), lasts ten minutes, and works once. In a browser it takes a cookie *and* a ticket handed from step to step, so a link sent to somebody else can't log them in to an account of yours, or you in to theirs.
- **An app's browser** gets a ticket that's worth nothing without the secret the app kept (PKCE, S256). It comes back only to `biblecli://signed-in` or to a program on the same computer, never to a website.
- **Six digits are few enough to guess**, so guesses are counted for each address: 5 for a code and 40 a day from everywhere, with 30 codes a day. One connection gets less of that, 10 wrong guesses and 10 codes a day, so nobody can use up somebody else's day by themselves (`src/email-codes.ts`).
- **Taking off an Apple login, or deleting the account, ends it at Apple too.** If Apple can't be reached, it's told later, once an hour for four days.
- **A recovery code** is twenty random letters and numbers, about 99 bits. The phone makes it, locks the key with it, and sends only the locked box (`packages/study/src/vault.ts`). It counts once the person says they've kept it, and a new one replaces it.

## One study on every device

A phone, a terminal and a desktop app each hold the whole study in their own database. The gateway passes changes between them, locked.

- **Records are locked before they leave.** Each one is a box: XChaCha20-Poly1305, with one 32-byte key that the person's own devices have, and the gateway where they let it keep a copy (above). Its name and time are sealed in, so a box can't stand in for another record or a later change. `packages/study/src/vault.ts` has the lock, and `sync.ts` there has the exchange.
- **The gateway sees** which record changed (`note/01J…`), when, from which device, and how long the box is. Never what it says.
- **The later change wins**, and the server's clock settles arguments about time. One exception: something hidden from agents on any device stays hidden. A deleted record travels without its words.
- **A new device gets the key from the one that lets it in**, locked for a key pair the new one made (X25519). The gateway carries the locked key once, in the answer to the winning poll.
- **Owners only.** A device let in by a web page alone gets agents' work but not the study. One that logged in is an owner, and still needs the key.
- **`study_key`** in a device's status names the key (never the key itself), so a device can tell that it hasn't got it and say the study is locked. It never makes a new key by itself where there's a study already.
- **It's one switch.** Turning it off erases the copy here, and each device stops when it next asks (`sync_off`). Turning it on starts a new `epoch`, so every device sends everything again.
- **It's apart from what agents read.** That is a second, open copy, sent only with consent and never with hidden notes (`POST /app/v1/study`).

## Limits

Nobody using the app should ever meet one. They keep a stranger from running up a bill.

- **A minute.** `ratelimits` in `wrangler.jsonc`. Five go by the connection, and two by the account: 600 requests from its devices and 240 from its agents. Each Cloudflare location counts by itself.
- **A day.** `src/limits.ts`. Emailed codes, new accounts, AI apps that register and bytes of study are counted for each connection, and the first three for everyone together. One small Durable Object (`Meter`) keeps each count, under a keyed hash, and forgets it a day after it started.
- **An account.** 512 MB with everything in it (`src/sync.ts`), and 20,000 pieces a day read by the search model (`src/find.ts`). Past that, things are still found by their words.

`DAY_LIMITS` in `wrangler.jsonc` multiplies the day's limits: `"2"` doubles them and `"0"` takes them away. When everyone together reaches one, the log says "today's limit for everyone has been reached", so raise it before a launch that could bring thousands of people in a day. `node scripts/limits-smoke.mjs` plays a stranger against a local copy.

## Sharing with a link

Verses are shared as an address on the website (`biblecli.org/read/bsb/john/15/4`), and the gateway has nothing to do with it. A note, a report, a reading plan or a question is somebody's own, so sharing one makes a copy of it here.

- **The copy is locked, and the key is only in the link.** `https://biblecli.org/shared/note/<id>#<key>`: browsers don't send what comes after the `#`, so neither the website nor the gateway ever gets it. Whoever has the whole link can read the copy, and nobody else can, us included. `packages/study/src/links.ts` has the lock, `sharing.ts` there what goes in the copy and what's left out.
- **It's a copy of one moment.** Changing the note afterwards changes nothing that was shared. Sharing it again puts a new copy under the same link.
- **It holds no Bible text**, only which passages it's about. The website and the app look those up, so nobody can be sent a verse that says something else.
- **Stopping is at once.** Each link is one Durable Object (`SharedPage`), and stopping deletes what's in it. Deleting the account stops all of them.
- **The gateway sees** that an account has shared something, when, and how long it is. The label its owner sees in the list is locked with the study key.
- **Limits:** 1,000,000 characters each, 500 links and 50 MB for an account (`SHARED_LIMITS`).

### Taking down a shared page

We can't read what's shared, so this is for a link someone has reported and sent us whole. The id is the part between `/shared/<kind>/` and the `#`:

```sh
npx wrangler kv key put --binding OAUTH_KV --remote "taken-down:<id>" 1     # nobody can open it any more
npx wrangler kv key delete --binding OAUTH_KV --remote "taken-down:<id>"    # put it back
```

It can take a minute to reach everywhere. Its owner still sees it in their list, and a new copy under the same link stays down too.

## Live cards

While an agent works, the iPhone's lock screen and Dynamic Island show which one, its latest step and how many it has taken (`src/live.ts`, `src/apns.ts`, and in the app `modules/live-card` and `src/widgets/AgentAtWork.tsx`).

```
 iPhone                               UserStore                                 Apple
  │ PUT /app/v1/live {start_token} ──▶ live[device_id]
  │                                    2nd step, or a save ─▶ alarm ──────────▶ start
  │ ◀─────────────────────────────────────────────────────────────────────────── the card opens and iOS wakes the app
  │ PUT /app/v1/live {update_token} ─▶ live[device_id]
  │                                    more steps ─▶ alarm, 3 s apart at most ─▶ update
  │                                    150 s with no step ───────────────────▶ end
```

- **Nobody tells us an agent has finished**, so a card closes after 150 seconds of quiet. It closes at once, or stays for five minutes when something was saved or waits for an OK. If the last push is lost, the card's stale date makes it look finished a minute later.
- **An agent never waits for Apple.** Logging a step writes it down and sets the Durable Object's alarm. The alarm does the sending.
- **What goes through Apple:** the agent's name, the step in words ("Searched by grammar") and the count. Never what was asked for, found or saved. The smoke test checks it.
- **Test builds** have their own server at Apple. The gateway tries the other one when a phone's address isn't known, and remembers which worked.
- **Not tried against Apple yet.** Everything up to Apple's door is covered by tests, with a stand-in. Apple takes pushes over HTTP/2 only, so check that `fetch` from a deployed Worker reaches it before counting on this.

## Current reading (device linking + live context)

The contract is `@bible-cli/api-schema` `sync.ts`. Another device joins an account with a device-code flow. The browser half below is for the test account. In production a device that's already in approves with `POST /app/v1/link/approve`, and `GET /link?code=…` is a page with one button that opens the app. The app then asks which of three codes the new device is showing, because someone who was only sent a link can't see one.

```
 app                                 gateway                                    browser (user)
  │ POST /app/v1/link/start ───────▶ LinkBroker[code] = pending,
  │   {device_id, device_label}        SHA-256(poll_token), 10 min TTL
  │ ◀─ {code K7QF-2M9X, poll_token, verification_url, interval 3}
  │ shows code + opens URL ─────────────────────────────────────────────────▶ GET /link?code=K7QF-2M9X
  │                                                                           sign-in stub (session cookie, Path=/link too)
  │                                                                           "Link this device to Bible CLI: iPhone"
  │                                  LinkBroker → approved (userId) ◀──────── POST /link {code, decision, csrf}
  │ POST /app/v1/link/poll (every 3 s) ▶ pending … approved → consumed (once)
  │                                    mint bcli_dev_<b64url(userId)>_<43>,
  │                                    UserStore[userId].devices ← SHA-256 only
  │ ◀─ {status: approved, device_token, device_id, user_display}
  │ PUT /app/v1/reading-context ────▶ UserStore[userId].reading_context[device_id]
  │   (on navigation + every 2 min in the foreground)
  │                                                       agent ─▶ get_current_reading → CurrentReading
```

- **`LinkBroker`** is a Durable Object per code (`idFromName(code)`), not KV: the app's polls and the browser's approval can hit different locations and must agree immediately. An alarm wipes it a minute after expiry. Codes are 8 characters from `ABCDEFGHJKMNPQRSTUVWXYZ23456789` (no 0/O, 1/I/L), drawn without modulo bias.
- **The device token is minted on the winning poll, not on approval.** The broker flips `approved → consumed` with no `await` between the read and the write, so exactly one poll gets it. The worker then mints the token and stores only its hash. No plaintext token is ever at rest. If that one response is lost, the app relinks.
- **A wrong `poll_token` always reads as `pending`.** It never sees `approved` or `denied`, and an unknown or expired code reads as `expired`. Poll tokens are compared as SHA-256 digests in constant time.
- **CSRF on `/link`:** the approval form carries `HMAC(SESSION_SECRET, "link-csrf:<userId>.<exp>:<code>")`, so it's bound to the session and the code. The cookie is `HttpOnly; SameSite=Lax` (and `Secure` on https). It's issued twice, once for `Path=/authorize` and once for `Path=/link`, rather than widening it to `/`. The page is anti-framed like the consent page. It shows the code to compare with the app, and warns against approving codes someone sent you.
- **Device-token auth** (`/app/v1/*` only): the token's user id is a routing hint. The gateway goes straight to that user's `UserStore`, which checks the hash and revocation in the same DO turn as the operation. That's strongly consistent, with no KV. A forged hint just lands on a DO that doesn't know the hash. `/mcp` refuses anything `bcli_dev_`-prefixed, and `/app/v1/*` refuses anything that isn't.
- **One active token per `device_id`.** Relinking the same install revokes the old token and clears that device's context. Unlink revokes and deletes the context. The same `device_id` under a different user is a separate device in that user's store.
- **Ordering:** each device keeps a `seq_floor`, the highest `seq` seen. A PUT is applied only if its `seq` is above the floor, and otherwise gets `accepted: false`. The floor survives DELETE. DELETE also accepts an optional `{seq}` (a gateway extension, not in the contract yet) that raises the floor, so a delayed older PUT can't switch sharing back on after the user turned it off.
- **Validation** (PUT): `device_id` must be the token's device (403). Book 1–66, chapter within the book, translation in `READING_TRANSLATIONS`, and `app_state` must be `foreground | background`. Selected anchors must sit inside the chapter (verse 0–176), with `start ≤ end` and at most 50 verses in total. `opened_at`/`seen_at` must be ms epoch, `seen_at ≥ opened_at`, and at most 5 minutes ahead of the server clock. `seq` must be a positive integer. Unknown fields are ignored (a newer app can talk to an older gateway) and never stored. The PUT also updates the device's label and sets `sharing = 1`.
- **Nothing is kept without consent.** The app doesn't send the page until the user has agreed that agents may read their study. If an older app does, it's checked and then dropped. Withdrawing consent clears every device's page, and agreeing again doesn't bring it back: the app sends the page it's on.
- **What agents get** (`get_current_reading`, `get_reading_context.current`): the context of the active, sharing device seen most recently. Age comes from `min(seen_at, received_at)`, so a client clock running ahead can't make it look fresh. Status is `live` up to `READING_STALE_AFTER_S` (10 min) and `stale` after it. With no context, it's `off` if any linked device turned sharing off, else `none`. Each status has a `note` written for the agent, e.g. *"User is reading John 15 (BSB) right now and selected John 15:4–5."*

### Data exposure

| Who | Sees |
|---|---|
| Agents | `ref`, book number and name, chapter, translation, `selected` (formatted ranges), `app_state`, `opened_at`/`last_seen_at`, `age_seconds`, `stale`, `device_label`, `note`. Gated by consent and the agent's `current_reading` access. |
| Never agents | Verse text (the app never sends it), notes, highlights, device ids, tokens. |
| The gateway stores | Per device: id, label, token **hash**, created/last-seen/revoked times, sharing flag, `seq_floor`. Per device, one context row (the fields above + `seq`, `received_at`). Overwritten on every update, so there's no history. Kept only with consent. Deleted on DELETE, unlink, relink and when consent is withdrawn. |
| Activity log | `get_current_reading` + status only (`ok`, `consent_needed`, `access_off`), like every other tool. |

## Design notes and decisions

- **Same Worker, split roles.** The Worker uses `OAuthAuthorizationServer`, not the combined `OAuthProvider`. That lets `/mcp` do its own authentication: PATs and OAuth tokens share one code path and one 401 contract. OAuth tokens are checked with `validateToken(<origin>/mcp, token)`, which enforces the audience (RFC 8707).
- **Which metadata URL the 401 points to.** The plan specifies the root `/.well-known/oauth-protected-resource`, and that's what the 401 advertises. The RFC 9728 path-inserted `/.well-known/oauth-protected-resource/mcp` serves the same document, for clients that build the URL themselves.
- **Scopes stay coarse** (§5.4). Every grant gets the single scope `mcp`, plus `offline_access`. The real policy (mode, data access, limit) lives on the agent record in the Durable Object. A mode change applies on the next call, without reconnecting.
- **Agent records.** Allow on the consent screen creates the OAuth agent record (`kind: oauth`), one per user per OAuth client. Re-authorizing updates that record's mode. A CIMD client shares one `client_id` across installations, so two installs of the same CIMD client for one user map to one agent record. The grant props carry `{userId, agentId}`, and revoking the agent returns 401 on the next call.
- **PATs.** The Durable Object stores only the SHA-256 hash and the last 4 characters. KV holds just the index `pat:<hash> → userId`. The Durable Object stays authoritative for revocation and expiry, so a revoke takes effect immediately, despite KV's eventual consistency.
- **Daily limit.** It counts *saved* items per agent per local day. The time zone is in DO settings and defaults to UTC until the app syncs the device time zone. Approval-mode items are always `pending_approval` with reason `mode`.
- **Questions board storage.** Questions live in their own `questions` table. Every board write by an agent also leaves an `items` row (kind `question`, `question_move` or `question_answer`). For a saved write, that row is the ledger entry the daily limit counts. For a parked write, it's the pending item, and the board is left untouched. The research item that `save_as_research` files is written with `counts_toward_limit = 0`, a column the DO adds to existing databases on startup. A pending `create_question` already has the `qst_` id the question will get when it's approved.
- **Agents can make widgets but can't see them.** There's no tool that lists a person's widgets, and they're not in the readable copy. The gateway remembers only the ones agents made through it, so `replaces` works. The phone decides what a new version does to the old one.
- **Read tools** return the user's own study data together with what agents saved, each with its `source`. Pending and hidden items are never returned.
- **`app_url`** is `<origin>/app/<kind>/<id>`. It belongs to the app: a phone that has it opens the item there. Anywhere else it's a page with one button. An AI app that shows links in a browser of its own gets that page on an iPhone too, and there the button leads to the same address on biblecli.org, because iPhones open an app without asking only from a link to another site (`buttonFor` in `src/connect.ts`). `packages/study/src/openLinks.ts` says what each address opens, for the app, the server and the website.
- **Upstream cache.** Upstream tools and instructions are cached for 10 minutes, in isolate memory plus the Cache API (the Cache API is a no-op on workers.dev). If a refresh fails, the stale copy is served. If upstream is down with nothing cached, `tools/list` returns the user tools only, and Scripture calls return an `isError` result.
- **Activity log.** It stores timestamp, agent, tool name, status and result count only. It never stores arguments or content.
- **What was read.** For a week, `studied` has the tool and the chapters that came back whole from `read` and `passage`, for each agent. It's where the line “Seen by Bible CLI. Read whole: …” comes from, which goes first in what a report, research or an answer was made from (`src/studied.ts`). It never has words, searches or anything of the user's own.

## Known gaps

- **Apple's messages aren't listened for.** Apple can say that someone ended the login in their settings or deleted their Apple Account. The next login with it fails on its own; the row stays in the list until it's taken off.
- **Passkeys are for the iPhone app.** The web pages and Android don't offer them yet.
- **The key handover trusts the gateway for one thing:** that the public key it shows came from the new device. A gateway that had been taken over could swap in its own at that moment. Fixing it means comparing a short check made from the key on both screens.
- **Signing a device out doesn't change the study key.** The device can't fetch anything more, and it keeps what it had.
- **CIMD isn't exercised.** The library supports it, and it's enabled and advertised (`client_id_metadata_document_supported: true`, with the `global_fetch_strictly_public` flag set). It hasn't been tested end to end, because local dev has no public HTTPS client metadata document to fetch.
- **No redirect allowlist.** DCR accepts any compliant redirect URI: https, or http on loopback, per the library's rules. The approval screen shows where access will be sent.
- **No OpenAI domain verification.** The token path comes from the OpenAI portal. Not served yet.
- **No `openid-configuration` alias.** Only RFC 8414 metadata is served.
- **Time zone.** The daily limit's day is UTC until the app sends the device's time zone.
