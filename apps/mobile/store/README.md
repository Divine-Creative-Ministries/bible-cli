# App Store listing

What the App Store page says, and what goes in Apple's forms. `metadata/` is in the layout
`asc metadata` reads, so a change here can be compared with App Store Connect and sent.

```bash
asc metadata plan  --app 6851777419 --version 1.0 --platform IOS --dir ./metadata --review-dir "$(mktemp -d)" --include localizations,categories --if-exists update
```

`asc metadata approve` and `asc metadata apply` send it. Leave `review-information` out of `--include`
until there's a contact name and phone. The reviewer's password is never written here.

`testflight/description.txt` is what outside testers read in TestFlight. Apple's reviewers of a beta get the same
notes as in `metadata/review-information.json`. Both are typed into App Store Connect with
`asc testflight app-localizations update` and `asc testflight review edit`.

Limits: name and subtitle 30 characters, promotional text 170, description 4,000, keywords 100 bytes.
Don't repeat words from the name or subtitle in the keywords, and don't put another company's name there.

## The pictures

`screenshots/` has what goes on the page, in the order it's shown. The first three are what somebody sees in the search
results. `pictures/make.mjs` draws them, in about ten seconds, from photos of the app in `pictures/shots/`:

```bash
npm run store:pictures               # all of them
npm run store:pictures -- word pad   # only the ones with these in their names
asc screenshots validate --path screenshots/iphone-6.9 --device-type IPHONE_69     # and ipad-13 IPAD_PRO_3GEN_129, watch-46mm WATCH_SERIES_10
```

When a page of the app changes, take a new photo of it: an iPhone 17 simulator (1206 by 2622), a 13 inch iPad Pro
(2064 by 2752) and a 46 mm Apple Watch Series 11 (416 by 496). `pictures/practice-study.ts` fills the app with the same study
again, and says how. What Apple asks of the pictures, and what we add:

- They show the app in use, and nobody real is in them. The study is a made-up one. Its owner is Ruth of Moab, and the
  report is from an AI called Ezra, so no other company's name or logo is on the page.
- Nothing about what it costs, and nothing about other phones or computers.
- The counts in the report are real: `bible` counted them.
- The watch ones have nothing around them. The only change is that the simulator's mark for "no iPhone" is wiped away.

## Before it goes to review

- [ ] The line "draft pending legal review" under the consent wording (`CONSENT_FOOT` in
      `packages/study`) has to go, once a lawyer has read it.
- [ ] `REVIEWER_EMAIL` and `REVIEWER_PASSWORD` on the gateway, and in App Store Connect. On since 2026-12-29, for
      the beta review. Take them out once the app is out.
- [ ] The new terms page is published, with its date set to that day.
- [ ] The website says the app is out, instead of on its way.
- [x] Screenshots for iPhone, iPad and Apple Watch, in `screenshots/`. They still have to be sent.
- [ ] The App Privacy answers below, typed into App Store Connect by somebody who can agree to them.

## Answers for the forms

Drafts. Somebody who speaks for Divine Creative Ministries, Inc. has to agree to them.

**Copyright:** 2026 Divine Creative Ministries, Inc.

**Age rating:** "none" or "no" to every question gives 4+. There's no open web browser, chat between
people, ads, contests or public posting. A note, report, plan or question can be shared by link. Only
people who have the link can open it, and there's no list or feed of what's shared, so "no" to
user-generated content, which Apple describes as content that's broadly distributed. The page has a way
to report it, and we can take it down ("Taking down a shared page" in `apps/gateway/README.md`). The
Bible itself has violence, wine and sexual sin in it. On 2026-12-26, 32 of the 37 results for "bible" in
the US store were 4+, and four said 12+ for those things.

**Countries:** everywhere except
- *France,* for now. The study is locked with standard methods from a library of our own (`@noble`),
  so Apple asks for a French encryption form there. Without France, Apple asks for no document, and
  `ITSAppUsesNonExemptEncryption: false` in `app.json` is right. With France, it becomes `true`, with
  the code Apple gives after reading the form.
- *Mainland China.* Apple's help says apps with religious content need a Chinese permit.

**Content rights:** it does contain third-party content, and we have the rights. The BSB, WEB and ASV are
public domain. So is the KJV, except in the UK, where the Crown still holds rights. Ask a lawyer about
the UK. The Greek, Hebrew and reference data are public domain, CC0 or CC BY, credited in the app.

**App Privacy:** nothing is used for tracking. Everything below is linked to the account and used for
App Functionality only.

| Apple's name for it | What it is here |
|---|---|
| Name | the one somebody gives themselves, if they do |
| Email Address | the one that comes with a login |
| User ID | the account's random ID |
| Device ID | a random ID for each device, and the address for lock screen cards |
| Photos or Videos | the picture somebody gives themselves, if they do |
| Audio Data | the recordings in someone's notes |
| Other User Content | notes, questions, plans and reports, in the saved study, and what an AI may read after consent |
| Sensitive Info | those can show religious beliefs |
| Product Interaction | the page that's open and the last year of reading, after consent |
| Coarse Location | roughly where a request came from, in the server's logs for up to 7 days |
| Other Diagnostic Data | those same logs |

Apple counts data as collected when it's kept in a form we can get at. For whoever has a login we keep the
key to the locked copy of their study too (docs/one-study.md), so what's in that copy counts: their name,
picture and recordings are on the list for that reason alone. What's shared by link isn't, because its key is
only in the link.
