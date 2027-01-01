#!/usr/bin/env bash
# Every app in the repo, in one go.
#   npm run all:install    the workspaces, the Bible files, and the command line's own packages
#   npm run all:check      typecheck and test everything
# apps/bible-cli stays out of the npm workspaces, because it's what npm publishes.
set -euo pipefail
cd "$(dirname "$0")/.."
case "${1:-}" in
  install)
    npm install
    npm run --silent packs -- all
    npm ci --prefix apps/bible-cli
    ;;
  check)
    bash scripts/sync-bible-core.sh --check
    npm run typecheck
    npm test
    npm --prefix apps/bible-cli run typecheck
    npm --prefix apps/bible-cli test
    ;;
  *) echo "usage: scripts/all.sh install|check" >&2; exit 2 ;;
esac
