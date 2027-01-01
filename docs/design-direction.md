# Design direction: Open Light (2026-12-22)

The app wears the Open Light brand. Open Light is the official Bible CLI brand,
and it's shared with the website. The rule for this app is that someone who has
seen the posters opens it and knows it's the same thing, and that it's still a
calm place to read the Bible for an hour.

This replaces the oxblood and parchment look from 2026-11-04. The interaction
patterns from that round are kept, and they're listed below.

| Reader | A held word | Choosing a book | Questions |
|---|---|---|---|
| ![](open-light/reader.png) | ![](open-light/word.png) | ![](open-light/picker.png) | ![](open-light/questions.png) |
| **Night** | **Plans** | **Agents** | **Welcome** |
| ![](open-light/night.png) | ![](open-light/plans.png) | ![](open-light/agents.png) | ![](open-light/welcome.png) |
| **Following a link** | **Cross-references** | | |
| ![](open-light/landing.png) | ![](open-light/refs.png) | | |

## The idea

The mark is an open Bible that is also a sunrise: 66 pages fanned out flat side
down, 39 on the left and 27 on the right, with a text cursor standing between
the Testaments. In the app, that drawing does work:

- **Choosing a book.** The fan is a dial. Slide a thumb along it and it clicks
  once for every book, with a firmer click between Malachi and Matthew. It sits
  at the bottom, where a thumb reaches, with the book and its chapters above it.
- **Holding a page.** Rest a thumb on the fan for a third of a second and the
  pages there part, the way you'd open a book with a thumb: three on either side
  get wide enough to carry their names, and the rest close up to make room. Slide
  among them, rest somewhere else to open that part instead, and let go to close
  it. It works on every fan that chooses a book. The small ones have no names.
- **A held word.** The fan lights up where that Greek or Hebrew word is used, a
  yellow line for each book, longer where it's used more. Slide along it to
  read the counts. The numbers come from the original-language pack.
- **Reading so far.** In Plans, each page fills as you read chapters of that book.
- **Search results and cross-references.** The fan shows which books have a match,
  or which books a verse is linked to. In search it also chooses: slide along it
  or tap, and it stays on that book and the list below shows only that book. It
  settles on a book that has something when there's one within two pages. Sliding
  up and down works at the very ends; anywhere else, that scrolls the page.
- **Empty screens and launch.** The fan waits unlit where there's nothing yet,
  and opens when the app starts.

## Fields

A screen is one flat field of color, and the field says what you're doing.

| Field | Used for |
|---|---|
| **Gold** `#f4b13e` | Arriving and choosing: launch, the book picker, a hero card |
| **Linen** `#f3ecdd` | Reading, and most of the app |
| **Night** `#12131c` | Greek and Hebrew, the panel for a selected verse, the tab bar |

Rules that keep it readable:

- Text on gold is always night (9.9:1).
- Gold is never text or a thin icon on linen (1.6:1). There it's a fill or a
  thick line, and the ink is night.
- Amber `#c97a14` is only for the cursor on light backgrounds.
- The rays are never red. Below 96 px, use the ten-ray cut.

## Themes

The stored keys are still `light`, `sepia`, `dark` and `system`. On screen they
are **Linen**, **Lamp**, **Night** and **Auto**. Night has no large gold fields,
because it's for reading in the dark: gold is ink and small fills there.

## Type

| Face | Used for |
|---|---|
| **Compass Sans** | Headings, names of things, buttons, tab names |
| **Plot Mono** | References, Strong's numbers, counts, version codes. It has one case, so never use it for anything to be copied or typed |
| **Figtree** | Sentences in the interface |
| **Literata** (or Inter, or Georgia / Noto Serif) | Bible text and Greek |
| **Noto Serif Hebrew** | Hebrew, with vowel points |

Compass Sans and Plot Mono are the brand's own drawings. `scripts/brand/build-fonts.mjs`
turns them into the TTF files in `assets/fonts`. Compass Sans has no
`# $ @ % * = < >`, and Plot Mono has no `$ @ [ ] { }`. The phone's own font fills those in.

Every size follows the phone's text setting. Pills, tabs and buttons stop
growing at 1.35 times and headings at 1.5 times. Bible text has no limit.

## Never by color alone

