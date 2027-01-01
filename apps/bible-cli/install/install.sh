#!/bin/sh
# Installs Bible CLI's `bible` command on a Mac or on Linux:
#
#   curl -fsSL https://biblecli.org/install.sh | sh
#
# Nothing has to be there first, and it never asks for a password. What it makes:
#
#   ~/.local/share/bible-cli   the command, and a copy of Node that only it uses
#   ~/.local/bin/bible         what you type
#
# If your terminal doesn't look in ~/.local/bin yet, it adds that to your shell's own file, and says so.
# Run it again any time to get the newest version. To take it away, and keep your study:
#
#   curl -fsSL https://biblecli.org/install.sh | sh -s -- --uninstall
#
# The source is at https://github.com/Divine-Creative-Ministries/bible-cli, in apps/bible-cli/install.
set -eu

PACKAGE=@divine-creative-ministries/bible-cli
# Node, and what its files have to be. pin.mjs writes these.
NODE=24.24.0
SUMS='
b44dda7ea8b483f634fc68905757ce3f75f20a52467d748a12dfc364eb605960 darwin-arm64.tar.xz
9f749d88dc6e897408052afabe47634f9543b3f79a1e019324cbc8adba4c4862 darwin-x64.tar.xz
b6f6681e3560e4d61ffbcd6686e25640624276f4b6b28015647bbeee0fb9a5a8 linux-arm64.tar.gz
1d72b6c0f94bed300f455af7a57c373b1b899cf6768c51176b336a200db5de31 linux-arm64.tar.xz
dde10a3a9dc4b3a942ecd0aef322dd9ed3ad869eebe7988cfba8101efd6ea937 linux-x64.tar.gz
e18f625c59096773a08eabc889e41a9b44a265478ca3ad36441b66f8216dde17 linux-x64.tar.xz
'
BY_NPM="If you have Node 22.13 or newer, this installs it too: npm install -g $PACKAGE"

say() { printf '%s\n' "$*"; }
stop() { printf '\n%s\n' "$*" >&2; exit 1; }
has() { command -v "$1" > /dev/null 2>&1; }
# a path the way a shell reads it back, whatever is in it
quoted() { printf "'%s'" "$(printf '%s' "$1" | sed "s/'/'\\\\''/g")"; }

fetch() { # an address, and the file to put it in
  if has curl; then
    if [ -t 2 ]; then curl -fL --proto '=https' --retry 3 --progress-bar -o "$2" "$1"; else curl -fsSL --proto '=https' --retry 3 -o "$2" "$1"; fi
  elif has wget; then
    wget -q -O "$2" "$1"
  else
    stop "This needs curl or wget to download with."
  fi
}

sum_of() {
  if has sha256sum; then sha256sum "$1"; elif has shasum; then shasum -a 256 "$1"; else openssl dgst -sha256 -r "$1"; fi | cut -d ' ' -f 1
}

# Which Node this computer needs, or why there isn't one
look() {
  case "$(uname -s)" in
    Darwin) os=darwin ;;
    Linux) os=linux ;;
    MINGW* | MSYS* | CYGWIN*) stop 'On Windows it goes in with this instead: powershell -c "irm https://biblecli.org/install.ps1 | iex"' ;;
    *) stop "This is for a Mac or Linux. $BY_NPM" ;;
  esac
  case "$(uname -m)" in
    arm64 | aarch64) arch=arm64 ;;
    x86_64 | amd64) arch=x64 ;;
    *) stop "There's no Node to download for this kind of processor ($(uname -m)). $BY_NPM" ;;
  esac
  if [ "$os" = darwin ]; then
    # a terminal that runs under Rosetta says it's an Intel Mac
    if [ "$(sysctl -n hw.optional.arm64 2> /dev/null || true)" = 1 ]; then arch=arm64; fi
    mac=$(sw_vers -productVersion) major=${mac%%.*} minor=${mac#*.} minor=${minor%%.*}
    if [ "$major" -lt 13 ] || { [ "$major" -eq 13 ] && [ "$minor" -lt 5 ]; }; then
      stop "This needs macOS 13.5 or newer, and this Mac has $mac. Bible CLI also runs in your browser: https://app.biblecli.org"
    fi
  else
    libc=$(getconf GNU_LIBC_VERSION 2> /dev/null || true)
    case "$libc" in
      'glibc 2.'*)
        minor=${libc#glibc 2.}
        if [ "${minor%%.*}" -lt 28 ]; then stop "This Linux is too old for Node $NODE: it has $libc, and it takes 2.28. Bible CLI also runs in your browser: https://app.biblecli.org"; fi
        ;;
      *)
        if has apk; then stop "Alpine has a Node of its own, so use that: apk add nodejs npm && npm install -g $PACKAGE"; fi
        stop "This is for a Linux with glibc, and this one has something else. $BY_NPM"
        ;;
    esac
    if [ "$(getconf LONG_BIT 2> /dev/null || echo 64)" = 32 ]; then stop "This is a 32-bit Linux, and there's no Node to download for it. $BY_NPM"; fi
  fi
}

