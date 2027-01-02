#!/usr/bin/env bash
# Copy data packs built in apps/bible-cli (`npx tsx pipeline/build-mobile.ts`).
#  - bible-mobile-BSB.db  → assets/packs/ (bundled into the app, BSB is built in)
#  - everything else      → packs/ (served by `npm run packs:serve` in dev,
#                           downloaded on demand by the app)
#  - bible-mobile-search.db → assets/packs/ (bundled too). It's built here, by
#                           packages/scripture/tools/search; this gets the published one,
#                           and the published two below.
#  - bible-mobile-words.db → assets/packs/ (bundled too). Also built here, by
#                           packages/scripture/tools/words.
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
for f in search words lxx; do
  [ -f "assets/packs/bible-mobile-$f.db" ] || curl -fsSL --compressed -o "assets/packs/bible-mobile-$f.db" "https://packs.biblecli.org/2/bible-mobile-$f.db"
done
python3 -I ../../packages/scripture/tools/helps/make.py assets/packs/bible-mobile-helps.db
ls -la assets/packs packs