| Thing | Color | What else tells it apart |
|---|---|---|
| Highlight | the first five are gold (`amber`), scarlet (`rose`), green (`sage`), blue (`sky`) and purple (`lilac`), and yours can be any place on the fan | a notch: one ray of the fan, where its color is on it |
| Anything an agent made | gold on night, in every theme | square tile with the agent's letters and a cursor, plus the agent's name |
| Question: Inbox | gray | open ring |
| Question: Researching | page ink | half-filled ring |
| Question: Answered | gold | full disc with a check |
| Sharing your place: on | gold on a night disc | broadcast waves |
| Sharing: off | gray, solid outline | crossed-out eye |
| Sharing: offline, will retry | gray, dashed outline | broadcast waves |

The notch is the only mark a highlight has. It sits beside the verse number on
the page, where the color stands alone, and it's cut into the edge of every
swatch that's large enough to show it. There are nine, from flat on the left to
flat on the right. A small dot with its name beside it (the journal) is plain.
People still give the five colors their own names, and agents still receive them.

**The fan is the color wheel.** Its 66 pages run from gold through scarlet,
purple, blue and green, and each comes in four shades. The five stand at their
own places on it, and the rest is mixed between them (`packages/open-light/src/hues.ts`),
so any color can be read on in every theme. People make as many highlights as
they like. The first five in their order stay in front, and one small fan at the
end of the row opens the rest, so marking a verse is still one tap. One that's
put away keeps its color and name on what's marked.

A **blinking cursor** means an agent is working right now. Nothing else blinks.

The cursor also marks **where you landed**. Follow a link to a verse and a still
cursor bar stands beside it until you tap a verse or move on. It's a line in the
margin, not a tint, so it never looks like a highlight.

## Motion and touch

- Things open the way the mark does: pages fan out from the cursor.
- With Reduce Motion on, the fan and the launch cover appear already open and
  the cursor doesn't blink.
- All touch feedback is in `src/lib/haptics.ts`: a click per book, a firmer one
  between the Testaments, a soft one when a mark lands, a firm one when a word opens.
- Touch targets are at least 44 pt. Smaller-looking pills have extra touch area.

## Patterns kept from the first design

These are common to most Bible readers, so people know how to use the app on day one.
Nothing visual is copied from another app, and no other Bible app is named in ours.

| Pattern | In Bible CLI |
|---|---|
| Bottom tab bar | **Bible · Journal · Questions · Plans · Agents**, as a floating pill. Every tab shows its name, and a gold pill slides to the current one |
| Header book and chapter picker | "John 15" opens the picker: a chapter grid over the fan, or a list (Traditional / Alphabetical, with a filter field) |
| Version pill next to it | "BSB" opens Versions |
| Airy reader | Large serif text, section headings, paragraphs and poetry indents. The header and tab bar slide away as you scroll |
| Display settings | **Aa** sheet, with **Interlinear** and **Split view** first, since those are what you turn on and off as you read. They're switched there and in **All tools**, and nowhere else |
| Tap a verse to select | A tint behind the verse. Tap more verses to extend it |
| Panel for selected verses | Replaces the tab bar. Beside the reference: Listen, close, and Remove when there's a highlight to take off. Then the first five highlights and the small fan that opens the rest, then **Ask AI**, **Note** and a microphone, then two even rows of tools: Interlinear, Cross-refs, Compare and Listen over Copy, Share, Poster and Widget. A verse the panel would cover moves up into sight |
| Press and hold a word | Works the same in every translation. The verse in Greek or Hebrew runs along the top of a night sheet, a tile for each word with its English under it, and the word you held is open beneath: how it sounds, what it does in this verse, what it means as numbered senses, Strong's definition and the words related to it, how this translation puts it, and every place it's used. The long lexicon entry is folded away. The verse scrolls above the sheet and back when it closes. A tap on the page behind closes it |
| Press and hold a name | The same sheet, with one card over the Greek or Hebrew: who it is or where it was, in a line and a sentence or two, and it leads to their page in Around this passage. The word says which James it is, so the page never guesses from the English. Two rows when it could be either, or when it’s a tribe and the man it came from. No name is marked on the page. It works without the Greek and Hebrew too, which then ask to be downloaded under it |
| Where a word is used | The fan and the book chips under it are one choice: slide to a book or tap one, and it stays chosen and the verses below keep to it. A way of putting the word can be chosen as well |
| English with no word behind it | Say so in one line and show the verse's words. Never guess: in the KJV, WEB and ASV the match is worked out, not given |
| Swipe between chapters | Paging across all 1,189 chapters, plus round previous and next buttons |
| Links to a verse | Search, the journal, questions, word counts and cross-references all open the reader at the verse itself. A **Back to…** pill returns to the exact place you left, and so does Android's back button |
| Search | One bar, offline. Say what you remember and the **closest match** comes first, then what it could also be. A single word shows the fan first, and every verse that has it. Slide along the fan and it stays on the book you leave it on, with only that book's verses below. If it has none, the nearest books that do are a tap away. Typing a reference offers to go there, and a name has one row over the verses that leads to who or where it is. A word that's also somebody's name, such as "sin", has none. How it works, and how often it's right: [`packages/scripture/tools/search`](../packages/scripture/tools/search/README.md) |
| Reading plans | A card with today's reading, a way to mark it read, and how far along you are. A tap opens the whole plan |
| Listening | A voice reads the words on the page: David for the KJV, Barry Hays for the BSB. For a translation with no voice of its own, it's the one you chose last. Choosing a voice while listening carries on at the same verse. A voice that's most likely a computer's says so where you choose it. **Full screen, the words light up and rise as they're said**, as they do on the watch and from the same times (`src/listen/words.ts`). A line is what's said in one go, and is cut to fit one row. The fan is small there, because the words are the page. A tap on a line plays from it, and if you scroll away it leaves you there for a moment |
| Cross-references | From the verse panel: the linked passages, strongest first by OpenBible.info votes, under a fan of the books they're in |
| Onboarding | Welcome, Greek & Hebrew download, which AI you use and what it can do here, explicit consent with two buttons of equal weight, then reading. No account needed, and no AI either: without one, the tour and the consent step are left out |

