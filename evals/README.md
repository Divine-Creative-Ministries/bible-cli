# Study questions

Ten questions about the Bible, put to an assistant that has these tools and
nothing else, and scored from what it did. They're here because this project is
for one thing: an assistant that studies the way a careful reader does, from the
text to the conclusion. A change to the tools or to what the server says about
them should make that better, and this is how to see whether it did.

```bash
npm run build
npm run evals -- reach                          # is everything in the key where it says?
npm run evals -- ask --out .cache/evals/new     # ask, keep the transcripts, score them
npm run evals -- ask --server ../old/dist/cli.js --out .cache/evals/old
npm run evals -- score .cache/evals/new --why   # score them again, and say why
npm run evals -- open "What does Ruth 2 leave unsaid?"   # any question: read the answer yourself
```

`ask` starts the hosted server from a build and gives it to Claude Code
(`claude -p`) in an empty folder, with no other tools, settings or instructions.
It uses your own Claude account, and it costs what the questions cost: a few
cents for the smallest, and up to a dollar or so for a long study with a large
model. `--budget` caps each one. `--only`, `--model` and `--times` choose what
to ask. To compare two versions, ask both the same questions with the same
model, more than once. `--url` asks a server that's already running, and
`EVALS_TOKEN` is its token if it wants one. Point it at a practice account: an
assistant that's signed in can save things.

## What's scored

| Column | What it counts |
|---|---|
| Read | of the chapters nobody should answer without, how many came back whole |
| Found | of the passages in the key, how many the answer names, or shows on a card, and a tool gave it |
| Challenged | whether the answer names a passage that stands in the way of the quick answer, or says what an honest answer has to |
| Checked | whether it held its notes up to the text with `check_study` |
| Text first | whether it read before it asked for cross-references or notes |
| From memory | passages in the answer that no tool gave |
| Not in the text | words in quotation marks that are in nothing a tool gave. An assistant's own translation counts here too, so look before you blame it |

## What it said

On 2026-12-30, all with Claude Sonnet 5.6 in Claude Code, out of a hundred:

| Server | Runs | Read | Found | Challenged | Checked |
|---|---|---|---|---|---|
| hosted, 0.2.2 | 20 | 37 | 75 | 88 | 0 of 20 |
| hosted, with the method first | 30 | 86 | 93 | 100 | 16 of 30 |
| signed in to the app, before | 20 | 23 | 67 | 81 | 0 of 20 |
| signed in to the app, after | 20 | 76 | 88 | 94 | 11 of 20 |

It's one model, in one app, on ten questions that we wrote, so take the direction
from it and not the decimals: the same version is often ten points apart from one
round of ten to the next, and was once 25. The tools changed because of it, too. Most calls that failed
were for several passages at once, which passage, read and interlinear now take. (Ten
runs before they did are left out of the second row: 72, 93, 100 and 6 of 10.)

## What it can't say

Whether an answer is wise, or even right. The key is where the text leads, and
each passage in it has the command that finds it. It holds no commentary, and it
isn't the whole answer to any of the questions. A study that sees something new
has done better than the key, and gets nothing for it here. Read the answers too.
