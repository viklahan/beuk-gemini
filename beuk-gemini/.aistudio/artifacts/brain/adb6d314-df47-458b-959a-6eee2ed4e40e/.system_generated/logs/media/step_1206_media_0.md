# Agora Part 1, round 4: review of Gemini's drop against the round-3 review's open items

Reviewed 2026-12-14 by Claude. Gemini's brief was `REVIEW-agora-part-1-round-3.md`, including the controller's rulings at
its end. Gemini built round 4 on its own round-3 copy (`drop8`), not on the branch's `4bf5c8bb`. So the port is a
three-way merge per file: ours = `4bf5c8bb`, base = `drop8`, theirs = `drop9`.

A verdict here is a **reading of the code** unless it says a test or probe ran; the observed results are in the last
section. Line numbers are in the drop's files, which are in the worktree unchanged.

Verdicts: **done** / **partly** / **not done** / **regressed**.

## Counts

| Verdict | Items |
|---|---|
| done | 8: fix 5's leftover English; close reasons and status lines; the `AGORA_WS_MAX_PAYLOAD_BYTES` drift; fix 3's lead; T10a, T10b, T10c, T11 |
| partly | 0 |
| not done | 3: fix 2's three leads (the extra encode, the destroyed doc after a rollback, the "chapter" wording) |
| regressed | 1: fix 6. Big books now stay connected (observed), but the per-book auth cache keeps a member's old role: a co-author demoted to viewer can still write any chapter the socket had not opened yet (observed) |

12 rows: the 8 open items the round-3 review left, counting fix 2's three leads separately, plus the four new tests.

**Not committed.** The port sits uncommitted in the worktree (`.claude/worktrees/agora`, `feat/agora-part-1`, HEAD still
`4bf5c8bb`). Every test listed below is green. The red is the role probe in fix 6's row.

## The merge

Only three of the twelve taken files differed between ours and base; the other nine were byte-identical to `drop8` at
`4bf5c8bb`, so for them the three-way merge is the drop's file. All three conflicts were resolved to the drop's side.
`git merge-file --theirs` output equals `drop9`'s file byte for byte for all three.

| File | Ours (4bf5c8bb) | Theirs (drop9) | Taken, and why |
|---|---|---|---|
| `src/agora/wsServer.ts` | round 3 minus fix 6's hunk, plus a comment saying so | the same hunk reworked: per-book auth (`:254-275`), close-reason truncation, ASCII status lines, `maxPayloadBytes` in status frames | theirs. Ours differs from base only by leaving the hunk out. The controller's ruling asked for exactly this rework (one auth per book per socket). Our comment would now be false |
| `tests/agora/agora-server.test.ts` | round 3 minus T10 | T10 replaced by T10a, T10b, T10c and T11 | theirs. Ours differs from base only by removing T10. T10b keeps T10's property (a flood is refused without a database check per message) on the new design, and T10a adds the 200-chapter case the ruling asked for |
| `tests/agora-off.test.ts` | re-pointed at `attachAgoraWebSocket` | re-pointed the same way | theirs, as the stronger of two equal checks. Both check the same four things. Ours tested "the attach function is there" with `ws.slice(ws.indexOf(...)).length > 0`, which is true even when the function is missing (`indexOf` −1 slices the last character). Theirs tests `fnStart > 0` |

## The round-3 review's open items

