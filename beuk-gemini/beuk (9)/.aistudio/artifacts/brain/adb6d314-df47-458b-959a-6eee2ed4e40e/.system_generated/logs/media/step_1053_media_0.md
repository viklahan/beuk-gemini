# Agora Part 1, round 3: review of Gemini's drop against PROMPT-agora-part-1-round-3.md

Reviewed 2026-12-13 by Claude, item by item, against the prompt it was given. The drop is again a whole-repository copy.
Its base side matches `57a535c0`: every one of the 20 files it changes is byte-identical, on the base side, to the
branch head (checked with `cmp` against the worktree at `57a535c0`). Line numbers below are in the drop's files, which
are now in the worktree unchanged. A verdict here is a **reading of the code** unless it says a test or probe ran. The
observed results are in the last section.

Verdicts: **done** / **partly** / **not done** / **regressed**.

## Counts

| Verdict | Items |
|---|---|
| done | 10: fixes 1, 2, 3, 4; tests T3, T6, T7, T8, T9, T10 |
| partly | 2: fix 5 (English left in the code), fix 7 (the e2e server is fixed, the e2e was not run or reported) |
| not done | 0 |
| regressed | 1: fix 6. The limit is enforced, but a real client opening a book of 32 or more chapters is now refused on every connect (observed, below) |

13 rows: the 7 fixes and the 6 tests. The hand-off rules are below the table and are not counted.

**Not committed.** The port sits uncommitted in the worktree (`.claude/worktrees/agora`, branch `feat/agora-part-1`,
HEAD still `57a535c0`). Two things are red: fix 6's regression (a probe, observed), and
`tests/agora-off.test.ts`, which was already red at `57a535c0` (observed, see the last section).

## The 7 fixes

