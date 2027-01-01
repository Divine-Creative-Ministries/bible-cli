#!/usr/bin/env bash
# Copy data packs built in apps/bible-cli (`npx tsx pipeline/build-mobile.ts`).
#  - bible-mobile-BSB.db  → assets/packs/ (bundled into the app, BSB is built in)
#  - everything else      → packs/ (served by `npm run packs:serve` in dev,
#                           downloaded on demand by the app)
#  - bible-mobile-search.db → assets/packs/ (bundled too). It's built here, by
#                           packages/scripture/tools/search; this gets the published one.
#  - bible-mobile-words.db → assets/packs/ (bundled too). Also built here, by
#                           packages/scripture/tools/words, and not published yet.
#  - bible-mobile-lxx.db  → assets/packs/ (bundled too). The same, from
#                           packages/scripture/tools/septuagint.
#  - bible-mobile-helps.db → assets/packs/ (bundled too). The study notes, the
#                           dictionary and what words mean, made here from packages/.
# Usage: scripts/fetch-packs.sh [path-to-bible-cli]   (default ../bible-cli)
set -euo pipefail
cd "$(dirname "$0")/.."
SRC="${1:-../bible-cli}/data/dist/mobile"
[ -f "$SRC/bible-mobile-BSB.db" ] || { echo "no packs at $SRC — run pipeline/build-mobile.ts in apps/bible-cli" >&2; exit 1; }
mkdir -p assets/packs packs
cp "$SRC/bible-mobile-BSB.db" assets/packs/
for f in KJV WEB ASV xref originals; do cp "$SRC/bible-mobile-$f.db" packs/; done
cp "$SRC/mobile-manifest.json" packs/
[ -f assets/packs/bible-mobile-search.db ] || curl -fsSL --compressed -o assets/packs/bible-mobile-search.db https://packs.biblecli.org/1/bible-mobile-search.db
[ -f assets/packs/bible-mobile-words.db ] || echo "assets/packs/bible-mobile-words.db is missing: build it with packages/scripture/tools/words (see its README)" >&2
[ -f assets/packs/bible-mobile-lxx.db ] || echo "assets/packs/bible-mobile-lxx.db is missing: build it with packages/scripture/tools/septuagint (see its README)" >&2
python3 -I ../../packages/scripture/tools/helps/make.py assets/packs/bible-mobile-helps.db
ls -la assets/packs packs