| # | Item | Verdict | Evidence |
|---|---|---|---|
| 6 | Round 4's fix 6 must keep a 32+-chapter book connected | **regressed** | **Connectivity: done.** Authentication is now per book per socket. `authenticateDocument` caches a `CachedBookAuth` in `conn.bookAuths`, and concurrent chapters await one in-flight promise in `conn.pendingBookAuths` (`hub.ts:471-548`). `recordUnauthMessage` bounds messages queued per pending book (`unauthQueueLimit`, now 512) and books pending per socket (`maxPendingAuthBooks`, 8) (`hub.ts:550-569`, `types.ts:68-70, 85-86`). wsServer counts only messages for a book that is neither authenticated nor cached (`wsServer.ts:257-275`). My 40-chapter probe, the real `AgoraSyncController` with the default config: **1 socket, 0 closes, all 40 chapters' text arrived** (observed; the drop8 port gave 7 sockets and 6 closes). T10a (200 chapters) passes. **Regression (observed):** the role-change route updates only the per-document contexts already on the socket (`routes.ts:829-855`), never `conn.bookAuths`. A chapter the socket opens later is authorised from the cache (`hub.ts:485-491`) with the old role. Probe: a co-author's socket authenticates the spine, the owner changes them to viewer (`PATCH` 200), then they send an `update` for a chapter not yet opened on that socket. On the port the answer is `stored`, and the server's chapter holds the viewer's text. On `4bf5c8bb` the answer is `error write_refused`, and the text is not stored. The client opens new chapter docs on a live socket whenever a chapter is added (`ensureSectionDocs`, `onBodyAttached`). Plan changes are handled: `updateUserPlanState` does refresh `bookAuths` (`hub.ts:792-805`). **Leads, read from the code:** (a) the per-book queue limit of 512 is reached by the studio's own reconnect burst at about 255 chapters with unsynced edits: spine `sync_step_1` + resync `update`, two per chapter, plus awareness. Without unsynced edits it is about 510 chapters. Not probed. (b) the session is now checked once per book per socket, not per document, so a sign-out mid-socket no longer stops a new chapter opening on that socket |
| 5 | The English fix 5 left behind | done | `'Server shutting down'` → `agora.close.shutdown` (`hub.ts:888-890`). The four Origin-check reasons → `agora.error.origin{Missing,Config,Malformed,Mismatch}`, in the request's language (`hub.ts:82-118`). The five picture errors → `agora.error.picture*` (`pictures.ts:75-92`, `lang` passed from `routes.ts:1187-1188`). That is 10 new keys, English as the placeholder in the 14 other packs. `grep` for English messages sent to clients in `src/agora/*.ts` now finds only `snapshots.ts:233` `'Snapshot not found'`, an internal sentinel that `routes.ts` maps to `agora.error.snapshotNotFound` |
| — | Close reasons of at most 123 bytes; ASCII-only HTTP status lines | done | `truncateWsCloseReason` cuts at 123 UTF-8 bytes without splitting a character (`wsServer.ts:55-71`). It is applied to every hub close (`:173`, through `hooks.close`) and to the 4429 refusal (`:206`). The only other close passes an ASCII code (`:292`). The refused upgrade now writes `${status} ${httpStatusText(status)}` (`:162`, table `:36-53`), so the status line is fixed English ASCII. `socket.write` appears only in `refuse` (`:131`). T11 steps 1-3 cover a 400+-byte Japanese reason (4403 is kept, not 1006) and `403 Forbidden` for a bad Origin with `Accept-Language: ja` |
| 1 | The `AGORA_WS_MAX_PAYLOAD_BYTES` drift | done | The server advertises `hub.config.maxPayloadBytes` in every `status` frame (`wsServer.ts:191`, `:337`; wire field `agoraWire.ts:169-170`). The studio takes `min(5 MiB, advertised)` and checks every frame against it (`transport.ts:921-931`, `:613`, `:691`). T11 step 4 lowers the server to 64 KiB and asserts no 1009 and `oversized`. **Residual, read from the code:** a fresh controller uses 5 MiB until its first `status` arrives, so a page load's first reconnect resync could still meet one 1009 under a lowered cap. After that the learned limit holds, so there is no loop |
| 2a | Fix 2 lead: an extra whole-document encode per update | not done | `handleClientUpdate` is unchanged from round 3: `beforeState = Y.encodeStateAsUpdate(doc)` on every update (`hub.ts` round-3 `:529`, now in the same function) |
| 2b | Fix 2 lead: the destroyed doc after a rollback | not done | unchanged: the rollback still swaps a new `Y.Doc` into `liveDocs` and destroys the old one |
| 2c | Fix 2 lead: "chapter" wording for a document that may be the spine | not done | `agora.docTooLarge(One)` and `agora.error.docTooLarge` are unchanged |
| 3 | Fix 3 lead: a resync over the limit flagged small edits | done | An over-limit resync now adds the document to a transient `resyncOversizedDocs` set (`transport.ts:355-356`, `:691-697`). It no longer re-marks pending edits as `oversized`. The set shows the warning and is cleared by any `stored` for that doc (`:983`, `:991`, `:999`) or on destroy. T11 step 5: a 55 KiB chapter under a 64 KiB cap, a tiny offline edit, reconnect; the full-state resync is skipped, the `sync_step_1` diff stores it, the count goes to 0 with no warning, and the server holds the edit |