ours() { # whether ~/.local/bin/bible is one of ours: this one's, or one npm put there
  [ -L "$BIN/bible" ] && case "$(readlink "$BIN/bible")" in *"$PACKAGE"/*) true ;; *) false ;; esac
}

# Has the shell look in ~/.local/bin from now on, and says what it changed
on_path() {
  case ":$PATH:" in *":$BIN:"*) return 0 ;; esac
  line="export PATH=\"\$HOME/.local/bin:\$PATH\""
  case "${SHELL##*/}" in
    zsh) file="${ZDOTDIR:-$HOME}/.zshrc" ;;
    bash)
      file="$HOME/.bashrc"
      # a Mac's Terminal opens a login shell, which reads the first of these there is
      if [ "$os" = darwin ]; then
        file="$HOME/.bash_profile"
        if [ ! -e "$file" ] && [ -e "$HOME/.profile" ]; then file="$HOME/.profile"; fi
      fi
      ;;
    fish) file="${XDG_CONFIG_HOME:-$HOME/.config}/fish/conf.d/bible-cli.fish" line="set -gx PATH \"\$HOME/.local/bin\" \$PATH" ;;
    *) file= ;;
  esac
  new_window=1
  if [ -n "$file" ] && grep -qsF "$line" "$file"; then return 0; fi
  if [ -n "$file" ] && mkdir -p "$(dirname "$file")" && printf '\n# Bible CLI: the bible command is in here\n%s\n' "$line" 2> /dev/null >> "$file"; then
    say "Added ~/.local/bin to your PATH, in $(printf '%s' "$file" | sed "s|^$HOME|~|")."
  else
    new_window=
    say "Your shell doesn't look in ~/.local/bin yet. Add it to your PATH, and then bible works."
  fi
}

