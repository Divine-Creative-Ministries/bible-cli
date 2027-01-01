# Word study in every translation

Hold a word in the KJV, WEB or ASV and the Greek or Hebrew behind it opens, the way it always has in
the BSB. `build.py` makes the pack that knows which word that is, what it means, and how each
translation puts it. `src/words.ts` reads it.

## What's in it

| Table | |
|---|---|
| `links` | For each verse of the KJV, WEB and ASV: which letters of the English came from which word of the original |
| `elsewhere` | English made from a word that isn't in our Greek or Hebrew. The KJV was made from a slightly different text |
| `roles` | What each word does in its sentence: subject, verb, object |
| `renderings` | How a translation puts a word, and how often: λέγω is "say" 1,149 times in the KJV |
| `behind` | The other way round: an English word, and every Greek and Hebrew word a translation puts that way, with how often |
| `written` | Any form of an English word, to the one `behind` is filed under: "feared" to "fear" |
| `strongs` | Strong's two dictionaries, with the words each one comes from and leads to |
| `lexicon` | Brown-Driver-Briggs and Abbott-Smith as numbered senses, to outline or read in full |

## Where it comes from

| Source | Licence | What it gives |
|---|---|---|
| The KJV, WEB and ASV with Strong's numbers, [eBible.org](https://ebible.org/) | Public domain | A number for most English words |
| [Strong's Greek](https://github.com/morphgnt/strongs-dictionary-xml) | CC0 | |
| [Strong's Hebrew](https://github.com/openscriptures/HebrewLexicon), Open Scriptures | CC BY 4.0 | |
| [Brown-Driver-Briggs, Enhanced](https://github.com/unfoldingWord/Brown-Driver-Briggs-Enhanced) | Public domain, enhancements CC BY | Its senses, marked up |
| [TBESG](https://github.com/STEPBible/STEPBible-Data), STEPBible | CC BY 4.0 | Abbott-Smith's lexicon |
| MACULA [Hebrew](https://github.com/Clear-Bible/macula-hebrew) and [Greek](https://github.com/Clear-Bible/macula-greek), Clear Bible | CC BY 4.0 | The sentence trees, from the CLI's own syntax database |
| Our Greek and Hebrew pack, and the BSB's own table of its words | | What the links are learned from |

STEPBible's Hebrew lexicon and its large Greek one are left out: they carry other people's terms.

## How a word is found

Strong's numbers say what kind of word an English one came from, but a verse can have the same Greek
word five times, and the numbers are sometimes missing or wrong. So `links.py` learns from the BSB,
which does say word by word, and from the numbers in all four, how likely each English word is to
stand for each original one. Then it lines each verse up as a whole. Where it isn't sure it says
nothing, and the app says so rather than guess.

How often it's right, 24 December 2026, scored as if the answers weren't known
(`build.py … --score`):

| | It gave an answer | Which was right |
|---|---|---|
| BSB, main words | 73% | 96% |
| BSB, small words ("the", "of", "in") | 66% | 83% |
| KJV, main words | 81% | 97% |
| KJV, small words | 83% | 78% |

When a word is in the verse more than once ("abide" three times in John 15:4), it's the right one 92% of the time.

The BSB is scored against its own table and the KJV against its numbers. The real pack answers more
often, because the numbers fill in where the learning isn't sure: about nine in ten main words in the
WEB and ASV open something.

The KJV's numbers never mark the smallest Hebrew words: "not", "all", "upon", "there", "behold". `gaps()`
works those out the same way, more strictly, and leaves everything the numbers do say alone. That ties
another 44,000 or so pieces of the KJV's Old Testament to their Hebrew. Of 220 picked at random and read one by
one, about 5 were wrong.

## Laid out again for reading

Brown-Driver-Briggs was printed in 1906 to save paper. `lexicon.py` keeps its words and:

- puts each sense on its own line, under the one it belongs to and the heading it falls under ("Of man", "Of God")
- gives a verb's forms their own meaning when the entry has one ("Niphal: be buried")
- writes common abbreviations in full, and leaves out brackets with only a scholar's initials in them
- puts verses into English numbering, so each can be opened
- keeps only the entries headed with the word itself. The source files Elohim under "praise" too
- makes a short version of each sense for the outline, without the printer's daggers and bars or notes on who else used
  the word ("Plato, and elsewhere"). The full entry keeps those

A person or a place means its name, though Brown-Driver-Briggs puts some under the word they're made from: Gath, not
"wine-press". Names are written the way the BSB has them when the two sound alike: Joshua rather than Jehoshua, Bethel rather
than Beth-el. Hebrew in our letters says "chesed" where Strong's has "cheçed".

## Making the pack

Put the sources in one folder:

```
sources/ebible/{kjv,web,asv}/       https://ebible.org/Scriptures/eng-{kjv2006,web,asv}_usfm.zip, unzipped
sources/bdb/x/                      github.com/unfoldingWord/Brown-Driver-Briggs-Enhanced at 5a7a632d, unzipped
sources/step/TBESG.txt              github.com/STEPBible/STEPBible-Data at b86d26cd, Lexicons/TBESG…
sources/strongs/strongsgreek.xml    github.com/morphgnt/strongs-dictionary-xml
sources/strongs/HebrewStrong.xml    github.com/openscriptures/HebrewLexicon
```

Then, with the other packs in place (`apps/mobile/scripts/fetch-packs.sh`):

```bash
python3 -m venv venv && venv/bin/pip install -r requirements.txt
M=../../../../apps/mobile
venv/bin/python build.py sources $M/packs $M/assets/packs/bible-mobile-BSB.db ~/.bible-cli/bible-syntax.db $M/assets/packs/bible-mobile-words.db
```

It takes a few minutes, and the same sources make the same file. A new one needs its size and checksum
in `src/packs.ts`, which is also how phones know to take it in. It ships inside the phone and desktop
apps. The terminal has to download packs, and this one isn't at packs.biblecli.org yet, so there the
word view does without it.
