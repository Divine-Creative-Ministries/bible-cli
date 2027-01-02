# Working on Bible CLI

Thank you for looking. A clear report of something that's wrong helps as much as code does.

- **Something's wrong, or you have an idea:** [open an issue](https://github.com/Divine-Creative-Ministries/bible-cli/issues).
  Say what you did, what you saw, and on which device. Please leave out anything private, like your own notes or prayers,
  because anybody can read an issue.
- **A wrong fact, verse or map:** say where you saw it, and a source we can check.
- **A security problem:** tell us privately. [SECURITY.md](SECURITY.md) says how.
- **A change of your own:** a small one can go straight to a pull request. For anything big, open an issue first, so nobody's
  work is wasted.

## Set it up

You need [Node](https://nodejs.org) 24 or newer.

```bash
git clone https://github.com/Divine-Creative-Ministries/bible-cli.git
cd bible-cli
npm run all:install      # every package, and the Bible files
npm run all:check        # typecheck and test it all
```

| To run | Type | More |
|---|---|---|
| The web app | `npm run dev -w @bible-cli/web` | [its README](apps/web/README.md) |
| The `bible` command | `npm run build -w @bible-cli/terminal`, then `BIBLE_CLI_HOME=/tmp/bible node apps/terminal/dist/bible.mjs` | [its README](apps/terminal/README.md) |
| The phone app, on an iPhone simulator | `npm run simulator -w @bible-cli/mobile -- "iPhone 17"` | [What it needs](#the-phone-app) |
| The phone app, on Android | `npm run android -w @bible-cli/mobile` | [What it needs](#the-phone-app) |

`BIBLE_CLI_HOME` keeps what you try away from your own study. The [desktop app](apps/desktop/README.md), the
[study tools and their server](apps/bible-cli/README.md) and the [account server](apps/gateway/README.md) each say how to run
them in their own README.

### The phone app

It has native parts of its own, so Expo Go can't open it. Both commands build the app, put it on the device, and then show
your changes as you make them. The first build takes several minutes.

- **An iPhone or iPad simulator** needs a Mac with [Xcode](https://developer.apple.com/xcode/) 26.4 or newer, its iOS and
  watchOS parts, and [CocoaPods](https://cocoapods.org). It takes no Apple account.
- **Android** needs [Android Studio](https://developer.android.com/studio) and Java 17, with an emulator open or a phone
  plugged in.
- **Your own iPhone** only takes an app that's signed with your Apple account, under an identifier of your own.

To download the other Bibles in it, run `npm run packs:serve -w @bible-cli/mobile` in a second window.

## The Bible files

They're too big for git. `npm run packs` downloads them and checks that each is the one this code was made for: what the apps
come with, or all ten with `-- all`, which is what `all:install` does. To build them from their sources instead, see
`apps/bible-cli/pipeline` and `packages/scripture/tools`.

The phone app comes with the BSB, search by meaning, the word studies, the Septuagint and the study notes. KJV, WEB, ASV,
the cross-references and the Greek and Hebrew download when they're wanted: from your own computer while you work on it, and
from `packs.biblecli.org` and `audio.biblecli.org` ([`apps/files`](apps/files/README.md)) in a release. To use another place,
set `EXPO_PUBLIC_PACKS_BASE_URL` or `EXPO_PUBLIC_AUDIO_BASE_URL` to an `https` address.

## What we ask of a change

- **`npm run all:check` passes.** Don't loosen a test, or a check on the data, to get there.
- **Every fact has a source**, and the source's license lets us use it. The study tools' data is public domain, CC0 or
  CC BY only. The rules are in [their CLAUDE.md](apps/bible-cli/CLAUDE.md).
- **The Bible's words look like the Bible's words.** What a person or an AI wrote never gets mistaken for a verse.
- **It works offline**, unless it can't.
- **It reads plainly**, in the app and in the code. Comments say why.
- **It looks like the rest.** Colors, type and spacing are in `apps/mobile/src/theme/tokens.ts`, and
  [the design notes](docs/design-direction.md) say what the look is for.

`packages/bible-core` is a copy. Change it in `apps/bible-cli/packages/bible-core`, then run `npm run sync:bible-core`.
`apps/bible-cli` has its own lockfile and isn't an npm workspace, because it's what npm publishes.

The pictures in the README are drawn from the apps and from real counts. [`tools/readme`](tools/readme/README.md) makes them.

## What isn't here

- **The website**, biblecli.org. It isn't open source.
- **T3 Code**, which the desktop app is built on. `apps/desktop` fetches it at a pinned version, so it can follow the original.
- **The brand library** (`logo-graphic-library`), which other projects use too.
- **The launch video**, which is 13 GB of footage and renders.

What you send is shared under the same [MIT License](LICENSE) as the rest. The name and the logo aren't part of that:
[TRADEMARK.md](TRADEMARK.md).