| # | Item | Verdict | Evidence |
|---|---|---|---|
| 1 | A change between 3.75 and 4 MiB closes the socket and loops | done | One shared constant, `AGORA_MAX_WS_PAYLOAD_BYTES = 5 MiB`, plus `agoraFrameByteLength` (UTF-8 length of the serialized frame), in `src/book/agoraWire.ts:179-186`. The server's `maxPayloadBytes` default takes it (`src/agora/types.ts:81`, used as `ws` `maxPayload` at `wsServer.ts:58`). The studio builds the real frame and checks its length before sending (`transport.ts:585-595` for edits, `:662-682` for resyncs). A refused change is kept as an `oversized` marker and shows `agora.updateTooLarge(One)`. T7 was red at `57a535c0` (close 1009) and is green now (observed). **Lead:** `AGORA_WS_MAX_PAYLOAD_BYTES` (`types.ts:112`, passed through by `docker-compose.yml:161`) can still set the server's limit apart from the studio's constant. If it is ever set below 5 MiB, the gap and the 1009 loop come back |
| 2 | A document state over 5 MiB is not stored, and the writer is never told | done | `AgoraDocTooLargeError` (`storage.ts:65-79`). `handleClientUpdate` tests a near-cap update on a throw-away doc before it touches the live one (`hub.ts:533-556`). It also rolls back if the state is still over the cap after applying (`:560-572`), or if storing throws the new error (`:578-597`). It returns `code: 'doc_too_large'`, and `wsServer.ts:309-316` sends it as an `error` frame with the `seq`. The broadcast to the others now happens only after the store (`:599-601`). The studio marks the change `docTooLarge`, keeps it counted (`transport.ts:900-936`) and shows `agora.docTooLarge(One)` (`:1248-1254`): "This chapter is too large to save to the circle — split it into two chapters or remove large pasted content (n changes waiting)". T8 was red at `57a535c0` (no error frame) and is green now (observed). **Leads, read from the code:** every client update now encodes the whole document an extra time (`hub.ts:529` `beforeState`), on top of the encode that was already there, at up to 5 MiB per keystroke batch; not measured. The rollback swaps a new `Y.Doc` into `liveDocs` and destroys the old one, so anything still holding the old object across an `await` (a direct connection, a snapshot) would keep writing to a destroyed doc; not probed. The message says "chapter" even when the document over the cap is the spine |
| 3 | A reconnect inflates the unsynced count | done | Re-sends on reconnect and `sync_step_2` answers are tracked in `inFlightResyncs` (`transport.ts:354`, `:686-689`), never pushed into `pendingEntries`. Their `stored` ack clears the writer's earlier pending changes for that document (`:941-948`). The map is cleared on close and on destroy (`:776`, `:1201`). The header comment now says `localStorage` (`:13-15`). T3 got 5 instead of 3, and T6 got 4 instead of 2, at `57a535c0`; both are green now (observed). **Lead, read from the code:** when a reconnect's full-state resync of a chapter is itself over the frame limit, the writer's existing small edits for it are re-marked `oversized` (`:671-676`). Those markers are never cleared by a later ack (`stored` keeps `oversized` entries), so the chapter keeps showing "too large" |
| 4 | The studio reaches the book by hand: 6 reds in `model-door.test.ts` | done | The new door function `watchBookUpdates(spine, fn)` (`studio/src/book/store.ts:913-934`) hands back the raw update bytes for the spine and every body, now and later. It has its own test, `studio/test/watch-book-updates.test.ts` (1 test; red at `57a535c0` because the export does not exist, green now). `transport.ts` uses it (`:447-449`) and drops its own `doc.on('update')`. The hand-walk of META is replaced by the existing model function `picRefsInMeta` (`:1123`; same walk, `src/book/editor/model.ts:440-455`). `model-door.test.ts` is unchanged, so its allowlists are unchanged. `store.ts` was already on G3's file list (`:109`). 6 red at `57a535c0`, 54/54 now (both observed) |
| 5 | Error messages still typed in English in the code | partly | Done: every string the prompt named in `routes.ts` and `invites.ts` (`:120`, `:408` included), the fallbacks "Untitled Book" and "The owner" (now `agora.untitledBook` and `agora.defaultOwner`; the SQL `coalesce(..., 'Untitled Book')` was removed so the fallback is applied in the request's language), and three close reasons (`agora.close.removed`, `.left`, `.accountDeleted`). The drawer's close button and the top-bar close label have their own key, `agora.drawerClose`. That is 53 new keys, in `en`, with the English as a placeholder in the 14 other packs. Still English in the code: the close reason `'Server shutting down'` (`hub.ts:768`); the Origin-check reasons (`hub.ts:89-107`), which go out in the HTTP refusal and in the auth error frame; and five picture errors in `pictures.ts:76-89`, which `routes.ts` returns as `error`. **Leads:** the upgrade refusal writes the reason into the HTTP status line (`wsServer.ts:123`), which will carry non-ASCII once these keys are translated. A translated close reason over 123 bytes makes `ws.close` throw; the catch then terminates the socket, so the client gets 1006 instead of 4403 |
| 6 | The server never enforces its unauthenticated-message limit | **regressed** | Enforced: each message for a document not yet authenticated on the connection calls `hub.recordUnauthMessage` before any database call (`wsServer.ts:194-210`). Past the limit the socket closes with 4408. A successful auth gives the slot back (`:228-230`). T10 was red at `57a535c0` and is green now (observed). **But** the default limit is 32 (`types.ts:83`; the prompt's "(2)" came from our round-2 review and was wrong: 2 is only T10's override). The studio sends one `sync_step_1` per tracked document in one burst when a socket opens (`transport.ts:747-764`; `ensureSectionDocs` `:488-500` after hydration), and with unsynced edits a resync `update` per document too, all before any auth completes. **Observed** with a probe: the real `AgoraSyncController`, a 40-chapter book and the default config. On the drop, 7 sockets opened in 6 s, 6 of them were closed with 4408 "Unauthenticated message queue limit exceeded.", and the chapter text never arrived. On `57a535c0`, the same probe opened 1 socket with no close, and the text arrived. So a book with 32 or more chapters (about 16 or more with unsynced edits) can never stay connected. T10 uses `unauthQueueLimit: 2` and three raw frames, so it cannot see this |
| 7 | The end-to-end test can't run | partly | `serve.mjs` now binds first, then builds the real app with `appBaseUrl` set to the bound origin, and attaches `attachAgoraWebSocket` when `app.locals.agoraHub` exists. It proxies `/agora` and `/agora/*` (`serve.mjs:134`, `:172-197`). **Observed** with a probe (`AGORA_ENABLED=true`, `startServer({ api: true })`): `/agora` with no cookie gets `401 Sign in required.`, a wrong Origin gets `403`, another path gets `404`, and `GET /api/agora/status` signed out gets 401. So the socket really is attached, and the header line saying so is now true. The main guard uses `pathToFileURL(process.argv[1]).href` (`agora-two-writers.mjs:277`). The seed uses `meta.language` (was `lang`), and both pages open `?book=<id>` (`cloud/doors.ts:24` reads it). **Not delivered:** the prompt asked Gemini to report whether it could run the e2e and the result. There is no report in the drop. **Not run here:** it needs a `client/next` build (none in the worktree), and a studio build on this 16 GB bench was not "a few minutes". **Side effect, read from the code:** every `api: true` e2e (the `book.mjs` groups, `shelf-switch-time.mjs`) now gets `appBaseUrl = http://127.0.0.1:<port>` instead of `testConfig`'s `http://127.0.0.1`. No e2e asserts on it (grep), but none was run either |

## Tests

| # | Item | Verdict | Evidence |
|---|---|---|---|
| T3 | B removed while offline with 3 edits; reload, reconnect, notice with 3, closed by the app's own path | done | `agora-server.test.ts:1693-1815`. The reloaded controller is started (`:1777`). The 3 is read from `onRemoved`'s count and from `getAgoraState().blockingRemoval.unsyncedCount`, the state the studio's modal renders from (`:1790-1799`). The local copy is closed through `wipeRemovedAgoraBookFromDevice` (`:1802`), the function `RemovalNoticeModal.tsx:91` calls on acknowledge. The modal itself is not rendered or clicked. **Watched red at `57a535c0`: got 5, not 3** |
| T6 | Closing with C offline holding 2 edits; C reconnects and is shown 2 | done | `:2066-2242`. `ctrlCReloaded.start()`. The 2 is read from `onRemoved` and from `blockingRemoval.unsyncedCount` (`:2207-2217`). The ack goes through `wipeRemovedAgoraBookFromDevice` (`:2220`). The persisted count is read only to confirm it is 0 after the wipe. **Watched red at `57a535c0`: got 4, not 2** |
| T7 | A frame over the server's limit is refused by the client, stays counted, never sent, no 1009 | done | `:2394-2470`. A 3.95 MB edit (under the old 4 MiB check; its base64 frame is over 5 MiB). Asserts: no 1009, one socket only, still open, `oversized`, count 1, label `agora.updateTooLargeOne`. **Watched red at `57a535c0`: close codes `[1009]`** |
| T8 | A state over the storage cap gets an `error` frame, the writer is told, the count stays | done | `:2477-2605`. Two 2.7 MB edits; the second takes the state over 5 MiB. Asserts: a `doc_too_large` error frame, no new `stored`, `oversizedError === 'doc_too_large'`, label `agora.docTooLargeOne`, and B never receives the over-cap text. The count is checked only as `>= 1`. **Watched red at `57a535c0`: timed out waiting for the error frame** |
| T9 | `model-door.test.ts` 0 red, allowlists unchanged | done | 54/54 (observed). The file is unchanged from `57a535c0`. **Watched red at `57a535c0`: 6 fail (G3, G4, G6 and three mutation checks)** |
| T10 | The third unauthenticated message is refused with no database auth | done (as a test) | `:2607-2669`, with `unauthQueueLimit: 2`: close 4408, and `authenticateDocument` called exactly twice. **Watched red at `57a535c0`: no close within 1.5 s.** It pins the mechanism, not its effect on a real client (fix 6) |

"Say which ones you watched fail": the drop carries no report, so Gemini's claim cannot be checked. All six were run
here against `57a535c0`'s sources (the base copies of the 18 changed source files put back, the drop's tests kept).
T3, T6, T7, T8, T10 and the new `watch-book-updates` test were red for the named reasons, and `model-door` was 6 red.
All are green on the port.

