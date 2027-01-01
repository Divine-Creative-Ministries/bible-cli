#!/bin/sh
# Tries install.sh the way people run it, each time in a home made for it. Nothing of this computer's is touched.
#   sh apps/bible-cli/install/try.sh
# It gets Node and the package as they are online, so it needs a connection.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
all=$(mktemp -d)
trap 'rm -rf "$all"' EXIT
bad=0
ok() { if eval "$2"; then echo "ok    $1"; else echo "FAIL  $1"; bad=1; fi; }
# a new person's terminal: no Node, and nothing of ours. $1 is their home, $2 their shell
as() { home=$1 shell=$2; shift 2; env -i HOME="$home" SHELL="$shell" PATH="${EXTRA:-}/usr/bin:/bin:/usr/sbin:/sbin" "$@"; }

# a home with a space and an apostrophe in it
one="$all/Anna's home"; mkdir "$one"
as "$one" /bin/zsh sh -c "sh < '$here/install.sh'" > "$all/said" 2>&1 || { cat "$all/said"; exit 1; }
cat "$all/said"
# shellcheck disable=SC2034  # the checks below read it
bible="$one/.local/bin/bible"
ok "it says which version" "as \"\$one\" /bin/sh \"\$bible\" --version | grep -qE '^[0-9]+\.[0-9]+\.[0-9]+'"
ok "it reads a verse" "as \"\$one\" /bin/sh \"\$bible\" 'John 3:16' | grep -q 'loved the world'"
ok "the study tools answer" "as \"\$one\" /bin/sh \"\$bible\" ref 'jn 3 16' --json | grep -q 43003016"
ok "it takes what's piped to it, and words with spaces" "as \"\$one\" /bin/sh \"\$bible\" notes add 'so loved' --on 'John 3:16' > /dev/null && as \"\$one\" /bin/sh \"\$bible\" notes | grep -q 'so loved'"
ok "the package can be found from what you type" "node_at=\$(ls -d \"\$one\"/.local/share/bible-cli/node-v*); \"\$node_at/bin/node\" -e 'const {realpathSync,existsSync}=require(\"fs\"),{dirname,join}=require(\"path\");let d=dirname(realpathSync(process.argv[1]));process.exit(existsSync(join(d,\"package.json\"))?0:1)' \"\$bible\""
ok "nothing is left lying around" "[ \"\$(ls \"\$one/.local/share/bible-cli\" | grep -vcE '^(app|node-v[0-9.]+)\$')\" = 0 ] && [ ! -e \"\$one/.npm\" ]"
ok "zsh looks there from now on" "grep -q '.local/bin' \"\$one/.zshrc\""

ok "no add-on came along" "[ -z \"\$(find \"\$one/.local/share/bible-cli/app\" -maxdepth 3 -name 'better-sqlite3*')\" ]"

# again: Node is there already, and the shell's file isn't added to twice
as "$one" /bin/zsh sh -c "sh < '$here/install.sh'" > "$all/again" 2>&1 || { cat "$all/again"; exit 1; }
ok "the second time, Node doesn't come down again" "! grep -q 'Getting Node' \"\$all/again\""
ok "the second time, the PATH stays as it is" "[ \"\$(grep -c 'export PATH' \"\$one/.zshrc\")\" = 1 ]"
EXTRA="$one/.local/bin:" as "$one" /bin/zsh sh -c "sh < '$here/install.sh'" > "$all/third" 2>&1
ok "where the PATH has it, it only says what to type" "grep -qx 'Type: bible' \"\$all/third\""

# what's yours stays
mkdir -p "$one/.bible-cli"; echo mine > "$one/.bible-cli/kept"
as "$one" /bin/zsh sh -c "sh -s -- --uninstall < '$here/install.sh'" > "$all/gone" 2>&1
ok "uninstalling takes the command away" "[ ! -e \"\$bible\" ] && [ ! -L \"\$bible\" ] && [ ! -e \"\$one/.local/share/bible-cli\" ]"
ok "uninstalling keeps your study" "[ -e \"\$one/.bible-cli/kept\" ] && grep -q 'study is still' \"\$all/gone\""

# when it can't, nothing changes
two="$all/two"; mkdir -p "$two/.local/bin"; echo other > "$two/.local/bin/bible"
ok "somebody else's bible isn't touched" "! as \"\$two\" /bin/bash sh -c \"sh < '\$here/install.sh'\" > \"\$all/two.said\" 2>&1 && grep -q other \"\$two/.local/bin/bible\" && [ ! -e \"\$two/.local/share/bible-cli\" ]"
three="$all/three"; mkdir "$three"
sed -E 's/^[0-9a-f]{4}([0-9a-f]{60} )/0000\1/' "$here/install.sh" > "$all/wrong.sh"
ok "a Node that isn't the right one isn't used" "! as \"\$three\" /bin/bash sh -c \"sh < '\$all/wrong.sh'\" > \"\$all/three.said\" 2>&1 && grep -q 'the Node it should be' \"\$all/three.said\" && [ ! -e \"\$three/.local/bin/bible\" ] && [ -z \"\$(ls \"\$three/.local/share/bible-cli\")\" ]"
head -c 6000 "$here/install.sh" > "$all/half.sh"
ok "half a download does nothing" "as \"\$three\" /bin/bash sh -c \"sh < '\$all/half.sh'\" > /dev/null 2>&1; [ ! -e \"\$three/.local/bin/bible\" ]"
ok "a version that isn't there leaves nothing" "! as \"\$three\" /bin/bash sh -c \"sh -s -- --version 99.0.0 < '\$here/install.sh'\" > \"\$all/no.said\" 2>&1 && grep -q 'nothing was changed' \"\$all/no.said\" && [ ! -e \"\$three/.local/bin/bible\" ]"

[ "$bad" = 0 ] && echo "All good."
exit "$bad"
