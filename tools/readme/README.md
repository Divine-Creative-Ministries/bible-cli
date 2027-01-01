# The README pictures

The pictures in the [main README](../../README.md) and in the [public CLI's](../../apps/bible-cli/README.md) are small web
pages, photographed by Chrome. The counts in them come from the tool, never from memory.

```bash
npm run readme:numbers                 # asks the public CLI for the counts, and keeps them in numbers.json
npm run readme:pictures                # draws them all, in about half a minute
npm run readme:pictures -- threads     # or only the ones with this in their name
```

| | |
|---|---|
| `cards.mjs` | One card for each picture: what it says and where things sit |
| `look.mjs` | The colors, letters, phones and windows they share. The fan and its threads come from `packages/open-light` |
| `numbers.mjs` | Where every count comes from |
| `shots/` | The apps, photographed. Take new ones when a screen changes. A phone is 600 pixels wide |
| `fonts/` | The letters. `OFL.txt` has the open ones' licenses. Compass Sans and Plot Mono are part of the brand, so [TRADEMARK.md](../../TRADEMARK.md) covers them |

Each picture has words beside it in the README that say the same thing, for anyone who can't see it. On a phone a card
shrinks to about a third of its size, so what matters goes in the words too.

Chrome is looked for where a Mac has it. Set `CHROME` to use another one.
