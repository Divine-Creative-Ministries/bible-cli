# Search by meaning

"The man who climbed a tree to see Jesus" finds Luke 19:4, on the phone, offline, in about a
millisecond, with no model running and nothing sent anywhere.

The Bible doesn't change, so all the understanding is worked out here, once. `build.py` makes one
pack: for every word somebody might type, the verses it points to and how strongly. Searching
(`src/find.ts`) looks up each word and adds the numbers. It also strips the asking ("where does it
say that…"), finishes the word being typed, forgives typos, and listens when somebody says where it
is ("in Romans…").

## What the points are made of

| Source | What it gives |
|---|---|
| The text of the BSB, KJV, WEB and ASV | A phrase remembered from any of them |
| The BSB's titles over each part of a chapter | "Jesus walks on the water" |
| Topic votes from OpenBible.info (CC BY 4.0) | "anxiety", "four horsemen" |
| `asked.jsonl`, 29,000 searches written ahead of time by Claude Opus 5.6 | How people ask for each of the 3,170 passages, and the 9,000 best known verses said in other words. This does the most |
| OpenSearch's sparse encoder (Apache 2.0) | Other words that mean the same thing |

`asked.jsonl` has a line for each search: `[first verse, last verse, the verse it's most about, the search]`.
Adding lines is the way to make it better. Don't copy questions from `blind.json` into it.

## Does it work?

How often the right passage comes up, 24 December 2026:

| | First | In the top 3 | In the top 10 |
|---|---|---|---|
| `blind.json`, 480 searches | 90% | 95% | 98% |
| … in completely different words | 84% | 91% | 95% |
| Word search alone, on 240 of them | 3% | 4% | 4% |

`tune.json` (539 searches) is for trying things out. The two were written separately, by agents that
couldn't see this code or each other. Nothing was tuned on `blind.json`, though the first half of it
was scored once before the 9,000 verses were added, and showed they were needed. Both were written by
an AI too, so real people will be a little harder to please.

| Tried | Top 3 on the first tuning searches |
|---|---|
| A small model on the phone (MiniLM, 90 MB) | 80% |
| The same index without `asked.jsonl` | 92% |
| Both together | 93% |
| The index with `asked.jsonl` | 98% |

## Making the pack

```bash
python3 -m venv venv && venv/bin/pip install -r requirements.txt
venv/bin/python build.py cache ../../../../apps/mobile/assets/packs/bible-mobile-search.db
node score.mjs ../../../../apps/mobile/assets/packs/bible-mobile-search.db tune.json --misses
```

The Bible packs have to be there first (`apps/mobile/scripts/fetch-packs.sh`). The first run fetches
the votes and the model into `cache`; after that it takes a few seconds, and the same sources make the
same file. A new one needs its size and checksum in `src/packs.ts`, which is also how phones know to
take it in, and a new folder at packs.biblecli.org (see `apps/files`).
