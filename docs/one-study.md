# One study, everywhere

How the phone, the terminal, the desktop app and the chat connector fit together.

```
   phone            terminal           desktop app         Claude, ChatGPT, …
 apps/mobile      apps/terminal        apps/desktop       custom connector
     │                  │                    │                     │
     ├── packages/scripture  the Bible, offline, from the packs    │
     ├── packages/study      the study, whole, on each device      │
     ├── packages/account    signing in, devices, agents (computers)
     │                  │                    │                     │
     │                  └── T3 Code's engine ┘                     │
     │                      runs the agents already on the computer│
     │                                 │                           │
     └────────────── my.biblecli.org (apps/gateway) ───────────────┘
           accounts · agents and what each may do · the MCP server
           the locked copy of the study · the readable copy, by consent
```

## Two copies, two promises

| | The locked copy | The copy agents read |
|---|---|---|
| For | Your other devices | Agents you connected |
| Holds | Everything, hidden notes and prayers too | What isn't hidden, and only the kinds each agent may see |
| Who can open it | Your devices. With a login the gateway keeps the key too, unless you say no, so it could | The gateway, and the agents you said yes to |
| Switched on by | Nothing: it's on unless "Save my study to my account" is turned off | The consent screen, which can be taken back |
| Where | `/app/v1/sync` | `/app/v1/study`, and the MCP tools |

The web app (`apps/web`) is one more device: the same packages, in a browser, with its database in the browser's own
files. Accounts list it as a computer named after the browser ("Safari on iPhone").

Each device has the whole study in its own database, so it works offline and
nothing is lost if the server goes away. `packages/study` has the format.

## Picking up where you stopped

Stop anywhere, and go on from there on another device. Two places are kept: one for reading, in each book, and
one for listening, to the second.

| | Reading | Listening |
|---|---|---|
| Phone | "Pick up at Romans 8:12", over the page | The small player, still, at the moment you stopped |
| Desktop app, web app | The same, at the foot of the page | The same |
| Terminal | `r` while you read, and `bible open Romans` opens there | `bible listen` |
| Apple Watch | | Its iPhone passes it on, both ways |

- **It's offered, never done for you.** A page you're reading doesn't move because another device did. Saying no
  (the ✕, or turning the page) is kept on that device, and it isn't offered there again until you read on elsewhere.
- **Nothing plays by itself.** The player is only held out, for a week at most. Putting it away puts it away everywhere.
- **The last one wins**, by when it was read or heard and not by when it arrived. So a phone that was offline all day
  doesn't undo what you read since. What a watch heard counts from when it was heard.
- **Another voice stays on the verse.** The two recordings take different times, so the place has its verse too.
- **It's sent when you stop**: on pause, when you leave the app or the window, and once a minute while it plays.
  While you read it goes along about every half a minute. The others hear of it within a second or two if they're open.
- It's part of the locked copy, and agents don't get it. With "Save my study to my account"
  off, each device keeps its own.
- With reading history paused on a phone, neither place is written down there.

`packages/study/src/places.ts` has the rules, and every app goes by them. The public `bible-cli` package on npm has
no account and no study in it, so it has no place to keep. That's the `bible` command's work.

## Letting a device in

There are no passwords. A device that's in lets the next one in, and a login lets one in
when there's no other device to hand (see below).

1. The new one asks for a code and shows it, with a link as a QR code. It sends its public key.
2. The other enters the code, sees what is asking, and says yes.
3. The study key is sealed to the new one's public key and passed through the gateway, which can't open it.

It works in every direction: phone to phone, phone to computer (`bible login device`, or
"Log in" and then "Use another device instead" in the desktop app and the browser), computer to phone
(`bible devices add`, or Add a device). Opened from a link, the one that's in also has to pick which code the
new one is showing, so a link somebody was sent isn't enough.

## Logging in

Nobody has to. Without a login the account has no name on it, and losing every device loses it;
the study is still in any backup. The app offers one once, after the first note is saved.

| Way | Where |
| --- | --- |
| Apple | Phones and computers. Apple's own sheet on an iPhone, the browser everywhere else |
| Google | Phones and computers, in the browser |
| A six-digit code by email | Phones and computers |
| A passkey | iPhones. Offered after another login, never instead of one |

It's one login for all of it: the phone, the desktop app, the browser and the `bible` command. "Log in" is at
the foot of the sidebar and at the top of Settings, and somebody new is asked once before an account is made.

Every way ends in the same thing a code from another device does: a token for this device. An account can have
several logins, and any of them opens it. Two logins with the same email address are never joined by
themselves, because an address can change hands.

**A login is all it takes.** The study is locked on each device before it leaves, and with a login the gateway keeps a
copy of the key, so that a device you log in on opens the study by itself. The copy is wrapped with a secret of the
gateway's own (`STUDY_KEY_SECRET`), which isn't in the database (`apps/gateway/src/study-key.ts`). That is a trade, and
every page that has to do with it says so: we could open a study, and so could somebody who got both, or a court.