## Start here: the 9 keeps, checked in the ported tree

| # | Keep | Holds | Evidence |
|---|---|---|---|
| 1 | Socket wiring keeps the 404 and 503 guards | yes | `src/index.ts` unchanged from `57a535c0`. `wsServer.ts:107-121` still refuses other paths with `404 Not Found` and a thrown `checkUpgrade` with `503 Service Unavailable` |
| 2 | No `isMissingTableError` | yes | `grep -rn isMissingTableError src tests`: nothing |
| 3 | Migration `035_agora.sql` with `agora_removal_notices`, classified, in the privacy inventory | yes | `migrations/`, `src/housekeeping/backup.ts`, `src/account/data.ts` and `docs/privacy-inventory.md` are all unchanged from `57a535c0`. The table is at `backup.ts:67`, `data.ts:54` and privacy inventory row `:29` |
| 4 | No Hocuspocus in either `package.json` or lockfile | yes | none of the four files is taken or changed; `grep -i hocuspocus` finds it only in `WIRING.md`'s removed-diff lines (unchanged) |
| 5 | Tests run on the real migration | yes | `agora-server.test.ts:4`, `:170`; no inline schema |
| 6 | T4 through the real `PUT /api/manuscripts/:id` | yes | `:1825-1869` (unchanged by the drop) |
| 7 | Mode-strip tints from Agora's palette | yes | `studio/src/agora/agora.css` unchanged (`color-mix` at `:105`, `:137`); `look.test.ts` 4/4 |
| 8 | Strings section 64 | yes | `docs/strings-pending-signoff.md` section 64's heading now counts "170 keys: 34 + 83 + 53, 2026-12-13", and the 53 new keys are appended inside it as "no draft". On this branch the sections end at 64 (60-64); no collision here. Main now has a 67 for another feature, so it is renumbered at merge, as the prompt said |
| 9 | Invite email in V's approved wording | yes | `src/agora/email.ts` and `tests/agora/invite-email.test.ts` unchanged; 3/3 pass |

