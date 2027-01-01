# Where the lines start

A psalm is a poem, and it reads like one only when its lines start where its
translators started them. `make.py` takes that from each publisher's own files and
writes `packages/scripture/lines/`. `src/lines.ts` reads it.

| | Verses with a start in them | From |
|---|---|---|
| Berean Standard Bible | 20,617 | <https://bereanbible.com/bsb_usfm.zip> |
| World English Bible | 14,988 | <https://ebible.org/Scriptures/eng-web_usfm.zip> |
| American Standard Version | 10,000 | <https://ebible.org/Scriptures/eng-asv_usfm.zip> |

Fetched on 28 December 2026. All three are in the public domain. The King James isn't
here: its paragraphs are the ¶ in its own text, and it was printed without poetry.

    python3 -I packages/scripture/tools/lines/make.py <a folder with bsb, web and asv, each unzipped>

The Berean's pack has marks of its own, which came from a file that puts some of them
a few words off. 36,068 of its 37,033 are where the publisher's are. Where the two
differ, the publisher's are the ones that read right, so the app uses those and falls
back on the pack's.

## How it's written

`book-19-bsb.json` has the Psalms in the Berean, a verse to a line:

    "19023001":"0p 18q1 43q2"

Three starts, each with how many letters into the verse it is: the title, a line of
the poem, and one set further in. A `+` before the kind is a new stanza, or the next
part of a list. A verse that isn't there goes on from the one before.

Places are counted in the text as the app shows it. `src/printed.ts` takes out the few
pieces of markup that are left in the packs ("saying, i1 Holy, holy, holy"), so if that
or a pack changes, make these again. Then make the
[pack for phones](../helps/README.md) and the website's Bible
(`pnpm bible` there) again too: both have the lines in them.

It prints the starts it couldn't place. There's one: the letters over a part of Psalm
119 in the World English, which aren't the Bible's own words.