## New tests (each watched red on `4bf5c8bb`'s source, green on the port)

The red runs used `4bf5c8bb`'s sources with the drop's test file. `truncateWsCloseReason` does not exist there, so the
copy stubbed it: once as identity (the base behaviour), and once as a real truncation to get past T11's first step.

| # | Item | Verdict | Red on `4bf5c8bb` (observed) |
|---|---|---|---|
| T10a | 200-chapter book: one socket, no close, one database auth, text syncs; then a 201-message reconnect burst, still one auth | done | "expected exactly 1 DB auth check for 200-chapter book, got 202" (the base stays connected but checks every document) |
| T10b | A flood for one unauthenticated book: one database check, closed 4408 (`unauthQueueLimit: 2`) | done | "socket must be closed …" (no close within 1.5 s) |
| T10c | Three unauthenticated books with `maxPendingAuthBooks: 2`: closed 4408, at most 2 checks | done | "socket must close when concurrent pending auth books exceed maxPendingAuthBooks" |
| T11 | Truncation, ASCII refusal, advertised cap, non-tainting resync | done | identity stub: "truncated reason must be <= 123 UTF-8 bytes"; truncating stub: status line `'403 Origin mismatch (https://evil.example !== https://beuk.studio)'`, expected `'403 Forbidden'`. Steps 3-5 were not reached on the base, so they were not seen red on their own |

None of the four tests changes a member's role, so none of them can see the regression in fix 6.

## The 9 keeps (ported tree)

| # | Keep | Holds | Evidence |
|---|---|---|---|
| 1 | 404 and 503 upgrade guards | yes | `src/index.ts` unchanged; `wsServer.ts:147` `404 Not Found`, `:157` `503 Service Unavailable` |
| 2 | No `isMissingTableError` | yes | `grep -rn isMissingTableError src tests`: nothing; `access.ts` unchanged |
| 3 | Migration 035 with `agora_removal_notices`, classified, privacy row | yes | `migrations/`, `src/housekeeping/`, `src/account/`, `docs/privacy-inventory.md` unchanged |
| 4 | No Hocuspocus | yes | neither `package.json` nor lockfile taken or changed |
| 5 | Tests on the real migration | yes | the drop's test file changes only the env helper (`onHubResolveAccess`) and the T10 region; header and `createTestDb` path unchanged |
| 6 | T4 through `PUT /api/manuscripts/:id` | yes | unchanged; passes |
| 7 | Palette tints | yes | `agora.css` unchanged; `look.test.ts` 4/4 |
| 8 | Strings section 64 | yes | heading now "180 keys: 34 + 83 + 53 + 10, 2026-12-13", the 10 appended as "no draft". Sections on this branch end at 64 |
| 9 | Invite email, V's wording | yes | `email.ts` and `invite-email.test.ts` unchanged; 3/3 |

Hold list: unchanged. `AgoraHost.tsx`, `Shell.tsx`, the export section, `BookProvider`/import/sample/tour/cloud, the
email-language path and `WIRING.md`'s 60 s sweep are not in the diff. The one `routes.ts` change only passes `lang` to
the picture store.

## Not taken, and why