- **It takes a yes.** A first login is one, because the page says it under the buttons (`weAsk`, `keep_key`). Whoever had a
  login before this was told we couldn't open their study, so nothing of theirs goes up until they answer, once, on a
  page with two buttons of the same weight (`NOW_OPENS`).
- **It's up to them.** "Logging in opens my study", under Logins, or `bible sync key off`. Turned off, the gateway erases
  its copy and takes no other until they say so.
- **Only a device somebody logged in on is given it.** One that was let in with a code got the key then, or was let in
  without the study on purpose, and it isn't handed the key later because someone logged in elsewhere. One let in
  without the study can't add a login of its own either, and nor can what it lets in, because that login would be given
  the key. Logging in on it with a login the account already has lifts that.
- **The copy goes** when saving is turned off or started again, when the last login is taken off, and with the account.

`KeyCopy` in `packages/api-schema/src/login.ts` has the five ways it can stand.

For whoever said no, a new device gets the account first and then needs the key. In this order:

1. The key the phone kept in iCloud Keychain, or in Google's backup when that is end-to-end encrypted. A phone only puts
   it there when a login isn't enough.
2. Another device that's in, with a code.
3. The recovery code: twenty letters and numbers, made on a device and shown once. The gateway keeps the
   study key locked with it, never the code. It's tried on the device, and it's too long to guess (99 bits).
4. Starting again, which erases the locked copy. What's on the devices themselves stays.

A device that's logged in without the key says so, and saves on the device until it has it. It never makes a
new key by itself, because that would shut the other devices out.

**Your name and picture** are what shows in the corner once you're logged in. They're a record in the study like any
other (`packages/study/src/profile.ts`), locked with the rest, and agents aren't given them. Without
a name, the corner has the address of the login. We don't ask Apple or Google for either.

**Logging out** leaves what you've written on the device, and keeps the key there too, so logging in to the same account
opens the study by itself. In a browser, which may be somebody else's, it takes the study off as well, but only
once all of it is in the account and a login or a recovery code can open it again (`Account.savedThere`). You can say no to
that. Signed out from another device, nothing is taken off and no key is kept.

Logging in to a different account than the one a device is on brings everything down first, and moves only
when nothing would be lost. Deleting an account ends every login on it, and tells Apple to end theirs.

## Asking agents

**In somebody else's app** (Claude, ChatGPT, Grok Bot): the connector at
`my.biblecli.org/mcp`, signed in with OAuth and approved on a device.

**In ours** (the terminal and the desktop app): T3 Code's engine runs the agents
a person already has, with their own sign-ins and their own plans. We don't
resell a model or hold a key to one. The engine is given one MCP server: the
same gateway, as an agent called "Agents on this Mac", which can be limited or
removed like any other. Signed out, it gets the Scripture tools alone.

So a report made in Claude on the web, in ChatGPT, in `bible ask` or in the
desktop app is saved to the same place, and shows up in the Journal on the phone.
A widget goes the same way, into My widgets, once you've seen it in the chat and added it. The terminal and the desktop app show
what was made; only the phone can put it on a home screen, and only the person can place it.

### What an agent may do on a computer

The engine can run commands and change files, because it was made for writing
code. A Bible study needs neither. Every talk runs in the mode that asks first:

- Bible CLI's own tools go through without asking. They're recognized by the tool
  call the request belongs to, never by what the request says: a command is asked
  about in its own words, and those can say anything.
- Anything else stops and shows the person all of what it wants to do. No is one key.
- A key only counts once typing has stopped for a moment, so the middle of a word isn't a yes.
- Codes that would move the cursor or wipe a line are shown, not obeyed, wherever the words came from.
- With nobody there to ask (`--plain` in a script), the answer is no.
- Agents work in a folder of their own (`~/.bible-cli/agents/bible`), which holds only their instructions.

## Keeping up with T3 Code

- The terminal uses the published `t3` package, pinned to an exact version. Its launcher
  downloads the engine from T3 Code's releases and checks it. `packages/agents/src/wire.ts`
  is the only file that speaks its protocol; `talk.ts` is the only one that knows
  what its events mean.
- The desktop app is their whole app, at the version in `apps/desktop/upstream.json`, with
  ours laid over it. [Its README](../apps/desktop/README.md) says how, and how to move to a
  new version. The two versions move together, because the two share a folder.
- Only one engine runs for that folder. When the desktop app opens, an engine the terminal
  started gives way, and open terminals carry on with the app's. While the app is open a
  terminal needs no engine of its own, so it doesn't ask to download one.
- It's run as is. Bible CLI never writes to `~/.t3`, and a person's own T3 Code,
  its projects and its sign-ins are left alone.
- T3 Code is MIT licensed. Its name and logo aren't ours to use: we say what the
  engine is, once, where it's downloaded and in the credits.

## Where things live on a computer

| `~/.bible-cli/` | |
|---|---|
| `study.db` | The study. Only you can read the file |
| `account.json` | This computer's sign-in and keys. Only you can read the file |
| `packs/` | Translations and the Greek and Hebrew |
| `agents/` | The engine, its talks, and the folder agents work in |
