# What a word means, verse by verse

A Greek or Hebrew word can mean several things, and a verse has one of them. This is
which: 21,124 meanings of 10,619 words, and for the 3,874 with more than one, the
places each meaning is found.

It comes from the United Bible Societies' two dictionaries, which sorted every place
each word is used: <https://github.com/ubsicap/ubs-open-license>, under
[CC BY-SA 4.0](LICENSE).

| | words | meanings | from |
|---|---|---|---|
| Greek | 4,744 | 8,249 | UBS Dictionary of the Greek New Testament, version 1.1. © United Bible Societies 2023. Adapted from the *Semantic Dictionary of Biblical Greek*, which is adapted from the *Greek-English Lexicon of the New Testament Based on Semantic Domains*, edited by J. P. Louw and Eugene A. Nida |
| Hebrew and Aramaic | 5,875 | 12,875 | UBS Dictionary of Biblical Hebrew, version 0.9.4. © United Bible Societies 2026. Adapted from the *Semantic Dictionary of Biblical Hebrew* |

Whoever shows any of it has to say whose it is, under what terms, and that it was
changed. `credit(strongs)` in `src/index.ts` has the sentence.

`data/` is an adaptation, so it's under the same license, and so is anything made from
it. Keep it a work of its own: don't mix its words into other data or into definitions
of ours. The rest of this repository isn't part of it.

## What it doesn't have

- **Names.** Who and where they were is `packages/facts`' to say.
- **About a tenth of the Hebrew**, which the dictionary is still being written for.
  Some very common words are missing, such as כֹּל, כִּי, מִן and עִם, and so is εἰμί.
- **The Septuagint.** The Greek was sorted in the New Testament only.
- **A place we couldn't be sure of.** 268,432 of our 299,391 Hebrew words and 125,161 of
  our 137,893 Greek ones are tied to a meaning.

`of(strongs)` is null for a word that isn't here, and `at(verse)` is empty where the
dictionary doesn't say. Say nothing then. Don't guess which one it is.

The dictionary sometimes gives a place two meanings, where either could be meant:
καταλαμβάνω in John 1:5 is "understood" and "overcome". Show both.

## What we changed

`tools/make.py` makes `data/` out of the JSON:

- The dictionaries count the words of a verse in their own way. Each verse is laid
  beside the same verse in our Greek and Hebrew, and a meaning goes to the word that
  stands in the same order and has the same Strong's number. A few words are filed
  under another number there than here, and it prints which.
- Verses are numbered as in English Bibles.
- Left out of the definitions: links, footnotes, which other words to compare, and
  notes on how a phrase came by its meaning.
- What an idiom says word for word is on its own, as `literally`, and so is the
  dictionary's "meaning uncertain", as `unsure`.
- At most five short meanings are kept, a noun's before a verb's.
- Two meanings of a word that read the same are one.

No definition was written or reworded by us, and none of the English ones is marked
in the source as made by an AI (it stops if one is).

## How it's laid out

There's a file for each hundred of Strong's numbers: `data/G26.json` has G2600 to
G2699. A word is a list of its meanings, the most common first:

    {"G2638": [{"short": ["to understand", …], "says": "to come to understand …", "times": 4, "at": "164xyz.d …"}]}

`at` is there when a word has more than one meaning. Each place is how far its verse is
after the last one, a dot, and which word of the verse it is, both in base 36.

## Making it again

Put these two in an empty directory of their own:

    UBSGreekNTDic-v1.1-en.JSON     sha256 514427b044e7af3cb0b63406dc8583f5f062fbb9d6b7fa265cbfc845984101fb
    UBSHebrewDic-v0.9.4-en.JSON    sha256 1ab518870900029925992f5e4f67892f570facd1f230095bc30e70defa98dd6a

and then:

    python3 -I packages/senses/tools/make.py <that directory> <bible-mobile-originals.db>

It takes about half a minute. Then make the phone's file again
([tools/helps](../scripture/tools/helps/README.md)).
