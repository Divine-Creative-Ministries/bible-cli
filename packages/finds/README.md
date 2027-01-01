# Finds

Things dug up that a passage of the Bible has to do with: 46 of them, each with a
photo, what it is, what it has to do with the Bible, where scholars differ, and
the verses.

## The words

`src/list.ts` was written from the pages each find names under `read`: the
[Tyndale Open Bible Dictionary](https://tyndaleopenresources.com) (Tyndale House
Publishers, [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)) and
Wikipedia ([CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)).
Claude wrote it with those pages open and checked it against them, in December
2026. Somebody who knows the subject should still read it over before the app is
released, and this line says so until they have.

What belongs here:

- It was found in a known place, or a museum stands by it. What scholars think is
  forged isn't here, and neither is what they still argue over, such as the James
  ossuary or the Jehoash inscription.
- `means` says what it has to do with the passage and no more. A find doesn't
  prove a story, and none of them says so.
- `doubt` says where scholars differ, or what the find doesn't show.

## The photos

All from [Wikimedia Commons](https://commons.wikimedia.org). `photo` in
`src/list.ts` names who took each one, its license and its page there, and
whoever shows one has to say so (`photoLine` in `src/index.ts`).

What we changed: `tools/cut.py` cuts each to what matters, makes it at most 1,000
by 1,200, and makes a small square one for a list. Those under CC BY-SA stay
under it, so a changed copy of one has to be shared under the same license.