## Reading plans

The card in Plans stays short: the plan's name, the day, today's chapters and one
gold button. Everything else is on the plan's own page.

- **The page** has what the plan is for, today's reading, and every day of it, by
  book when there are several. Any day opens to show what's in it, and you can go
  back to it or skip ahead.
- **An agent picks parts and the app draws them**, the way widgets work: words
  about the plan, a title or note for a day, and things to do after
  reading. A question, something to write about, a prayer with a list of people,
  or a verse to remember. None of it is needed, and a plan without it looks finished.
- **What's asked comes after the reading.** Marking a day read goes to it, from the
  card, the page or the end of the day's last chapter. A day with nothing to do
  just goes on to the next one. Nothing is ever marked as skipped or missed.
- **What you write is yours.** It's kept as you type, in your journal, with who can
  see it right under the words. Taking out what an agent added, or deleting the plan,
  leaves your writing alone.
- **A verse to remember** can be covered down to its first letters, and shown again.
- **A few plans are ready to start** (`packages/study/src/ready.ts`), so nobody has to
  think one up: a name and a line each, and "Something else" at the end for a
  passage and a pace of your own. Agents can start the same ones.
- **When a day has readings in different places**, the end of one goes on to the next,
  and the box there says which of the day's readings it is.
- The desktop app has the same page. The terminal shows all of it with
  `bible plan show`, and doesn't have a place to write yet.

## Questions board

A list the user leaves for their agents: **Inbox → Researching → Answered**.

- **Phones:** one column per screen. Swipe, or tap a column's name. Tablets show all three.
- **Cards:** the state's shape on the left, then the question, its passages and a
  note count. An answered card adds the agent's mark, name and the start of the answer.
- **Ways in:** the panel's **Ask AI** tags the selected verses, and a question typed
  there is kept here whether it's sent or saved for later. The + and the button under
  each column add questions too.
- **Data model:** questions are their own record. Notes link to a question by
  `question_id`. An agent's answer can also be saved as research
  (`answer.research_id` ↔ `research.question_id`).

## Notes

- **One text, three ways in:** type, talk or scan a page. Scanning is done by the phone, and
  keeps paragraphs, bullets and numbers. The picture is let go of once it's read.
- **Formatting shows as you type**, on the phone and the computer: headings, bold, italic,
  bullets, numbers and crossing out. What's kept is Markdown, so every app and agent can
  read it. A note this can't show without losing words opens as plain text.
- **An agent may lay a note out**, never reword it: the server counts the words and turns
  down a layout that drops or adds any, beyond a few for spelling. The note says who did it,
  with **Put it back how it was** beside that.