- `src/routes/manuscripts.ts` (22 lines): `GET /api/manuscripts/:id` would let any Agora member with read access fetch
  the owner's manuscript, through `resolveManuscriptAccess`, and hydrate it with the owner's pictures. It is not part of
  any round-4 item. No round-4 test needs it (the one `GET /api/manuscripts` in the suite is the owner's, `:1869`). It
  widens read access in an off-limits path. Left out; for V if the studio needs members to fetch the shelf copy.
- `vendor/yjs/package.json` + `vendor/yjs/built`: AI Studio's `dist` → `built` rename; ours is the patched Yjs.
- `aistudio-preview.ts`, `package.json` (dev script), `.aistudio/`, `public/`, `metadata.json`, `start-local.ps1`, and
  the deleted Dockerfiles and sim files.
- `client/index.html`: regenerated with `node tools/strings/strings.mjs`. The result is byte-identical to the drop's, so
  every hunk is in the generated string blocks, and the page self-checks were not needed or run.

Taken (via the merge, all equal to `drop9`): `src/agora/{hub,pictures,routes,types,wsServer}.ts`,
`src/book/agoraWire.ts`, `src/i18n/strings/agora.json` (150 strings added = 10 keys × 15 packs; 0 changed, 0 removed),
`studio/src/agora/transport.ts`, `tests/agora/agora-server.test.ts`, `tests/agora-off.test.ts`,
`docs/strings-pending-signoff.md`.

## The unbuilt "Live Critique & Co-Author Presence" plan

`.aistudio/.../adb6d314.../implementation_plan.md` describes activating a Reviewer role, server-validated REST comment
endpoints, `@mentions`, Follow mode and Circle Checkpoints. None of it is in the code:
- The drop8 → drop9 diff of every changed source file has no line mentioning mention, follow, checkpoint, comment,
  feedback, reviewer or critique.
- The role matrix is unchanged: `reviewer: read, leave` and the `editor`/`reviewer` schema-only roles were there before
  this round (`types.ts:43-50, 149`).
- The wire contract gains one optional field (`maxPayloadBytes` on `status`) and no new message type.

## New in the drop, not asked for

- **The studio now trusts `navigator.onLine`** (`transport.ts:470-498`, `:652`, `:714-721`):
  - the `offline` event closes the socket;
  - `connect()` refuses while `navigator.onLine === false`;
  - `isSocketOpen()` reports closed while offline;
  - `online` resets the backoff.

  Not asked for. If a browser ever reports offline while it can reach the server, the circle never connects. No test
  covers it.
- `status` frames are handled even without `readOnly` (for `maxPayloadBytes`).
- `disconnectUser`/`disconnectBook` now also reach a socket whose book is only cached or pending, sending the removal on
  the spine's name (`hub.ts:727-745`, `:764-781`).
- The test env gains `onHubResolveAccess` to count and gate the hub's database checks.

## Hand-off

There is no report from Gemini in the drop: no counts, no "watched red", no "not run". The base side of the drop is
Gemini's own round-3 copy, not the branch as the brief said; the three-way merge above absorbs that.

## Observed test results (2026-12-14, Windows bench, one file at a time, under the memory gate and suite lock)

Server (`node --no-wasm-code-gc --import tsx --test --test-concurrency=1 <file>`), ported tree:

| File | Tests | Pass | Fail | Skip |
|---|---|---|---|---|
| tests/agora/agora-server.test.ts | 26 | 26 | 0 | 0 |
| tests/agora/invite-email.test.ts | 3 | 3 | 0 | 0 |
| tests/agora-off.test.ts | 6 | 6 | 0 | 0 |
| tests/strings-roundtrip.test.ts | 6 | 6 | 0 | 0 |
| tests/localization.test.ts | 13 | 13 | 0 | 0 |
| tests/site-strings.test.ts | 12 | 12 | 0 | 0 |
| tests/strings-placement.test.ts | 5 | 5 | 0 | 0 |
| tests/manuscripts.test.ts | 8 | 8 | 0 | 0 |
| tests/account-portal.test.ts | 25 | 25 | 0 | 0 |

Studio (`npx vitest run test/<file>`): `model-door.test.ts` 54/54, `agora/agora-studio.test.ts` 8/8,
`agora/agora-off.test.tsx` 1/1, `watch-book-updates.test.ts` 1/1, `look.test.ts` 4/4.

Typecheck: root `npx tsc --noEmit -p .` exit 0; studio `npm run typecheck` exit 0 (15 languages × 4421 keys).

Red check on `4bf5c8bb`'s sources with the drop's tests (`--test-name-pattern`): T10a, T10b, T10c and T11 all fail, for
the reasons in the tests table.

Probes (a temporary copy of the test file with two extra tests; removed after the runs; nothing of them is in the port):

| Probe | Port | `4bf5c8bb` |
|---|---|---|
| Real client, 40-chapter book, default config, 6 s | 1 socket, 0 closes, 40 chapters, first "Text 1.", last "Text 40." (limits 512 / 8) | the same (no limit enforced there) |
| Co-author demoted to viewer, then writes a chapter not yet opened on the socket | `stored`; the server's chapter holds the text | `error write_refused`; text not stored |

Not run: the e2e (`studio/e2e/agora-two-writers.mjs`), the page self-checks (the page changed only in generated
blocks), and the rest of both suites.

## Controller ruling at the port (2026-12-14)

- **The role hole is fixed in the port, not held.** The member-role route now drops the socket's cached book auth (`bookAuths`, `pendingBookAuths`) for that book. The next chapter the socket opens then makes one fresh check and reads the new role. Test: "Round 4 port: a co-author demoted to viewer cannot write a chapter their socket opens after the demotion". It was red on the port (`stored`) and is green after the fix (`write_refused`, text not stored). `tests/agora/agora-server.test.ts` 27/0; root tsc 0.
- **Lead, not probed:** an auth already in flight when the role changes can still finish with the old role and cache it. Dropping the pending promise stops it being reused, but not its own result. Round 5 should check the cached role's freshness (e.g. a membership version or updated_at) when the pending check settles.
- **Left for round 5:** the three fix-2 leads; the 512-message per-book queue at about 255 chapters with unsynced edits; `navigator.onLine` trusted with no test; `src/routes/manuscripts.ts` not taken (it would let any circle member read the owner's manuscript through `GET /api/manuscripts/:id`).

## Round 5 asks (the brief for Gemini)

Start from branch `feat/agora-part-1` at **d63b546e** (round 4 as ported, with the role fix below). Say in your report
which tree you started from. Each fix needs a test that fails before the fix and passes after; report the test's name,
that you saw it fail, and every test file you ran with its counts. Say what you did not run.

1. **A login check already in flight when a role changes.** d63b546e drops the socket's cached book auth
   (`bookAuths`, `pendingBookAuths`) in the member-role route (`routes.ts`, the PATCH `/members/:userId` handler). An
   auth that is already running when the role changes can still settle with the old role and cache it. Make a settled
   auth cache its result only if the member's role or removal has not changed since it started (for example a per-book
   generation number, bumped by the role route and by member removal). Test: hold the auth's database check open, change
   the role, release it; the next chapter's write is refused.
2. **Sign-out mid-socket.** The session is now checked once per book per socket, so, read from the code (not probed),
   signing out may no longer stop a new chapter opening on a socket that is already open. First confirm it with the test
   below. When a session ends (sign-out, password change, account deletion),
   close that user's Agora sockets, or re-check the session before a new chapter is authorised. Test: sign out, then open
   a new chapter on the old socket; refused.
3. **The per-book queue limit against the studio's own reconnect.** The limit of 512 queued unauthenticated messages per
   book is reached by the studio's reconnect at about 255 chapters with unsynced edits (spine `sync_step_1` plus a resync
   `update` per chapter, plus awareness). A writer's own large book must never be closed by its own reconnect. Test: a
   300-chapter book, every chapter with an unsynced edit, reconnects on one socket with no close, and every edit is
   stored.