uninstall() {
  if [ ! -d "$ROOT" ]; then stop "Bible CLI wasn't installed this way. If npm installed it: npm uninstall -g $PACKAGE"; fi
  if [ -L "$BIN/bible" ]; then case "$(readlink "$BIN/bible")" in "$ROOT"/*) rm -f "$BIN/bible" ;; esac; fi
  rm -rf "$ROOT"
  say "Bible CLI is gone from this computer."
  if [ -d "$HOME/.bible-cli" ]; then say "Your study is still in ~/.bible-cli, and so are the Bibles you downloaded."; fi
}

main() {
  version=latest what=install
  while [ $# -gt 0 ]; do
    case "$1" in
      --uninstall) what=uninstall ;;
      --version)
        if [ $# -lt 2 ]; then stop "Say which version, like this: --version 0.6.0"; fi
        version=$2
        shift
        ;;
      *) stop "It knows --uninstall, and --version with a number." ;;
    esac
    shift
  done
  case "$version" in '' | *[!0-9A-Za-z.-]*) stop "That isn't a version." ;; esac
  if [ -z "${HOME:-}" ] || [ ! -d "$HOME" ]; then stop "This computer doesn't say where your own folder is (HOME), so there's nowhere to put it."; fi
  ROOT="${XDG_DATA_HOME:-$HOME/.local/share}/bible-cli" BIN="$HOME/.local/bin" new_window=

  if [ "$what" = uninstall ]; then uninstall; return; fi
  look
  if { [ -e "$BIN/bible" ] || [ -L "$BIN/bible" ]; } && ! ours; then
    stop "There's another program called bible at $BIN/bible, so nothing was changed. Move it, and run this again."
  fi
  mkdir -p "$ROOT" "$BIN"
  # everything is made in a folder of its own and only moved over when it works, so what you have stays until then
  work=$(mktemp -d "$ROOT/new.XXXXXX")
  trap 'rm -rf "$work"' EXIT
  trap 'exit 130' INT TERM HUP

  home="$ROOT/node-v$NODE"
  if [ "$("$home/bin/node" --version 2> /dev/null || true)" != "v$NODE" ]; then
    kind=tar.xz
    if [ "$os" = linux ] && ! has xz; then kind=tar.gz; fi
    say "Getting Node $NODE, which only Bible CLI will use"
    fetch "https://nodejs.org/dist/v$NODE/node-v$NODE-$os-$arch.$kind" "$work/node.$kind" || stop "Node didn't come down. Check your connection, and run this again."
    want=$(printf '%s' "$SUMS" | sed -n "s/ $os-$arch\.$kind\$//p")
    if [ -z "$want" ] || [ "$(sum_of "$work/node.$kind")" != "$want" ]; then stop "What came down isn't the Node it should be, so it wasn't used. Nothing was changed. Run this again in a while."; fi
    mkdir "$work/node"
    tar -xf "$work/node.$kind" -C "$work/node" --strip-components 1
    # what's only for building programs with it
    rm -rf "$work/node/include" "$work/node/share" "$work/node/CHANGELOG.md" "$work/node.$kind"
    "$work/node/bin/node" --version > /dev/null || stop "Node doesn't run on this computer. The line above says why."
    rm -rf "$home"
    mv "$work/node" "$home"
  fi

  say "Getting Bible CLI"
  # no add-ons to compile, and nothing that runs by itself: this Node has all it needs. (npm would bring the add-ons
  # anyway if this were --global.)
  mkdir "$work/app"
  echo '{ "private": true }' > "$work/app/package.json"
  PATH="$home/bin:$PATH" "$home/bin/node" "$home/lib/node_modules/npm/bin/npm-cli.js" install --prefix "$work/app" --cache "$work/cache" \
    --omit=optional --ignore-scripts --no-audit --no-fund --no-update-notifier --loglevel=error "$PACKAGE@$version" < /dev/null > "$work/said" 2>&1 \
    || { cat "$work/said" >&2; stop "Bible CLI didn't come down, and nothing was changed. The lines above say why."; }
  folder="node_modules/$PACKAGE"
  now=$("$home/bin/node" "$work/app/$folder/bin/bible.js" --version < /dev/null) || stop "It came down but doesn't start, so nothing was changed."
  # in the package's own folder, so the desktop app finds its study tools from here
  printf '#!/bin/sh\nexec %s %s "$@"\n' "$(quoted "$home/bin/node")" "$(quoted "$ROOT/app/$folder/bin/bible.js")" > "$work/app/$folder/bible"
  chmod +x "$work/app/$folder/bible"

  if [ -e "$ROOT/app" ]; then mv "$ROOT/app" "$work/before"; fi
  mv "$work/app" "$ROOT/app"
  ln -sf "$ROOT/app/$folder/bible" "$BIN/bible"
  for old in "$ROOT"/node-v*; do if [ "$old" != "$home" ]; then rm -rf "$old"; fi; done

  say
  say "Bible CLI $now is ready."
  on_path
  first=$(command -v bible || true)
  if [ -n "$first" ] && [ "$first" != "$BIN/bible" ] && [ -z "$new_window" ]; then
    say "There's another one at $first, and your terminal opens that one. If npm installed it, this takes it away: npm uninstall -g $PACKAGE"
  fi
  if [ -n "$new_window" ]; then say "Open a new terminal window, and type: bible"; else say "Type: bible"; fi
}

# the last line, so a download that stops halfway does nothing
main "$@"
