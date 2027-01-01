# Study notes, dictionary and meanings

`make.py` puts the [study notes](../../../study-notes/README.md), the
[translators' notes](../../../footnotes/README.md), the
[dictionary](../../../dictionary/README.md),
[what each word means in each verse](../../../senses/README.md) and
[where the lines start](../lines/README.md) in one file for a phone, which can't ask
a server for them. `src/helps.ts` reads it.

    python3 -I packages/scripture/tools/helps/make.py apps/mobile/assets/packs/bible-mobile-helps.db

It has everything it needs in this repository, so `apps/mobile/scripts/fetch-packs.sh`
makes it by itself. When one of the five changes, make it again and put the
`bytes` and `sha256` it prints in `src/packs.ts`: the app brings in the new one by those.

The study notes and the dictionary are Tyndale House Publishers', under CC BY-SA 4.0.
The meanings are adapted from the United Bible Societies' dictionaries, under the same
license. The translators' notes and the lines are in the public domain. Each keeps its
own rows, and nothing of ours goes in.