4. **Fix 2's three leads, still open from round 3:**
   - (a) `handleClientUpdate` encodes the whole document (`Y.encodeStateAsUpdate(doc)`) on every update just to roll back.
     Avoid the encode on the normal path.
   - (b) the rollback swaps a new `Y.Doc` into `liveDocs` and destroys the old one, which other sockets' handlers may
     still hold. Roll back without destroying a doc that is in use.
   - (c) `agora.docTooLarge(One)` and `agora.error.docTooLarge` say "chapter" for a document that may be the spine.
     Word them for either. Strings: edit `src/i18n/strings/agora.json`, run `node tools/strings/strings.mjs`, and mark
     the other languages UNSIGNED.
5. **`navigator.onLine`.** Round 4 made the studio refuse to connect while `navigator.onLine === false`. Browsers can report
   offline while the server is reachable, and then the circle never connects. Treat it as a hint only: keep trying the
   socket with the usual backoff, and use the `online` event only to retry sooner. Test: `navigator.onLine` false, the
   server reachable; the circle connects.
6. **Not to touch:** `src/routes/manuscripts.ts`. Round 4's change there would have let any circle member read the
   owner's manuscript through `GET /api/manuscripts/:id`; it was not taken. If Agora needs a member to read the
   book, do it through an Agora route that checks membership and role.
