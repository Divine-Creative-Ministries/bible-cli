# Bible CLI for Mac, Windows and Linux

The Bible, your study, and the AI you already use, side by side in one window.
It's [T3 Code](https://github.com/pingdotgg/t3code)'s desktop app with our own
rooms built into it: an unofficial fork based on the T3 Code source code, which
its makers don't make, endorse or support.

## How it's put together

T3 Code runs the agents. It knows how to start Claude, Codex, OpenCode, Grok and
the rest with a person's own sign-in, and it learns new ones faster than we
could. So we don't copy it into this repository. It sits in a folder of its own,
at the exact version in [`upstream.json`](upstream.json), and `make.mjs` lays
ours over it.

| | |
|---|---|
| `overlay/` | Whole files of ours, at the paths they go to. `apps/web/src/bible` is the window: the reader, journal, questions, plans, agents, settings, and the talk beside them |
| `edits.mjs` | The lines of theirs that change, each with its reason |
| `rename.mjs` | Their name for ours, everywhere the app says it. Our own files write `{{T3 Code}}` where they mean the real one |
| `main/` | Our part of the background process: the Bible, the study and the account, from the same packages the phone and terminal use |
| `icons.mjs` | Draws the icons and the disk image from the Open Light fan. Run it when the brand changes |

The window asks for things by name (`main/desk.ts` is the whole list) and has no
other way to a file, a key or the network from here.

## Working on it

You need the Node and pnpm that T3 Code asks for (26.14 and 12.26 for 0.1.17), and
about 3 GB of space. The first run gets T3 Code into `../bible-cli-desktop`, or the folder in `BIBLE_DESKTOP_CHECKOUT`.
Nothing in there is worth editing by hand: the next run puts it back.

```bash
node apps/desktop/make.mjs build     # lay ours over theirs, and build it
node apps/desktop/make.mjs start     # open it
node apps/desktop/make.mjs check     # check the types of our rooms, in their window
npm test -w @bible-cli/desktop       # our own tests
```

Set `BIBLE_CLI_HOME` to another folder to leave your own study out of it, and
`BIBLE_CLI_PACKS` to the folders the Bibles are in (`apps/mobile/packs` and
`apps/mobile/assets/packs`).

## Making something to give people

```bash
node apps/desktop/make.mjs pack mac arm64 signed         # Bible-CLI-…-arm64.dmg and .zip
node apps/desktop/make.mjs pack mac x64 signed built     # the same for Intel, from what's built already
node apps/desktop/make.mjs pack win x64                  # Bible-CLI-…-x64.exe
node apps/desktop/make.mjs pack linux x64                # an .AppImage and a .deb. Only on Linux
```

It lands in `apps/desktop/out`, with every Bible in it. Our version is the one in
[`package.json`](package.json).

**On a Mac**, a downloaded app has to be signed and then checked by Apple
(notarized), or the Mac refuses to open it. `signed` uses the "Developer ID
Application" certificate in the keychain. For Apple's check, set three things
first, from App Store Connect → Users and Access → Integrations → a team key with
Developer access:

| | |
|---|---|
| `APPLE_API_KEY` | The path to the `AuthKey_….p8` file. Keep it out of this repository |
| `APPLE_API_KEY_ID` | The key's ID |
| `APPLE_API_ISSUER` | The issuer ID above the list of keys |

[`entitlements.plist`](entitlements.plist) says what a signed copy may do.

**On Windows**, it isn't signed yet, and Windows warns about it. Where Smart App
Control is on, Windows won't open it at all.

**Windows and Linux** are built by [a workflow](../../.github/workflows/desktop.yml),
on Linux, which can make both. Start it by hand on GitHub, or push to the branch
`desktop-builds`. It gets the Bibles from the release `desktop-packs` of this
repository, so put them there again when they change.

## Trying a finished one

`try.mjs` opens an app the way it'll be given to people, with an empty home and no
account, and checks that it reads, searches, keeps a highlight when it's opened
again, and has its engine up. It leaves pictures of what it saw. The workflow does
this on a real Windows and a real Ubuntu, with the `.deb` and the `.AppImage`.

```bash
node apps/desktop/try.mjs "/Applications/Bible CLI.app/Contents/MacOS/Bible CLI" /tmp/tried
```

## Putting it online

1. Raise the version in `package.json`, and say what's new in [`CHANGES.md`](CHANGES.md).
2. Make both Mac ones and run the workflow. Put everything in one folder.
3. `node apps/desktop/release.mjs <folder>` checks that it's all there, signed by us and
   checked by Apple. With `go` after it, the files go to a release of the public
   repository, and their addresses go into the website's folder.
4. Publish the website. Until then, nobody hears about the new version.

The website has a small file for each kind of computer, `/desktop/mac-arm64.json` and
so on, which the app asks for when it starts and every six hours. A signed Mac copy
then updates itself (`main/updates.ts`); on Windows and Linux it says there's a new
one and opens the website. To go back, put the older version in those files: a copy
that's newer stays as it is, and nobody else is offered the bad one.

To try an update before anybody gets it, pack one with `BIBLE_TRY_VERSION=9.9.9`, and
open the app with `BIBLE_CLI_UPDATES` set to the address of a file that names it.
T3 Code's own updates are never offered.

## Moving to a new T3 Code

1. Put the new tag and its commit in `upstream.json`, and the same version of `t3` in `apps/terminal/package.json`. The two share a folder, so they move together.
2. Run `node apps/desktop/make.mjs check`. If T3 Code changed under one of our edits, it stops and lists each one with its reason. Fix those in `edits.mjs`.
3. Look through the files of theirs that ours stand in for (`*.upstream.tsx` beside them) for anything new.
4. Run the tests, open it, and ask one question each with Claude, Codex and OpenCode.
