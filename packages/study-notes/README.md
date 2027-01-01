# The study notes

The [Tyndale Open Study Notes](https://tyndaleopenresources.com): 16,923 notes on
the verses of the Bible, an introduction to each of its 66 books, and 423 short
essays, 298 on themes and 125 on people. Copyright Tyndale House Publishers, 2022,
under [CC BY-SA 4.0](LICENSE).

Whoever shows any of it has to say, in these words (`CREDIT` in `src/index.ts`):

> Adapted from Tyndale Open Study Notes. The original work by Tyndale House
> Publishers is available for free at http://www.tyndaleopenresources.com.

`data/` is an adaptation, so it's under the same license, and so is anything made
from it. Keep it a work of its own: don't mix its words into other data or into
notes of ours. The rest of this repository isn't part of it.

Two things a reader should know. The notes were written for the New Living
Translation, so the words they quote can differ from the Bible that's open
(`WORDING`). And they're written from an evangelical point of view: where scholars
disagree, about a date or who wrote a book, they often take a side.

## What we changed

`tools/make.py` makes `data/` out of the XML, and changes no sentence but one:

- References are written out: "Matt 4:13" is "Matthew 4:13", "cp." is "compare",
  and "chs" is "chapters".
- A note's bullets are a list of points, and a heading that opened a paragraph
  has a line of its own.
- In about sixty links the address didn't match the words, and the words won.
- One link leads to an essay that isn't in the files, and is only words here.
- A sentence in the introduction to Jeremiah lost its middle in their file ("a basis
  for Jeremiah’BC, soon after"), so here it ends before that.

## How it's laid out

`data/book-01.json` to `book-66.json` have what's on each book, and `index.json`
has the essays by name. It also ties people and places of `packages/facts` to the
essay about them.

Marks in the words, which `pieces` takes apart:

| | |
|---|---|
| `{43004007-43004009\|4:7-9}` | a passage to read |
| `{note 5008002\|8:2}` | the note on another passage |
| `{theme LivingWater\|…}`, `{person Lot\|…}` | an essay |
| `{book 43\|…}` | the introduction to a book |
| `*living water*` | the words of the verse the note is about |
| `_’elohim_` | italics |

`data/echoes.json` says where else a chapter's words are heard: for each, the verse
here, the verse there, and the whole passage there. `tools/echoes.py` picks them out
of what two sources say. A note has to point from one to the other, and either enough
readers of [OpenBible.info](https://www.openbible.info/labs/cross-references/) (CC BY)
tie the two together, or they share a run of the same Greek words. Whoever shows them
says so (`ECHO_CREDIT`).

## Making it again

    curl -O https://tyndaleopenresources.com/wp-content/themes/tyndale-openresources/files/tyndale_open-studynotes.zip
    # sha256 7b4d5ae088449d5a6925170c4b89b978acee2f78f73dc6b8a278fa948a7e8498
    # unzip it into an empty directory of its own
    python3 -I packages/study-notes/tools/make.py <that directory>/"Tyndale Open Study Notes" -v

`-v` lists the profiles that are about nobody in `packages/facts`. Then the echoes,
from the notes that made:

    python3 -I packages/study-notes/tools/echoes.py <bible-core.db> <bible-mobile-lxx.db>
