# Finding a page

Point the camera at a page of a Bible, a verse on a card or a reference on a slide, and the app
opens it. The phone reads the words off the picture (`apps/mobile/modules/read-page`), and
`src/page.ts` works out where they're from. Nothing is sent anywhere.

It uses the same pack as [search by meaning](../search/README.md). Each stretch of the page points at
the chapters it could be from, and the likeliest few are read beside the page in the BSB, word by
word, to see where it starts and stops. So a translation we don't have can still be found. A page
that only names a passage ("Romans 8:28–30") opens that. When there's more than one good answer,
the app asks.

## Does it work?

`score.mjs` makes pages from the packs, with the slips a camera makes: 2% of the words missed, 4%
misread, verse numbers and titles left in, lines broken anywhere. 150 pages for each line,
25 December 2026:

| On the page | Right chapter first | Starts within a verse | Sure of itself, and wrong |
|---|---|---|---|
| 1 verse | 89 to 92% | 88 to 92% | 1 to 3% |
| 2 verses | 98 to 100% | 97 to 100% | 0% |
| 5 verses | 99 to 100% | 98 to 99% | 0% |
| 20 verses | 98 to 100% | 96 to 99% | 0% |

That's across the BSB, KJV, WEB and ASV. One verse is hardest because many of them are said nearly
the same way somewhere else, which is why the app says that two are easier to place. These are
made-up pages: a real photo in poor light will do worse.

```bash
P=apps/mobile/assets/packs Q=apps/mobile/packs
node packages/scripture/tools/page/score.mjs $P/bible-mobile-search.db $P/bible-mobile-BSB.db \
  $Q/bible-mobile-KJV.db $Q/bible-mobile-WEB.db $Q/bible-mobile-ASV.db --misses
```
