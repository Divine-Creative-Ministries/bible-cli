# The Greek Old Testament

The Septuagint is the Bible most New Testament writers quoted from. `make.py` makes the pack that puts it
under the Old Testament a word at a time, says which Hebrew word each Greek one stands for, and finds where the
New Testament says something the way it does. `src/septuagint.ts` reads it.

## What's in it

| Table | |
|---|---|
| `verses` | Each of our verses in Greek and in Brenton's English: its number there when that's another, which English is each word's, which English he added, and the Hebrew word behind each |
| `words` | Every Greek word it uses: how Brenton puts it, the Hebrew words it stands for, and every verse it's in |
| `hebrew` | The other way: the Greek words a Hebrew one became |
| `quotes` | A New Testament verse and an Old Testament one that share a run of words, and which words those are |

A word gets the same Strong's number it has in the New Testament, so one study covers the whole Bible. Greek words
Strong never saw have numbers from 90001. Those are only for us, and are never shown.

## Where it comes from

| Source | Licence | What it gives |
|---|---|---|
| Brenton's Septuagint in Greek (1851), [eBible.org](https://ebible.org/find/details.php?id=grcbrent), 19 December 2026 | Public domain | The text |
| Brenton's Septuagint in English (1851), [eBible.org](https://ebible.org/find/details.php?id=eng-Brenton), 2 December 2026 | Public domain | The English |
| [GreekResources](https://github.com/openscriptures/GreekResources) at `dd5a2fd5`, Open Scriptures | CC BY 4.0 | The dictionary form of each word |
| [MACULA Hebrew](https://github.com/Clear-Bible/macula-hebrew) at `47db250b`, Clear Bible | CC BY 4.0 | The Greek each Hebrew word became |
| [TBESG](https://github.com/STEPBible/STEPBible-Data), STEPBible | CC BY 4.0 | Meanings for words the New Testament doesn't use |
| Our Greek and Hebrew, KJV, BSB, cross-reference and word study packs | | What the English is learned from, and which verses readers already tie together |

The CLI's own Septuagint is Swete's, under CC BY-SA. It isn't used here.

## How it's made

- **Which verse is which.** Most psalms have another number in Greek, and Jeremiah and Exodus have chapters in
  another order. `verses.py` goes by what the verses say instead of by their numbers.
- **Which word is which.** `greek.py` takes the dictionary form from Open Scriptures, who worked it out for another
  edition, and learns the rest from the verses where the two agree.
- **Which Hebrew word it stands for.** From MACULA. Where it leaves a Hebrew word unpaired, and the verse has a spare
  Greek word that usually translates it, those two are paired. Its Greek has every χ and ξ the wrong way round, which
  `verses.py` puts right. Its Greek for Daniel is the older version and Brenton's is Theodotion's, so Daniel has
  fewer of these.
- **Which English is whose.** Worked out as the WEB and ASV are (see [the word study tool](../words/README.md)).
  English that Brenton added is left alone when the word has its own.
- **What the New Testament shares.** `quotes.py` looks for the longest run of the same words, and gives rare ones
  more weight. Verses that readers already cross-reference need less.

## How often it's right

Measured on 24 December 2026:

| | |
|---|---|
| Our Old Testament verses with Greek | 22,854 (291 aren't in Brenton's) |
| Greek words found in a dictionary | 97% |
| Main words that have their English | 87% |
| English that was wrong or cut short | about 4 of 87, read one by one from a random 110 |
| Hebrew ties that were wrong | 2 of about 95, from the same 110 |
| Well-known quotes it found | 86% of a list of 190. The settings were tuned on that same list, so expect a little less |

What isn't certain isn't shown. A verse with no Greek says so.

## Making the pack

Put the sources in one folder:

```
sources/greek/                    https://ebible.org/Scriptures/grcbrent_usfm.zip, unzipped
sources/english/                  https://ebible.org/Scriptures/eng-Brenton_usfm.zip, unzipped
sources/open-scriptures/          GreekWordList.js and LxxLemmas/ from github.com/openscriptures/GreekResources
sources/macula-hebrew.tsv         github.com/Clear-Bible/macula-hebrew, WLC/tsv/macula-hebrew.tsv (stored with Git LFS)
```

Make the [word study pack](../words/README.md) first: this one reads it, and its sources. Then:

```bash
M=../../../../apps/mobile
../words/venv/bin/python make.py sources ../words/sources $M/packs $M/assets/packs $M/assets/packs/bible-mobile-lxx.db
```

It takes about four minutes, and needs its size and checksum in `src/packs.ts`. Like the word study pack it ships
inside the phone and desktop apps, and isn't at packs.biblecli.org.