## Hold list (unchanged?)

- Mode strip and "Agora · " tab title: unchanged (`Shell.tsx` and the strip's code untouched). `AgoraHost.tsx` changes one
  line, the top-bar close button's label key `history.close` → `agora.drawerClose` (same English, "Close"). That
  button is not the strip.
- "Start a circle" in Export → Archiving & Sharing: unchanged (`AgoraExportSection.tsx`, `ExportModal.tsx` untouched).
- Import, backup, sample, History restore and book switching refused or confirmed: unchanged (none of those files is in
  the drop's diff).
- Emails in the owner's request language: unchanged (`routes.ts` still passes the request's `lang` to the email
  builders; nothing new reads members' languages).
- A trial's end within 60 seconds: unchanged (`WIRING.md` §4's 60 s sweep; `refreshConnectedPlanStates` untouched).

## Hand-off rules

| Rule | Verdict | Evidence |
|---|---|---|
| 1. Start from `57a535c0` and say so | partly | The base fits `57a535c0` (above). There is no report in the drop, so nothing says so. The only round-3 text in `.aistudio/` is a copy of the prompt |
| 2. No edits to off-limits paths | **regressed** | `package.json`'s `dev` script changed again (`tsx aistudio-preview.ts`). `Dockerfile`, `deploy/renderer/Dockerfile`, `tools/school-media/Dockerfile`, `tools/sim/sim.env`, `tools/sim/out` and `vendor/yjs/dist` are deleted. None taken. `src/index.ts`, `src/app.ts`, `migrations/` and `src/routes/` are untouched |
| 3. New rule in `client/index.html` named in the closures | done | none: `node tools/strings/strings.mjs` on the ported `agora.json` regenerates a `client/index.html` byte-identical to the drop's. All three of the drop's hunks are generated string blocks |
| 4. No empty test files | done | the new `watch-book-updates.test.ts` asserts specific values; the server file's new tests all assert |
| 5. No changed translation, no reworded approved English | done | `agora.json`: 0 changed, 0 removed, 795 added (53 keys × 15 packs; the 14 non-English packs carry the English verbatim). The invite email is untouched |
| 6. New chapter-text syntax named | done | none: no import, export or editor-model source is in the diff (the only `studio/src/book` change is the new door function) |
| 7. Report honestly | not done | no report: no counts, no "not run", nothing on the server suite or the e2e. The comments and headers I checked are now true: the e2e header (probe), `transport.ts:13-19`, `wsServer.ts:194-195` |
| 8. Deliver only what changed | **regressed** | Whole-repository copy again, with `.aistudio/` (18 files), `metadata.json`, `start-local.ps1` and `public/assets/aistudio/`. None taken. No `bun.lock`, no zip inside |

## What was not taken, and why

- `package.json`: its only change is AI Studio's `dev` script.
- `aistudio-preview.ts`, `.aistudio/`, `metadata.json`, `start-local.ps1`, `public/`: AI Studio's own files.
- The deletions of `Dockerfile`, `deploy/renderer/Dockerfile`, `tools/school-media/Dockerfile`, `tools/sim/sim.env`,
  `tools/sim/out` and `vendor/yjs/dist`: AI Studio stripping; ours kept.
- `client/index.html`: not copied. It was regenerated from the taken `agora.json` (`node tools/strings/strings.mjs`). The
  result is byte-identical to the drop's, so the drop has no hand edit outside the generated blocks.
- No guard, allowlist or fixture was touched by the drop (`model-door.test.ts`, `tests/fixtures/` unchanged).

Taken (byte copies): `docs/strings-pending-signoff.md`, `src/agora/{access,hub,invites,routes,storage,types,wsServer}.ts`,
`src/book/agoraWire.ts`, `src/i18n/strings/agora.json`, `studio/e2e/{agora-two-writers,serve}.mjs`,
`studio/src/agora/{AgoraHost.tsx,CircleDrawer.tsx,transport.ts,types.ts}`, `studio/src/book/store.ts`,
`tests/agora/agora-server.test.ts`, new `studio/test/watch-book-updates.test.ts`; plus the regenerated `client/index.html`.
Taken into the working tree, **not committed** (see Counts).

## New in the drop, not asked for

- The revoke-invitation button's `aria-label` was `history.close` ("Close"). It is now `agora.revokeInvite` ("Revoke
  invitation"). This is a real fix: the button revokes, it does not close.
- The over-cap check on a throw-away doc before the live doc is touched (`hub.ts:533-556`), and the broadcast moved to
  after the store. Both are part of fix 2's "not stored", but the prompt did not ask for the rollback design.
- Message parsing in `wsServer.ts` moved out of the async block. `conn.closed` is checked after each `await`, and the
  error frame now carries `seq`.
- Every socket and API error reason is localized by `Accept-Language` (`pickAgoraLang`), including the HTTP status-line
  reasons of a refused upgrade (see the lead under fix 5).
- `handleClientUpdate`'s refusal result gains `code` (`payload_too_large`, `doc_too_large`).
- The server suite's resolve hook now stubs `y-indexeddb`'s `clearDocument`/`storeState` and the studio's `sw-register`
  (needed for T3/T6 to import `conversion.ts`), plus a `withMockBrowserEnv` helper that points `fetch` at the test
  server with the member's cookie.
- `serve.mjs` sets `appBaseUrl` to the bound origin for every API-backed e2e (fix 7's side effect).

## Observed test results (2026-12-13, Windows bench, one file at a time, under the memory gate and suite lock)

Server (`node --no-wasm-code-gc --import tsx --test --test-concurrency=1 <file>`), ported tree:

| File | Tests | Pass | Fail | Skip |
|---|---|---|---|---|
| tests/agora/agora-server.test.ts | 23 | 23 | 0 | 0 |
| tests/agora/invite-email.test.ts | 3 | 3 | 0 | 0 |
| tests/agora-off.test.ts | 6 | 5 | **1** | 0 |
| tests/strings-roundtrip.test.ts | 6 | 6 | 0 | 0 |
| tests/localization.test.ts | 13 | 13 | 0 | 0 |
| tests/site-strings.test.ts | 12 | 12 | 0 | 0 |
| tests/strings-placement.test.ts | 5 | 5 | 0 | 0 |
| tests/account-portal.test.ts | 25 | 25 | 0 | 0 |
| tests/manuscripts.test.ts | 8 | 8 | 0 | 0 |

`agora-off.test.ts`'s fail is "off: src/index.ts attaches the /agora upgrade only when the switch is on and the hub
exists" ("the upgrade listener is inside it"). The test looks for `server.on('upgrade'` inside the gate. Since round 2's
port (`2376b732`) `src/index.ts` calls `attachAgoraWebSocket(server, agoraHub)` there instead, and the test was not
updated. **Pre-existing:** run against `57a535c0`'s sources it fails the same way (observed). The drop changes neither
file. Not fixed here: it is a pin on `index.ts`'s wiring and is V's or the branch owner's to retarget.

The same server file against `57a535c0`'s sources (the drop's tests kept): 23 tests, 18 pass, 5 fail (T3, T6, T7, T8,
T10, reasons in the Tests table).

Studio (`npx vitest run test/<file>`), ported tree:

| File | Tests | Pass | Fail |
|---|---|---|---|
| test/model-door.test.ts | 54 | 54 | 0 |
| test/agora/agora-studio.test.ts | 8 | 8 | 0 |
| test/agora/agora-off.test.tsx | 1 | 1 | 0 |
| test/watch-book-updates.test.ts | 1 | 1 | 0 |
| test/look.test.ts | 4 | 4 | 0 |

Against `57a535c0`'s sources: `model-door.test.ts` 6 fail; `watch-book-updates.test.ts` 1 fail (no such export).

Typecheck: root `npx tsc --noEmit -p .` exit 0. Studio: a bare `npx tsc --noEmit -p .` first gave 3 errors
(`agora.drawerClose`, `agora.revokeInvite` not in `UiKey`). The cause was stale gitignored packs in
`src/generated/`. `npm run typecheck` (extract, then `tsc`) exits 0.

Page self-checks (`node tools/page-selfchecks/run.mjs`, with the generated `client/index.html`): 526 run, 520 pass, 6
not, "result: as the ledger says". All 6 are ledger entries: `fullscreen.controls`, `fullscreen.fill-window`,
`pwa.installable`, `sample.spreadbleed`, `zen.sound.buffer-loop` (the ledger's timing entry) and `infra.app.answers`.

Probes (scripts outside the repo or removed after the run; nothing of them is in the port):
- Fix 6, real client, 40-chapter book, default `unauthQueueLimit` 32, 6 s. Drop: 7 sockets, 6 closes with 4408, chapter
  text never arrived. `57a535c0`: 1 socket, 0 closes, text arrived.
- Fix 7, `serve.mjs` with `AGORA_ENABLED=true`: `/agora` 401 without a cookie, 403 for a wrong Origin, 404 for another
  path. The hub exists.

Not run: `studio/e2e/agora-two-writers.mjs` (no `client/next` build in the worktree). The rest of the studio suite and of
the server suite were not run.

## Controller rulings at the port (2026-12-13)

- **Fix 6 not taken.** The per-socket `unauthQueueLimit` counted every message for a not-yet-authenticated document. The studio sends one per chapter at connect, so a book with 32 chapters or more (about 16 with unsynced edits) could never stay connected (the reviewer's 40-chapter probe: 7 sockets in 6 s, 6 closed 4408, no text). The enforcement hunk in `wsServer.ts` is left out; the rest of round 3's `wsServer.ts` (message parsing outside the async block, the `conn.closed` checks, the error frames, the strings) is taken. **T10 is left out with it**: it pinned the same per-socket semantics. The fault was our round-3 prompt's ("the third such message is refused"), not Gemini's.
  - **For round 4:** one shared authentication per *book* per socket (an in-flight promise keyed by book id), with that book's chapters waiting on it; the limit then bounds books pending authentication and messages queued per book, sized well above the largest book. Test it with a 200-chapter book staying connected, and with a flood for one unauthenticated book making one database check.
- **`tests/agora-off.test.ts` re-pointed** (red since the round-2 port `2376b732`). It now checks that `index.ts` calls `attachAgoraWebSocket(server` once, only inside the switch's gate, and adds no upgrade listener of its own, and that `wsServer.ts` registers exactly one upgrade listener inside the attach function. It checks the same property as before, now in the place where it lives. 6/6.
- After the rulings: `tests/agora/agora-server.test.ts` 22/0 (T10 out), `tests/agora-off.test.ts` 6/0, root tsc 0. The other results are the reviewer's, on the same tree before these two changes.