## Find a page

The camera reads a page of any English Bible, or a reference on a slide, and opens it here.
It's found from the words on it, on the phone, so it works offline and with a Bible we
don't have. When it isn't sure, it asks which one. How it works, and how often
it's right: [`packages/scripture/tools/page`](../packages/scripture/tools/page/README.md).

## Around a passage

What's true of a passage and doesn't change: where it is, when it was, who's in it and
what it echoes. The page of the Bible stays plain, and this is one press away from it.

- **It opens on a picture, and the chapter decides which:** a map, a timeline, a family or
  its echoes. The switch over it has only the ones that chapter has, so nothing is ever empty.
- **A picture is for touching.** Drag the year and see who was there then. Touch a name and
  the tree moves to it. Touch an arc and read the two verses.
- **Everything in a picture is in words under it**, at whatever size somebody reads. The
  picture keeps its size, because it has to fit, and the words grow.
- **Every fact leads to where it was read.** A family tie has its verse, a date has its note
  or article, a place says how sure anyone is, and a photo says who took it. Claude put the
  lists together from those sources, so they say nothing a source doesn't.
- **Where scholars differ, both are shown.** The Exodus has two dates side by side. A dashed
  line, "about" and "perhaps" say when nobody is sure.
- **A journey is a line with stops.** A stop is a place the text says they came to, and it has
  its verse. Going on moves a gold stretch along the line. The passage's own part of the way is
  dark and the rest is thin, and the line is broken where nobody can say which way they went.
- **The gold line in a family leads to Jesus.** Gold words in an echo are the ones both
  verses have.
- **A find is a photo with what it does and doesn't show.** It stands in a row under the
  picture, and only on passages that have one. "How sure we are" is on it whenever scholars
  differ, and nothing that may be forged is here.
- **Browsing needs no passage.** One button on the empty Search page leads to all of time, everybody
  and everywhere the Bible names, the finds and the journeys, and each of those to the pages above.
  In all of time, Earlier and Later go on from one picture into the next. The lists start with the
  ones named most, because those are the ones people know.
- `packages/facts` has the dates, the families and the journeys, `packages/study-notes` the echoes,
  `packages/finds` what was dug up, and
  `packages/scripture/src/pictures.ts` picks which comes first. They only say where
  things stand, so any of our apps can draw them.

## Getting to know an agent

First a tour that says what an agent can do, then trying it with your own.

- **The tour** (`components/tour/Tour.tsx`) is five scenes on one night stage: it looks
  things up, you mark a verse, it finds that again, what it makes comes back, and you
  decide what it sees. **Your study** stays in place under the middle three, so you watch
  one collection fill up and get used.
- **It's an example and says so.** Nothing in it is saved and no agent is asked. Its
  verse, word count, renderings and references are the Bible's own data.
- **It's shown once, when it's useful:** in the welcome after you pick an AI, or on the
  way to connecting your first one. After that it's under Agents → What an agent can do.
- **It comes before consent and never stands in for it.** Consent keeps its own words and
  its two equal buttons.
- **Try it** (`app/try/[id].tsx`) is the real thing. Each card holds a message for your
  agent, and shows each command as it runs. It's ticked only when the agent has
  really run what the card is about: not when it was turned away, and not when it
  found nothing. `packages/study/src/tries.ts` holds the messages and that rule.
- **A card that can't work yet says why** (no consent, turned off, read only, nothing kept
  yet) and leads to where you'd change it. The agent isn't sent to be turned away.

## Study reports

A report is a piece of research an agent lays out, not only writes. It shows in the
chat where it was made and stays in Journal → Research.

- **The agent picks the parts, the app draws them.** The parts are text, one idea,
  Scripture, versions side by side, a Greek or Hebrew word, threads between
  passages, an outline, a table, and questions. There's no free layout and no code.
- **The Bible text is never the agent's.** It names a passage or a Strong's number,
  and the gateway fills in the words and the counts. The app reads them from its own packs.
