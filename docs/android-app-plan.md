# Beuk for Android: plan, second draft

Status: **planning, nothing built.** Written 2026-11-24 against `origin/main`
at `cacfb33`. It replaces the Gemini draft of the same day. Every server
fact below was read from the code; anything not checked is listed under
[Not verified](#not-verified) and says so.

## What it is

A read-only Android app. A writer signs in with their Beuk account, sees
their shelf, opens a book and reads it. It asks for `beuk:read` and nothing
else. It never edits, imports or exports.

## What changed from the first draft

| First draft | This draft | Why |
|---|---|---|
| Port the manuscript grammar to a Kotlin parser | The server renders the reading copy with the studio's own code; the app shows it | The server already runs `contentBlocksToHtml` and `buildBookCss` from `client/index.html` in a fenced worker for the EPUB build. A port is a second grammar that drifts: `src/shares/render.ts` is one, and it has no containers and no Poem Mode today |
| Download the whole book (`GET /api/manuscripts/:id`) | A new slim reading endpoint | The whole book carries history, research files, the notebook and the bible, up to 64 MB stored. None of it belongs on the phone |
| Shelf shows title, date, revision and `bytes` | Shelf shows title and date | There is no `bytes` field. The list returns `id`, `title`, `revision`, `createdAt`, `updatedAt` |
| Book model with top-level `title`, `author`, `settings`, `pictures` | No book model in the app at all | Those keys do not exist (title and author are under `meta`, pictures are `images`). With a server reading copy the app never parses a book |
| Unknown containers in a labelled box | No fallback needed | All 14 container kinds are set by the studio's own code |
| Whole app written in a container with no JDK, never compiled | Built on the Legion in slices; each slice compiles and runs before the next | Uncompiled code is not a deliverable |
| One server change (custom scheme) | Two server PRs: sign-in for a native app, and the reading copy | See [Server work](#server-work) |
| Sign-out wipes the phone | Sign-out also revokes the grant on the server | Without it the refresh token lives 30 more days |

## Decisions carried over

The Gemini draft lists these as confirmed by V. Say so if any is wrong.

1. Package name `studio.beuk.app`, new repository `beuk-android`.
2. Return address is the custom scheme `studio.beuk.app:/oauth/callback`.
3. The app may `POST` only to `/api/oauth/*`. Everything else is `GET`.
4. No analytics, no crash reporter, no third-party data SDK. The app talks
   only to `https://beuk.studio`.

## Open decisions for V

Each has a recommendation. Nothing downstream is built until these are ruled.

1. **Reader surface.** Recommended: the server's reading copy shown in a
   WebView with JavaScript off and network loads blocked. The shell
   (sign-in, shelf, contents, navigation) stays native Compose. The
   alternative is a native Kotlin renderer held to test vectors the server
   exports; it costs a second grammar and gives a plainer page.
2. **Generated pages.** The share reader skips `cover`, `toc`, `halftitle`
   and `titlepage` and uses its own contents list. Recommended: the same
   skip list for v1.
3. **Left-out sections.** A section with `included: false` is not in the
   book. Recommended: the app does not show it, and the contents screen
   says how many were left out ("2 sections left out of the book are not
   shown"), so nothing is hidden without a word.
4. **After the trial.** Not open: already ruled. `src/access.ts` (V,
   2026-10-26 and 2026-10-30) keeps the writer's own words open after day
   21, and `GET /api/manuscripts` and `GET /api/manuscripts/:id` are in
   `NEVER_PAUSED`. Both reading endpoints join that list in PR B, with the
   route-by-route test that list already has.
5. **Second tap on return.** If Chrome will not follow the return page to
   the app by itself (see Gate 0), is one tap on "continue" acceptable for
   v1? Recommended: yes.
6. **Book text at rest.** Recommended for v1: nothing of a book is written
   to the phone's storage; it lives in memory and is gone at sign-out.
   Offline reading is a later slice with its own decisions.

## v1 scope

In:

- Sign in, sign out.
- Shelf: title and last-changed date, in the server's order (newest first),
  pull to refresh, empty state, retry on failure.
- Contents: the book's sections in order, as the studio names them.
- Reader: one section at a time, previous and next, the book's own look.
- Honest states everywhere: loading, failed with the reason, signed out
  because the session ended.

Out, each a later slice:

- Offline reading.
- A night theme for the page (the app's own chrome follows the system).
- The book's embedded fonts. v1 falls back to the system faces in the
  book's font stack, and the reader says so.
- Search, bookmarks, reading position across devices.
- Tablet layouts beyond what Compose gives for free.

## Architecture

```
beuk-android                               beuk.studio
------------                               -----------
Compose shell                              PR A: sign-in for a native app
  SignIn / Shelf / Contents / Reader         register: the app's return address
Auth                                         consent screen and email wording
  PKCE S256, state, Custom Tab               POST /api/oauth/revoke
  refresh under one lock                   PR B: reading copy
  Keystore-held tokens                       GET /api/manuscripts/:id/reading
Api                                          GET /api/manuscripts/:id/reading/:sectionId
  one host, GET only outside /api/oauth      studio's own code in a fenced worker
Reader
  WebView, JavaScript off, network blocked
```

One grammar. The studio's code in `client/index.html` stays the only
reading of a writer's text. The server lifts it (`src/book/studio/closure.ts`),
as the EPUB, the cover wrap and the insights already do.

## Server work

Both PRs are made in this repository on the Legion, tested with
`npm run test:bench`, and shipped as a branch and a PR for V's merge.
Deploys stay V's.

### PR A: sign-in for a native app

1. **Return address.** `redirectUriProblem` (`src/routes/oauth.ts:297`)
   also accepts an exact string from a configured list, holding
   `studio.beuk.app:/oauth/callback`. Exact match on the whole string, so
   there are no rules to write about paths, userinfo or fragments. Every
   other custom scheme stays refused.
2. **Showing the destination.** `new URL(…).host` is empty for a custom
   scheme, so the consent screen (`src/oauth/pages.ts:156`) and the
   "an app was connected" email (`src/email/security.ts:123`) would name
   nothing. One helper returns the host for `https` and the whole string
   for an app address.
3. **Consent wording for an app address.** The screen says the return
   address is the one thing a look-alike cannot fake. That is true of an
   `https` host. It is not true of a custom scheme: registration is open,
   and any app on the phone can claim the scheme. The wording for an app
   address must not make that promise; the scope list is the protection.
   New strings need V's sign-off (`docs/strings-pending-signoff.md`).
4. **Revocation.** `POST /api/oauth/revoke` (RFC 7009), built on
   `revokeClientGrant`, and `revocation_endpoint` in the discovery
   document.
5. No new table and no new page, so no completeness guard should trip.

Later, not v1: verified App Links (`/.well-known/assetlinks.json` bound to
the Play signing key). That makes the return address unfakeable again and
restores the consent screen's promise.

### PR B: the reading copy

1. `GET /api/manuscripts/:id/reading` answers the outline: title, subtitle,
   author, language, the book's CSS, and for each shown section its `id`,
   `kind`, `type`, label and whether it is a poem. `ETag` is the revision.
2. `GET /api/manuscripts/:id/reading/:sectionId` answers that section's
   HTML with the pictures it names filled in.
3. Both sit on the manuscripts router, so `sessionOrScopedBearer` already
   holds a bearer to `beuk:read` for a `GET` (`src/oauth/bearer.ts:83`),
   as it does for `/check` and `/insights`.
4. Rendering is the studio's own code in a fenced worker, with its own
   concurrency cap, timeout and heap cap, as the insights have.
5. The shape above is a proposal. The first task of the PR is to find the
   smallest set of studio functions that renders one section, and to
   report it before building on it.

## The app

### Sign-in

1. If no saved client has ever completed a sign-in, register one
   (`POST /api/oauth/register`). A saved but never-used client is thrown
   away first: the server purges those after a day, and a purged client
   ends on an error page the app never hears about.
2. Make a PKCE verifier, its S256 challenge and a `state`. Keep them only
   for this attempt.
3. Open `/authorize` in a Custom Tab with `scope=beuk:read` written out.
   An empty scope means every scope (`src/oauth/model.ts:212`).
4. On return, check `state`, then exchange the code.
5. **Check the grant.** The token answer's `scope` must be exactly
   `beuk:read`. Anything else: revoke, keep nothing, fail the sign-in and
   say why.
6. Keep the tokens, read `/api/auth/me`, show the shelf.

Denied or abandoned: clear the attempt, show the sign-in screen with a
plain line and the button.

### Tokens

- Encrypted with an AES-GCM key held in the Android Keystore, using the
  platform API directly. No encryption library is added.
- `allowBackup="false"`, and the files are left out of device transfer.
- Refresh runs under one lock, so two requests never spend the same
  refresh token. A refused refresh ends the session: wipe, sign-in screen,
  one line saying the session ended.
- Sign out: call revoke, then wipe, whether or not revoke answered. If it
  did not answer, say so.

### Network rules, enforced in one place

- Release builds: `https://beuk.studio` only. The base address is a build
  setting so a debug build can reach a development server.
- `POST` only to `/api/oauth/register`, `/api/oauth/token`,
  `/api/oauth/revoke`. Any other method outside `GET` fails in the app
  before it is sent, with a unit test per rule.
- This is a second fence. The lock is the token's scope, which the server
  enforces.

### Reader

- WebView with JavaScript off, network loads blocked, file and content
  access off. The page is the server's HTML and CSS, loaded from memory.
- A tapped link opens outside the app, `https` and `mailto` only, after
  showing the address.
- A section that fails to load says so and offers retry. It is never shown
  blank or partial as if it were whole.

### Allowed dependencies

Kotlin, Compose with Material 3, `androidx.browser`, OkHttp,
`kotlinx.serialization`. Nothing from Google Play services or Firebase.
Any addition is named and justified in the PR that adds it.

## Build order

Each gate is run, and its result recorded with the evidence, before the
next starts. A gate that cannot be run is recorded as not run with the
reason; it is not passed.

| Gate | What | Passes when |
|---|---|---|
| 0 | Sign-in spike: PR A on a local server, a throwaway app that only signs in | On a real phone the app receives the code and gets tokens. Recorded as: returned by itself, returned after one tap, or did not return |
| 1 | PR A merged and deployed by V | Sign-in works against `beuk.studio`; the Claude connector still connects |
| 2 | PR B, measured | Each section of V's largest book renders; outline and largest section sizes written down |
| 3 | App: sign-in, tokens, network rules | Unit tests pass; sign-in, refresh, sign-out and a denied consent each seen on a phone |
| 4 | App: shelf and contents | Seen on a phone against real books, empty shelf included |
| 5 | App: reader | A prose chapter, a poem, and a chapter using each container kind compared by eye with the studio's preview |
| 6 | Release checklist | V's, below |

Gate 0 comes first because it is the one claim nobody has tested: whether
Chrome follows the return page's refresh to an app address without a tap.

## Release checklist for V

Manual, never done by an agent:

1. Create the upload key (Android Studio or `keytool`). Keep it out of
   every repository.
2. Create the Play Console entry for `studio.beuk.app` and enrol in Play
   App Signing.
3. Data safety and privacy policy: no third-party SDKs, traffic to
   `beuk.studio` only.
4. Store listing text and screenshots.
5. Confirm both server PRs are deployed before testing a release build.

## Verified

Read from `origin/main` at `cacfb33` unless marked.

- Return addresses are limited to `https` and `http` on localhost:
  `src/routes/oauth.ts:297-310`.
- A custom scheme has an empty host: `oauth.ts:204,253`, and Node's `URL`.
- The return page is a refresh plus a link, because of `form-action 'self'`:
  `src/oauth/pages.ts:174`, `Caddyfile:158`.
- `/api/auth/me` accepts a bearer and returns its scopes:
  `src/routes/auth.ts:319-327`.
- `/api/pictures` is cookie-only: `src/routes/pictures.ts:25`.
- Refresh tokens rotate, reuse revokes the grant, with a 30 second retry
  grace: `oauth.ts:416-461`, `src/oauth/model.ts:138`.
- Unused registrations are purged after a day: `model.ts:237`.
- Shelf list shape and order: `src/routes/manuscripts.ts:22-30,115-122`.
- Book shape: `docs/book-format.md` (38 top-level keys). Stored cap 64 MB:
  `src/config.ts:404`.
- 14 container kinds: `CONTAINER_KINDS` in `client/index.html`.
- The EPUB build runs `contentBlocksToHtml`, `buildBookCss` and
  `chapterOpeningHtml` on the server: `src/book/epub/closure.ts`.
- `src/shares/render.ts` has no container and no Poem Mode handling.
- No revocation endpoint exists.
- Reading the shelf and opening a shelf book are never paused after the
  trial: `NEVER_PAUSED` in `src/access.ts`.
- OAuth is live on prod: the discovery document answered 200 on
  2026-11-24. This does not show which commit prod runs.
- The Legion builds Android from the command line (2026-11-24): Google's
  empty Compose template built to a debug APK (`BUILD SUCCESSFUL`, 36
  tasks). SDK at `%LOCALAPPDATA%\Android\Sdk`, `adb` 37.0.3, platform
  `android-37.0`, build-tools 36.0.0, Temurin JDK 17.0.21.1 at
  `C:\Users\vikra\tools\jdk`, named to Gradle in `~/.gradle/gradle.properties`.
- Versions that build is known to work with, and the app should start
  from: Android Gradle Plugin 9.5.2, Gradle 9.6.0, Kotlin 2.3.20,
  `compileSdk` 37, `minSdk` 24, JDK 17. The CLI's template ships plugin
  9.0.1, which supports API 36.1 at most and cannot build API 37.
- Android Studio on the Legion is still 2022.1.1 RC 1. Its replacement
  with 2026.2.2.10 needs one elevated run that has not happened. It is
  not needed for command-line builds.
- No phone has been attached yet; nothing has been installed on a device.

## Not verified

- Whether Chrome follows a refresh to a custom scheme without a tap. Gate 0.
- Whether a development server's session cookie works over
  `http://localhost` in Chrome on Android (reached with `adb reverse`).
  Gate 0 depends on it; if it fails, Gate 0 runs against prod after PR A.
- That the studio's section renderer can be called by itself, outside the
  EPUB build. First task of PR B.
- How the EPUB code sets a redaction, and whether the redacted words are
  in its HTML.
- Whether the consent page's strings are in an l10n ledger.
- That adding `revocation_endpoint` leaves existing MCP clients untouched.
  Checked at Gate 1.
- Reading-copy sizes for a real picture-heavy book. Gate 2.
- Whether the first draft's colour values match the roles it gave them.
  All 14 values exist in `client/index.html`; the roles were not checked.
