# The translators' notes

What the translators of each version put under their own page: another way to put a
phrase, what the Greek or Hebrew says word for word, where old manuscripts differ,
and what a weight or a measure comes to.

| | notes | on verses | from |
|---|---|---|---|
| Berean Standard Bible | 4,854 | 4,314 | <https://bereanbible.com/bsb_usfm.zip> (November 29, 2026) |
| King James Version | 6,959 | 5,844 | <https://ebible.org/Scriptures/eng-kjv2006_usfm.zip> |
| World English Bible | 1,130 | 1,032 | <https://ebible.org/Scriptures/eng-web_usfm.zip> |
| American Standard Version | 16 | 16 | <https://ebible.org/Scriptures/eng-asv_usfm.zip> |

All of it is in the public domain. The King James has its notes from 1611 on the Old
Testament only: this file doesn't have the ones on the New. A note is one version's,
about its own wording, so say whose it is (`VERSIONS`) and never show it beside
another version's text without that.

The letters in a note aren't the same everywhere. `MT` is the Hebrew Masoretic Text
to the Berean's translators and the Greek Majority Text to the World English's, each
by [their own list](https://bereanbibles.com/about-berean-study-bible/greek-and-hebrew-sources/)
or preface. `lettersIn` has a sentence for the ones in the notes you show. Four of them, HF, PT, RP
and FH, are in seven notes and on neither list, so it says nothing about those.

## What we changed

`tools/make.py` makes `data/` out of the USFM, and changes no note's words but these:

- A note starts with a capital, and spaces that went missing between two words are back.
- Books the American Standard shortens have their whole names.
- One note of the King James, at 2 Samuel 23:8, had three run together. They're apart here.
- Which words a note is on comes from the note itself in the King James. In the others
  it's the last few words before it in the verse. One on an old title of a psalm says
  `title:` where the app's text doesn't have the title.
- A note on a verse that a version leaves out is on the verse before it.

## How it's laid out

`data/book-01-bsb.json` has Genesis in the Berean, by verse: `{"1001006": [["…there
be an expanse", "Or _a canopy_ …"]]}`, the words a note is on and what it says. A
book without any is `{}`. The marks are the ones of
[the study notes](../study-notes/README.md): `_another way to put it_` and
`{47004006|2 Corinthians 4:6}`.

## On the page itself

Printed Bibles say on the page that some early manuscripts don't have Mark 16:9-20 and
John 7:53-8:11, and so do ours, in one line in every version (`DOUBTED`). The words are
the Berean's own note. Shorter differences have only their note.

## Making it again

Unzip each version into a folder of its own, `bsb`, `kjv`, `web` and `asv`, and then:

    python3 -I packages/footnotes/tools/make.py <the folder they're in>

It checks each note against the text in the app's packs, and prints the ones whose
words aren't there. Ten of the King James's aren't, because it spelled or quoted
them a little differently itself.