- **How sure it is** has a line and a word, so it never depends on color:
  solid for *observed* (it's in the text), dashed for *pattern* (it was counted),
  dotted for *inference* (it's a reading of the text).
- **The cover** is the only gold on the page, with the fan lit at the passages it's
  about. At night the cover is night, like every other gold screen.
- **A new version** takes the old one's place in the list. The old one stays a link away.
- `packages/api-schema/src/report.ts` defines the parts, `packages/report-view` draws
  them in a chat, and `apps/mobile/src/components/Report.tsx` draws them in the app.

## In a chat

What an agent shows in somebody's chat app is a card from their own Bible, and it
looks like it: linen, night and gold, whatever the chat around it looks like.

- **A card stands where the answer needs it.** It's a verse, a word, what the Bible says
  somewhere, someone or somewhere it names, one story side by side, something they kept,
  today's reading, a quiz, or a change that was made. An agent passes references and
  names, never the words of a verse.
- **It fits on one screen and opens from there.** What there's no room for is behind one
  button that says how much there is ("All 54 verses in 12 books"). The rest opens on the
  whole screen where the chat has one, and in place where it doesn't.
- **Gold is still what's on or chosen**: the tab, *Then* or *Today*, the words that were
  looked for, the verse being read out. The play button is gold only while it plays, and a
  gold line follows the verse.
- **Whose it is shows.** An agent's mark stands by what an agent wrote. What somebody writes
  on a card is theirs, and is kept as theirs. A change says who made it and can be undone
  from the card.
- **A map is a drawing with words on it.** The names are text, so they stay readable at any
  size, and a narrow map leaves some out so none lie over each other. A pin is filled where
  a place is known, and only an outline where it's a suggestion. Numbers tie the pins to
  the list under them. A region is soft at its edges, because its edges moved.
- **Not knowing is said out loud.** How sure anyone is of a place is the first line under its
  name, and "perhaps" stands before a family tie the scholars weren't sure of. Where a name
  is a reading of the text, there's no pin.
- **No streak and no hurry** in a quiz or a verse to learn. A wrong answer is "not quite",
  with the verse under it, and the end says how many were right and what to look at again.
- **It lives inside somebody else's page.** ChatGPT writes its own names on ours (`dark`), sets
  its own font on the body, and draws the frame with no width before it opens it up. So no
  style here is named after how a chat looks, the font is set below the body, and what fits
  is worked out again once there's room.
- `packages/report-view` draws all of it. `packages/facts` has the people, places and maps,
  with where each came from, so the app can draw the same ones.

## Your devices

- One list of the phones and computers a study is on, in Settings and on the Agents tab.
  It says which one you're holding, and any of the others can be signed out from it.
- **A device lets the next one in.** The new one shows a code and the other asks about it
  by name, with the switch for sharing the study in plain view. Opened from a link, it
  asks which of three codes the new one is showing.
- **Save my study to my account** is one switch for all of them. It's on unless you turn
  it off, and its line says how it stands: saved just now, can't reach Bible CLI, or
  stopped and why.
- Words: a *device* is any of them, a *phone* only when it's the one in your hand.
  It's "in step", not "synced".

## In the terminal

- **One field for each window**, the same three. The bar across the top is gold, and the
  page under it is linen or night, whichever the terminal already is.
- **One gold thing at a time.** The bar, then the mark beside the verse you're on.
  Keys and references are gold on night and amber-brown on linen, never gold on linen.
- **The logo is drawn in half blocks**, ten rays and the cursor, on the start page only.
- **The last line says what the keys do**, the most useful first. The last one is always
  the way out, however narrow the window.
- **A blinking cursor means an agent is working**, here too.
- What an agent did is told in plain words ("Looked up the Greek word G3306"), quieter
  than the answer. A report has a gold line down its side.
- Nothing is chosen for you when a choice matters: sharing is 1 or 2, and neither is lit.
- In a pipe there's no color and no page. `--json` is for programs.

## On a computer

- **The rail is night, in light and dark alike**: the rooms in the phone's order, then your
  talks. What's on is a gold fill with night ink.
- **The page and the talk sit side by side**, and the line between them moves. When there
  isn't room for both, the talk covers the page, and going anywhere puts it away.
- **What a talk is about shows under the field you type in**, as a reference you can take off.
- Links, words, translations and notes open beside the page, or under it when it's narrow.
- Every room has a key, the same ones in the Go menu: ⌘1 to ⌘5, ⌘K to find anything, ⌘L for
  a passage, ⌘J to ask.
- A page only counts as read once somebody can see it: not behind the welcome or a talk.
- It says once, in About, that the talks run on a fork of T3 Code, with its license. Its
  name and mark aren't used for ours anywhere else.

## Open by default

Everything starts on, so an agent has as much to work with as you do, and each of
these can be turned off. The one thing that's asked is
the agreement that agents may read your study, because it leaves your devices in a
form they can read. Nothing is shared with us beyond that.

- **Your study is saved to your account** from the start: the switch for it is on the
  welcome's last page, already on, and in Your devices after that. It's locked before it
  leaves the device, and with a login we keep the key, so that logging in is all it takes
  (docs/one-study.md). Someone who had the app before is told first, and it starts
  when they close that page.
- **New notes start visible** to agents, prayers too, once you've agreed. Any note can be
  hidden, and **Agents can see new notes** in Settings changes how they start. Whoever
  agreed when prayers started hidden keeps that until they agree to the newer wording.
- **Every report is kept** in the Journal. **Keep every report** turns that off.
- **A question typed while asking** goes on the Questions board, sent or not.
- **Back up my data** writes one readable file that isn't encrypted, and the
  settings row says so. Restoring only adds what's missing. It never turns
  sharing on, and a note that is hidden stays hidden.

## Where it all lives

- `apps/mobile/src/theme/tokens.ts` holds every color, typeface, size, space
  and radius. Screens read them through `useTheme()` and never hard-code a color.
- `apps/desktop/overlay/apps/web/src/bible/look.css` holds the same for the desktop app, and hands its colors to T3 Code's own parts.
- `<Field field="gold">` or `<Field field="night">` puts a screen on another field.
- `packages/open-light` has the fan's and the threads' geometry, shared with the chat view. `src/components/brand.tsx` draws the fan.
- `src/components/marks.tsx` draws the highlight swatches, question states and agent marks.
- `packages/open-light/src/icons.ts` has the icons, one line each. The Bible's is the logo itself, filled in.
- `scripts/brand/build-art.mjs` makes the app icons, splash and welcome art from the brand library.
- `apps/gateway/src/html.ts` and `brand.ts` give the sign-in and approval pages
  the same look. They use system fonts because the pages' security policy
  doesn't allow web fonts.

## Differences from the website's app screens

The website draws the same app with sample content. The app differs where a
real product needs it to:

- The picker also has a list, previous and next buttons, and no search button.
- The reader keeps its previous and next chapter buttons.
- The panel for selected verses isn't on the website.
- Search shows its counts on a night panel, and an interlinear always has its transliteration line.
- The question states keep their names: Inbox, Researching, Answered.
- The gold fan in Plans shows real reading progress.
- Cross-references open as threads over the fan. You pick one, follow it to where it leads, and go back.

## Outside the app

- **Widgets** (`apps/mobile/src/widgets`): Pick up your Bible, Light for today (iPhone), Today's reading, Your year, Your highlights and Agents at work. `src/sync/widgets.ts` writes them, and only when what they show has changed. A widget runs apart from the app, so it can use only what's inside its function or in its props.
- **My widget** (`widgets/Mine.tsx`, `Mine.android.tsx`) shows one that you made, or asked your AI to make. A phone lets an app offer only the widgets it was built with, so this is one widget that can draw any design.
  - **A design is one to three simple parts** (`packages/api-schema/src/widget.ts`): a verse, a verse a day, words, a list, a countdown, a question, a highlight, a note, a reading plan, where you stopped, a Greek or Hebrew word, cards to turn over, or buttons into the app, in one of seven colors. An AI picks parts and never writes code. `drawWidget` decides what's shown and how large, so the maker, the home screen and a chat agree.
  - **It names passages and never holds their words.** Whoever draws it looks them up, so a widget can't misquote Scripture. A passage that won't fit whole gives its reference instead of a piece of the verse.
  - **It looks like something you press.** What a part does is a solid button: with its name on it where the part has a Medium or Large widget to itself (Read, Listen, Show it, Turn over), and a round one everywhere else. The first is solid and any others are quiet. A round button stands for the whole part, so it only shows when a press anywhere on the part goes to the same place. Buttons into the app say what they'll do now: "Listen, John 15", "Plans, Day 2: Psalm 24".
  - **The words come first.** They're never made tiny or left out for a button. When there's no room for both, the button goes; when there's no room for a verse at all, its reference shows with a button to read it.
  - **An AI shows it before it's yours.** `show_widget` draws it in the chat at every size, in any of the colors, and nothing is kept in the app until you add it.
  - **Parts of your study fill themselves in on the phone** and keep up with you. The design only says which kind, so your notes are never sent out in it.
  - **Ticks start fresh each morning.** Nothing counts them, and they stay on the widget.
  - **An AI can't change a widget you have.** It makes a new version, which takes the old one's place. If you've changed the old one yourself, you keep both. Deleting the new one brings the old one back.
  - **iPhone** chooses which design each widget shows with Edit Widget, and starts on the newest. Android has one, chosen in the app, and shows only the first part of a design, in the phone's own typeface. It can't be told how large it is, so a long verse or list scrolls inside it and nothing is cut off (`widgets/plain.ts` decides, for the widget and the maker's drawing both). Ticking and tapping to uncover are iPhone only.
- **Your year** counts the time a chapter is open and you're with it, or is playing. It stays on the phone and in its backup, stops while reading history is paused, and is never sent to the gateway.
- **Today's reading** says a day is done and what's next. It never counts streaks or missed days.
- **The live card** (iPhone, iOS 17.2 or later) is opened, updated and closed by the gateway through Apple: see "Live cards" in `apps/gateway/README.md`. The native part is `apps/mobile/modules/live-card`, because iOS wakes the app for it without starting any JavaScript.
- **Apple Watch** (`apps/mobile/watch`, put into the iPhone project by `plugins/withWatchApp.js`): five pages, one thing on each: speak a note, listen, Light for today, today's reading, and prayers.
  - **Speaking comes first.** One tap on the watch face, the Smart Stack, Siri or the Action button starts recording. A note spoken from the verse, the reading or what you're listening to is about that passage.
  - **The fan is how you get around**, as on the phone: a page for each book, then for its chapters and verses, turned with the crown or a finger. The list is one press away, and either way ends in the same place.
  - **Words light up and rise as they're said.** Each voice has a time for every word (`App/Times`, made by `scripts/narration/align.py` and `build-words.mjs`), kept inside the verse times the iPhone uses. Scroll away and it leaves you there for a moment. With your wrist down the words stay, dimmer, and light a line at a time.
  - **The crown does one thing at a time.** While it's being read the crown is the volume, as in Apple's own players, and the page can't be scrolled with it, only with a finger. Paused, the crown scrolls the words. Pressing play goes back to the line being read.
  - **Listening never needs a look.** Highlighting, noting and pausing are the three buttons under the words, and Siri does all of them. "The last verse" is the last one you heard most of, so you don't have to be quick.
  - **The whole Bible can be kept on the watch**, about 4 GB fetched over Wi-Fi, to play with nothing around. It's offered once, on the first visit, and it's the first choice after that. Only some of it can be kept too. Nothing is fetched before you ask.
  - **You can see it come.** The page says which chapter is coming, how much is here in MB and percent, how many chapters, and about how long is left. The fan is the picture of it: each book's page fills up, and light runs in along the ones coming now. When nothing moves, the light stops and the page says why. The app fetches while it's open or reading aloud, because the watch puts off what it's asked to fetch for a closed app, often until it's on the charger.
  - **It sounds the same everywhere.** The watch plays the recordings the phone plays, never ones made for its small speaker, because the same watch is heard through AirPods.
  - **The iPhone does the work.** `src/watch/pack.ts` gives the watch a small piece of the study, and `src/watch/heard.ts` keeps what comes back. watchOS can't turn speech into words, so the iPhone does. A note Siri writes down comes as words already.
  - **Nothing is lost on the way.** Notes, highlights and where you stopped listening stay on the watch until the iPhone says it has them, dated when you made them, and anything sent twice is kept once. The newer of two highlights on a verse wins. Deleting everything on the iPhone clears the watch too.
  - **What agents wait on you for stays on the phone**, where there's room to read what you're saying yes to.
- **While you speak, the fan listens** (`VoiceFan.tsx`, and `Dial` on the watch): the newest sound is in the middle and goes out through both Testaments, so you can see you're heard. The button that ends it stands where the light comes from. With Reduce Motion the pages rise and fall together.
- **Between visits**, `src/sync/background.ts` asks for a look at what your agents did about every half hour, and the phone decides when that happens.
- Everything about agents is on night, in light and dark alike.