7. **Live Critique & Co-Author Presence (V's plan, all four parts this round).** Build your plan
   `implementation_plan.md` ("Agora Live Critique & Co-Author Presence"): the Reviewer role and margin comments, comments
   that name who wrote them with `@mentions` and the This chapter / Whole book feedback stream, live presence with
   Jump to writer and Follow, and Circle Checkpoints. **Do asks 1–5 first**: the Reviewer role adds a right to the same
   role checks those asks fix. Two changes to the plan, from the review:
   - **Every comment goes through the server, for every role.** The plan has co-authors write comments straight into
     the shared document with an author id their own browser sets, so a co-author could post as someone else. That
     breaks the plan's own rule that clients cannot spoof identity. Create, reply, resolve and delete go through the
     validated endpoints for owner, co-author and reviewer alike. The server stamps `authorId`/`authorName` from the
     session and writes the note into the live document. (Cost, accepted: a comment needs a connection, not offline.)
   - **A restore saves a checkpoint first.** "Restore a checkpoint in place for everyone" overwrites every co-author's
     recent work. Before any restore, the server takes an automatic checkpoint of the current state, named as such, so
     a restore can itself be undone by restoring that checkpoint.

   Keep from the plan: the reviewer stays read-only on the socket (the server refuses its Yjs writes, as viewer's are);
   a reviewer can edit or delete only their own comments; comments never reach EPUB, print PDF, Word or the preview;
   solo Beuk and comments without the new fields render as before; restore is owner-only and confirmed; Follow is local
   to the tab and stops on the follower's own scroll or edit.

   Tests, each seen to fail first:
   - a reviewer's Yjs update is refused, and its comment through the endpoint is stored with the server's name on it;
   - a co-author's comment sent with another member's id is stored under the sender's own id (or refused);
   - a reviewer cannot delete another member's comment; the owner can resolve anyone's;
   - demoting a reviewer to viewer stops their next comment (the round-4 role-cache class, now for `comment`);
   - a restore leaves an automatic checkpoint that restores the pre-restore text;
   - an export of a book with comments contains none of them;
   - `@mention` lists only circle members and is bounded; comment bodies are length-capped.

   New strings go in `src/i18n/strings/agora.json` (run `node tools/strings/strings.mjs`; other languages UNSIGNED).
   If a database table is added, classify it (`BACKUP_TABLES`/`EXCLUDED_TABLES` in `src/housekeeping/backup.ts`, and the
   account-deletion lists in `src/account/data.ts` if it references users).
