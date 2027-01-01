# Bible CLI in a browser

`app.biblecli.org`: the whole reader and your study, with nothing to install.

The pages are the desktop app's own ([`../desktop/overlay`](../desktop/overlay/apps/web/src/bible)), so a room that's
changed there changes here. What a browser does differently is in `src/frame`, which takes the place of a few of their
files (the list is in `vite.config.ts` and `tsconfig.json`). Asking an AI hands the passage to its own app, because
nothing can run here.

| Path | What |
|---|---|
| `src/frame` | The window: sidebar, phone tabs, addresses, asking an AI, offline |
| `src/bridge.ts` | The window's way to the worker. It answers `window.bible`, like the desktop's |
| `src/behind/worker.ts` | What's behind it, in a worker: the shared answers of [`packages/asks`](../../packages/asks) |
| `src/behind/packs.ts` | The Bibles and tools, each fetched when it's first needed, checked against its checksum, and kept |
| `src/behind/study.ts` | Your study and account, in SQLite, in the browser's private files |
| `src/behind/lead.ts` | Which tab has the study open. Only one can, so it answers for the others |
| `src/keep.js` | The service worker, so it opens without a connection |
| `src/host.ts` | What answers at the address: this page, for every passage and room |

## Run it

```bash
npm run dev -w @bible-cli/web        # http://localhost:4377
```

It reads the Bibles from this computer (`apps/mobile/packs` and `apps/mobile/assets/packs`), and looks for a practice
account server at `localhost:8797`. **Never point it at real accounts while trying things out.** Everything but
accounts works without that server. To have one, fill in `apps/gateway/.dev.vars` from its example, with
`PUBLIC_ORIGIN=http://localhost:8797` and `WEB_ORIGIN=http://localhost:4377`, and then in `apps/gateway`:

```bash
node scripts/login-stand-in.mjs 8798                      # stands in for Apple, Google and the post
npx wrangler dev --port 8797 --host localhost:8797
```

To try it the way it's published, with its security rules and offline. A build runs its files in another order than
`npm run dev` does, so anything people will use is walked through here too before it goes live:

```bash
VITE_PACKS_URL=/packs VITE_GATEWAY_URL=http://localhost:8797 npm run build -w @bible-cli/web
cd apps/web && VITE_GATEWAY_URL=http://localhost:8797 npx vite preview --port 4377
```

## Files that are made

| File | Made by | When |
|---|---|---|
| `src/data/sources.json` | `npm run sources` | The packs change |
| `src/data/licenses.json` | `npm run build`, then `npm run licenses` | A package is added or updated |
| `src/fonts` | `tools/fonts.sh` | A typeface changes |

## Publish it

Live since December 30, 2026. It needs these in place, and `npm run live -w @bible-cli/web` says whether they are:

1. All ten packs in `packs/2/`, in both buckets ([how](../files/README.md)), and `apps/files` deployed.
2. A CORS rule on the bucket behind `store.biblecli.org` that lets any site read. After the redirect a browser no
   longer says which site is asking, and everything in there is public.
3. `apps/gateway` deployed, with `WEB_ORIGIN` set to this app's address.

Then, in this folder: `npm run build && npx wrangler deploy`. Cloudflare hosts it, like the packs it reads, and the
deploy makes the address too. The website's front page leads here.

`public/_headers` has the security rules. Leave out `Cross-Origin-Opener-Policy`: with it, the window that Apple or Google
log in on can't close itself.

## What isn't here yet

These are the phone's: scanning a page, reminders and widgets, and turning a recording into words. Passkeys aren't
offered here either.

A note can be recorded ([`mic.ts`](../desktop/overlay/apps/web/src/bible/mic.ts)) where the browser can make the kind of
file every phone plays, AAC in an MP4. Chrome, Edge and Safari can. Firefox can't, so it plays recordings and doesn't
offer to make them. The desktop app doesn't offer it yet either.

The pages around a passage and Browse are in the desktop app's
[`around/`](../desktop/overlay/apps/web/src/bible/around), so the desktop has them too. They're fetched the first time
somebody asks for them. Without a connection a find shows its small photo, because the big ones aren't kept.
