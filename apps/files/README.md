# @bible-cli/files

`audio.biblecli.org` and `packs.biblecli.org`: our own addresses for the recordings and the Bible
packs. The files are in the Cloudflare R2 bucket `biblecli-files`, which answers at
`store.biblecli.org`, and this Worker points each request at the right one. The apps only know our
addresses, so the files can move by changing `STORE` in `wrangler.jsonc`.

They were on Amazon first (the S3 bucket `biblecli-files`, Ohio, `us-east-2`), which charges for every
download. R2 doesn't. **Amazon still has all of them, and it's the way back:** set `STORE` to
`https://biblecli-files.s3.us-east-2.amazonaws.com` and deploy. The quieter recordings and the mended ones
are only there, so emptying `LOUD` needs that too.

| Folder in the bucket | What | Asked for at |
|---|---|---|
| `audio/hays/` | The Berean Standard Bible read by Barry Hays, 1,189 chapters, 4 GB. Public domain ([terms](https://berean.bible/terms.htm)), copied unchanged from openbible.com | `audio.biblecli.org/hays/BSB_43_Jhn_015_H.mp3` |
| `audio/david/` | The King James Version read by "David", most likely a computer's voice, 1,189 chapters, 4 GB. Public domain (same terms), from openbible.com/audio/kjv, made half the size (96 kbps) | `audio.biblecli.org/david/KJV_43_Jhn_015.mp3` |
| `audio/hays-mended/` | 184 of those chapters with muffled parts put right (`tools/mend`). `MENDED` in `wrangler.jsonc` turns them on; empty it to go back to the originals | the same address as the original |
| `audio/loud/hays/`, `audio/loud/david/` | Every chapter of both again, louder (`tools/louder`), the mended ones included. `LOUD` in `wrangler.jsonc` turns them on; empty it to go back to the quieter ones | the same address as the original |
| `packs/1/` | The packs in `packages/scripture/src/packs.ts`, gzipped and sent with `Content-Encoding: gzip`. The phone, the watch, the desktop app and the terminal get theirs here. All but `helps`, which they don't download | `packs.biblecli.org/1/bible-mobile-KJV.db` |
| `packs/2/` | All ten, the same files. The web app gets them here, and so does `npm run packs` | `packs.biblecli.org/2/bible-mobile-words.db` |

A recording asked for with `?from=25.4&to=40.6` is answered by the Worker itself, and only those seconds
of it (`src/piece.ts`). `?from=0` alone is all of it. That's how a passage plays in a chat: a page there
may only load from the addresses it named beforehand, so it can't be sent on to the bucket, and a
player can't find a second by itself in these files. Pieces are kept in Cloudflare's cache.

Anyone can read a file in the R2 bucket who knows its name, so nothing private goes in it. Neither bucket
can be listed by the public.

The web app reads the packs from its own address, so a pack's answer lets any site read it, and the bucket needs a
CORS rule that does the same ([`apps/web`](../web/README.md)). The recordings need neither: a page may play
what it can't read.

**Never change a file in place.** Phones and computers keep them for good, and check a pack against
the size or checksum they were built with. A pack that changes goes in a new folder, `packs/3/`, and the apps that
expect it ask for `/3`. Adding a file that wasn't there before is fine. Put it in both buckets, for as long as
Amazon is the way back.

```bash
gzip -9 -n -c bible-mobile-KJV.db > out/bible-mobile-KJV.db
for f in out/*.db; do
  npx wrangler r2 object put "biblecli-files/packs/3/$(basename "$f")" --remote --file "$f" \
    --content-type application/vnd.sqlite3 --content-encoding gzip \
    --cache-control "public, max-age=31536000, immutable"
done
aws s3 cp out/ s3://biblecli-files/packs/3/ --recursive --region us-east-2 \
  --content-type application/vnd.sqlite3 --content-encoding gzip \
  --cache-control "public, max-age=31536000, immutable"
npx wrangler deploy          # from apps/files, after changing the Worker
```
