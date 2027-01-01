#!/usr/bin/env bash
# packages/bible-core is a copy of apps/bible-cli/packages/bible-core that Metro
# and the Worker can read as TypeScript. Change it there, then run this.
#   npm run sync:bible-core
#   npm run sync:bible-core -- --check    fails if the two have drifted apart
set -euo pipefail
cd "$(dirname "$0")/.."
SRC=apps/bible-cli/packages/bible-core
OUT=packages/bible-core
[ -f "$SRC/package.json" ] || { echo "no bible-core at $SRC" >&2; exit 1; }

make() { # the copy, into $1
  mkdir -p "$1"
  cp -R "$SRC/src" "$SRC/test" "$SRC/package.json" "$SRC/tsconfig.json" "$SRC/README.md" "$SRC/LICENSE" "$1/"
  # app (Metro) and worker (esbuild) consume the TS source directly
  node -e '
const fs=require("fs");const p=process.argv[1]+"/package.json";const d=JSON.parse(fs.readFileSync(p,"utf8"));
d.scripts={typecheck:"tsc -p tsconfig.json --noEmit"};d.main="./src/index.ts";d.types="./src/index.ts";
for(const k of Object.keys(d.exports)){const f=d.exports[k].default.replace("./dist/","./src/").replace(/\.js$/,".ts");d.exports[k]={types:f,default:f};}
fs.writeFileSync(p,JSON.stringify(d,null,2)+"\n");' "$1"
  echo "A copy of $SRC. Do not edit here: change it there and run npm run sync:bible-core." > "$1/VENDORED"
}

if [ "${1:-}" = "--check" ]; then
  tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
  make "$tmp/bible-core"
  if diff -r --exclude=node_modules "$tmp/bible-core" "$OUT"; then echo "bible-core is in step"; else
    echo "packages/bible-core has drifted from $SRC. Run npm run sync:bible-core." >&2; exit 1
  fi
else
  rm -rf "$OUT"
  make "$OUT"
  echo "bible-core copied from $SRC"
fi
