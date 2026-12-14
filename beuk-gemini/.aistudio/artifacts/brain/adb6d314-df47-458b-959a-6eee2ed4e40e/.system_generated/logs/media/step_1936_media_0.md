# Agora Part 1, round 5: review of the port (uncommitted, `wip/agora-round-5-port`)

Reviewed 2026-12-14 by Claude (reviewer-r5). Line numbers are in the worktree's current (ported) files.
**CONFIRMED** = I ran something that shows it (probe, test, typecheck, git). **READ** = from the code only.
Probes live in `C:/Users/vikra/.claude/jobs/6e1695c4/tmp/r5/probes/` (scratch; nothing in the worktree was edited).

## Verdict per ask

| Ask | Verdict | Why (one line) |
|---|---|---|
| 1. In-flight auth vs role change | **done** | Per-book/per-member generation (`hub.ts:350-372`), captured before the membership read and re-checked when the pending auth settles (`hub.ts:543-597`); bumped after the role UPDATE commits (`routes.ts:923`) and by removal/leave/close via `disconnectUser`/`disconnectBook`. Test R5-Ask1b discriminates (READ: without the gen check the settled auth caches `co_author`) and passes (CONFIRMED by the controller's run). |
| 2. Sign-out mid-socket | **partly** | Logout, password change, password reset, revoke-all, revoke-one-device and account deletion all close the user's sockets (`app.ts:222-236,352-357`, `auth.ts`, `account.ts`, `sessions.ts`). Session **expiry** does not (see I-5), and every hook closes *all* the user's sockets on every device, not the ended session's (M-1). |
| 3. 512-message queue vs own reconnect | **done** (client-side) | The studio now authenticates the spine first and holds chapter frames until the spine's `status` arrives (`transport.ts:781-800, 825-840, 960-963`); the server limit is unchanged. R5-Ask3 (300 chapters, an edit in each, one socket, no close, all stored) **passes** once its test harness's `react` stub is fixed (CONFIRMED, see "Reds"). Residual leads in M-4. |
| 4a. No whole-doc encode per update | **done** | `beforeState` encode now only when `docStateBytes` is unknown or near the cap (`hub.ts:682-712`). The post-apply `fullState` encode stays (it was there before and is needed for the cap/store). No test checks it (READ). |
| 4b. Roll back without destroying an in-use doc | **partly** | No more swap/destroy, but also **no rollback**: the post-apply over-cap branch and the `AgoraDocTooLargeError` branch now refuse the update while leaving it applied in the live doc (I-3). Its test cannot see the old bug (it is rejected by the pre-probe, which existed in round 4). |
| 4c. "chapter" wording | **done** | `agora.docTooLarge(One)`, `agora.error.docTooLarge` now say "This section or book metadata…"; 14 packs marked UNSIGNED in section 69 of the sign-off doc (READ + R5-Ask4 asserts the English). |
| 5. `navigator.onLine` as a hint | **done** | `connect()` and `isSocketOpen()` no longer consult it; `offline` only tears down after a failed `GET /api/health` (`transport.ts:480-496, 645-667`). R5-Ask5 **passes** once its harness is fixed (CONFIRMED). |
| 6. `src/routes/manuscripts.ts` untouched | **done** | Not in `git diff HEAD --stat` (CONFIRMED). Members read through new `GET /api/agora/books/:bookId/manuscript` and `GET /api/agora/manuscripts/:manuscriptId`, both via `resolveAgoraMembership` + `read` right (`routes.ts:716-802`); `bookId`/`manuscriptId` are UUID-validated (`routes.ts:379-381`). |
| 7. Live Critique & Co-Author Presence | **partly** | Reviewer role, REST comment endpoints with server-stamped identity, Feedback panel, Jump/Follow and pre-restore labels are built. But the first required change is **not met**: comments still live in the spine, which owners and co-authors write over Yjs unfiltered, so a co-author can still post as someone else and delete anyone's comment (C-1, CONFIRMED). The REST path has no size bound (I-1, CONFIRMED). The restore change was already true before this round. |
| 7, change 1: every comment through the server, server-stamped | **not done** | REST endpoints stamp identity (`comments.ts:309-329, 373-385`), but the socket path is still open (C-1). |
| 7, change 2: automatic checkpoint before restore | **done (pre-existing)** | `restoreAgoraSnapshotInPlace` takes the `pre_restore` checkpoint from the live docs before any write (`snapshots.ts:236-244` vs first write at `:255`). `snapshots.ts` and the restore route are unchanged this round (CONFIRMED, `git diff HEAD --stat`), so R5-Ask7.5 tests round-4 code and cannot have been seen red for this reason. Small window in M-6. |

### Ask 7's listed tests

| Test | Exists | Strength |
|---|---|---|
| reviewer Yjs update refused; endpoint comment stored with server's name | R5-Ask7.1 | real: checks `write_refused` and `authorId == reviewer` |
| co-author comment with another member's id stored under sender's | R5-Ask7.2 | **REST only**. The hole is on the socket (C-1); no test sends a comment over Yjs |
| reviewer cannot delete another's comment; owner can resolve anyone's | R5-Ask7.3 | real (also covers edit/resolve 403) |
| demoting reviewer → viewer stops next comment | R5-Ask7.4 | passes because every comment re-reads the DB; there is no comment cache to go stale. Fine as a guard |
| restore leaves a checkpoint that restores the pre-restore text | R5-Ask7.5 | real, on the live doc; but exercises unchanged code |
| export of a book with comments contains none | R5-Ask7.6 | **EPUB only** (real `buildEpub`, every zip entry). No print PDF, Word or preview test (READ: none of those exporters reads `section.comments`; the only `w:comment` code is DOCX *import*) |
| `@mention` only members, bounded; bodies capped | R5-Ask7.7 + R5-Studio-2 | real (outsider 400, 11 mentions 400, 4001 chars 400, valid mention stored) |

## Reds from the controller's run (cause and fault)

| Red | Cause | Fault |
|---|---|---|
| studio `tsc` EXIT 2, 44 errors | 40 are `t('agora.…')` keys "not assignable": the run called bare `npx tsc` while `studio/src/generated/packs/en.json` (gitignored, made by `scripts/extract-studio.mjs`) predated the regenerated `client/index.html` (08:19:24 vs the log at 08:20:12; the packs were rebuilt at 08:29 by a later vitest run). Re-run with the fresh packs: those 40 are gone (CONFIRMED). **4 remain**, all in `studio/test/agora/agora-round5.test.ts`: `:42` members use `joinedAt` (the type has `addedAt`), `:69` `ownerUserId` is not in `AgoraBookDetails`, `:216/:224` `clientId` is a number (type: `string`) | 40: **run-order artefact** (use `npm run typecheck`, which extracts first). 4: **the drop's** (the drop's own `agoraWire.ts` has `addedAt` and `clientId: string` too, so they never typechecked; vitest does not typecheck) |
| `tests/agora/agora-round5.test.ts` 12/2: R5-Ask3 and R5-Ask5 | `SyntaxError: 'react' does not provide an export named 'useEffect'`. The test's resolve hook stubs `react` with only `useSyncExternalStore` (`:51-55`). `transport.ts → book/store.ts → revision/seal.ts → revision/model.ts → revision/state.ts` imports `useEffect` (CONFIRMED by an import walk); that chain came from main's Suggest work (`f5a8a35b` merge) and the branch's `agora-server.test.ts:114-118` already stubs the fuller set. A probe copy with that stub: **R5-Ask3 and R5-Ask5 both pass** (CONFIRMED) | **merge artefact** (Gemini built on a tree without main's chain). Fix: copy the `react` stub from `agora-server.test.ts:118` |
| studio `model-door.test.ts` 3 failed | All three are guard G3 ("no studio source watches a book's Y.Doc by hand"): `studio/src/agora/FeedbackPanel.tsx:97` `spine.on('update', onUpdate)` in `useBookFeedback`. It is a read-side watch, not a write, but it bypasses `watchBook`/`onBookUpdate` (`book/store.ts:881-893`), which is exactly what G3 forbids | **the drop's** (new file). Do not widen the guard: use `watchBook(spine, bump)` |
| studio `look.test.ts` 1 failed | `agora/agora.css:812` `font-family: var(--book-font, Georgia, serif)`: `--book-font` is declared nowhere (the only near name is `--bv-book-font` in `styles/viewer.css`) | **the drop's** (added this round). Use a declared token |

## Findings

### Critical

**C-1. Comments can still be forged and deleted over the socket by any writer; "every comment through the server" is not enforced.** CONFIRMED.
- Comments are `~c:<id>` entries on the spine's section maps (`src/book/editor/notes.ts:14-24`), and the REST path writes exactly there (`comments.ts:333-350`). The hub applies an owner's or co-author's spine update with no look at those keys: nothing in `src/agora/*.ts` (other than `comments.ts`) mentions `~c:`, `noteFieldOfKey` or `comments` (grep), and `handleClientUpdate` only checks `readOnly` and size (`hub.ts:671-760`).
- Probe A (`probes/r5-probes.test.mts`): a co-author's socket sends a spine `update` built with `writeNoteField` adding a comment with `authorId = owner.id, authorName = 'Pa Owner'` → `stored`; `GET /comments` returns it with the owner's id and name. A second update removing a reviewer's comment (posted via REST) → `stored`; the reviewer's comment is gone. Output: `forge reply: stored`, `delete reply: stored`, `forged present = true authorId==owner = true authorName = Pa Owner | reviewer comment still present = false`.
- So the REST checks (author-only delete, identity stamping) bind the honest client only. R5-Ask7.2 tests REST and cannot see this.
- **Smallest fix:** in `handleClientUpdate` for `docKind === 'spine'`, compare the comment set (by id, across all sections, via `readNoteField`) before and after applying the update on the probe/live path, and refuse (`write_refused`) when a client update adds an id, removes an id while its section still exists, or changes any field of an existing comment (body, author fields, replies, resolved). A comment moving between sections byte-identical (chapter split/merge in `studio/src/chapters/chop.ts`) stays allowed, as does a comment disappearing with its deleted section. Needs the before-read only when the update touches `~c:` keys, so cost stays off the normal path. Add a test that sends the forged and the deleting update over the socket.

### Important

**I-1. The comment endpoints have no size or count bound on the spine: a reviewer can push the spine past 5 MiB, and then nobody can write the spine.** CONFIRMED.
- `openDirectConnection.transact` applies and broadcasts before anything checks size (`hub.ts:942-950`); the cap is only checked when storing (`storage.ts:137-139`), after the live doc and every socket already have the change. There is no limit on comments or replies per section or book, and no rate limit on the routes (`routes.ts:1307-1430`).
- Probe B: spine pre-filled server-side to 2,406 bytes under the cap (setup only), then the **reviewer** posts one in-cap comment (4,000-char body): `POST` → **500** (`AgoraDocTooLargeError` escapes `comments.ts:351-353` as a 500), live spine 5,245,988 bytes, the comment is live (`GET` lists it) but **not in `agora_docs`**; then the owner's 36-byte chapter rename over the socket → `error doc_too_large`. Every later spine write from any writer is refused until restart, and the unstored comment is lost at restart.
- Reaching the cap from empty needs roughly 1,100 4-KB comments; nothing stops a reviewer sending them.
- **Smallest fix:** before `transact` in each comment mutation, check `docStateBytes`/encoded size + the new note against `MAX_AGORA_DOC_STATE_BYTES` minus a margin and return a 413-style `AgoraCommentError`; cap comments per section and replies per comment; map `AgoraDocTooLargeError` to a 4xx, not 500.

**I-2. The owner can rewrite another member's comment and it still shows the other member as author.** CONFIRMED.
- Probe C (`probes/r5-probes2.test.mts`): a reviewer posts "I like this chapter."; the owner `PATCH`es it to "This chapter is terrible." → 200; `GET` shows the new body with `authorId` = the reviewer, `authorName` "Pc Rev".
- `updateAgoraComment` allows an edit when `isAuthor || isOwner` (`comments.ts:470-472`) and keeps `...target` (incl. `authorId`/`authorName`) with the new body (`:481-485`). The plan allowed the owner to resolve/delete any comment, not edit; the brief's identity rule (a comment names who wrote it) is broken for the owner.
- **Fix:** edit only by the author; the owner may resolve or delete.

**I-3. Ask 4b removed the rollback, not only the destroy: an over-cap update that passes the pre-probe is refused but stays in the live doc.** READ.
- `hub.ts:722-729` (post-apply `fullState > MAX`) and `hub.ts:735-745` (`AgoraDocTooLargeError` on `flushImmediately`) return `accepted: false` after `applyUpdate` already changed the live doc, and nothing undoes it. The client is told "refused" while the server holds the text; the doc can no longer be stored; later updates broadcast diffs on top of it.
- Reachable when `docStateBytes` under-states the doc (e.g. a doc already over the cap from I-1: probe B shows the refusal path then holds), or when the applied update grows the state by more than its byte length + 64 KiB (not shown).
- The test (R5-Ask4) rejects in the pre-probe, which existed in round 4, so it never reaches this branch; it would pass on the base too.
- **Fix:** make the pre-probe the only gate: probe on a disposable doc whenever `knownBytes + update` crosses the margin, and keep `docStateBytes` exact on every mutation path (comments and restore included, I-1). The two post-apply branches then cannot fire for a size reason; if they still do, treat it as an internal error (close the sender, evict the doc from `liveDocs` once no socket holds it, reload from `agora_docs`) rather than "refused but kept". Add a test that reaches the branch (e.g. a stale `docStateBytes`).

**I-4. Follow does not stop on the follower's own scroll or typing while the followed writer is active.** READ.
- `AgoraHost.tsx` (Follow effect): every peer caret change calls `jumpToPeer`, which sets `programmaticScrollUntilRef = now + 500`; `cancelIfManual` ignores wheel, touchmove, **keydown** and pointerdown inside that window. A followed writer who is typing moves the caret more often than every 500 ms, so the follower's own keystrokes and scrolls are swallowed and the view keeps jumping. The brief's keep: "Follow … stops on the follower's own scroll or edit".
- R5-Studio-4 tests only "peer leaves → follow clears", not scroll or edit.
- **Fix:** never suppress `keydown`/`pointerdown`; for wheel/touch, compare against the scroll the follow itself caused (e.g. a flag set and cleared around `scrollIntoView`), not a time window refreshed by the peer. Add a test.

**I-5. Session expiry does not end the socket; a cached book keeps opening chapters.** CONFIRMED.
- Probe E: a socket authenticates the spine; every session of the user is set to expired in the database; the socket then opens a chapter it had not opened → `sync_step_2` (served, not refused).
- The session is read once per book per socket (`hub.ts:545`); `purgeExpiredSessions` (`auth.ts:88`) deletes rows without the hook. Ask 2 named sign-out, password change and deletion; expiry is the remaining way a session ends.
- **Fix:** keep `expiresAt` from `resolveSession` in `CachedBookAuth` and treat a cached auth past it as absent (re-check), or close sockets whose session expired on the hourly purge.

### Minor

- **M-1.** Every session hook calls `disconnectUser(userId, undefined, 'signed_out')` (`app.ts:224,235,355`), closing the user's sockets on *every* device, including sessions that are still valid (one-device revoke, password change from this device). The studio reconnects on 4401 (`transport.ts:808-822`: only 4403/`removed`/`not_member` are terminal), so it heals, but each device sees a drop. Fix: record the session token hash on the connection and close only matching sockets (and all on reset/revoke-all). CONFIRMED by probe D: logout on device 1 → device 2's socket closed 4401 while device 2's session still answers `/api/auth/me` 200.
- **M-2.** In `account.ts` (reset `:228`, password `:263`, revoke-all `:282`) and `sessions.ts:72` the hook is not wrapped: a throw would turn a committed password change into a 500 (and skip `clearSessionCookie` on reset). `routes/auth.ts:319-325` does wrap it. Today's callee is unlikely to throw (`ws.close(4401)`), but wrap them like logout. READ.
- **M-3.** After three generation changes during one auth, `authenticateDocument` throws `not_member` (`hub.ts:603`); `wsServer.ts:284-292` turns that into a `removed` frame + 4403, which the studio treats as removal (terminal) for a member who was never removed. Throw a retryable code instead. READ.
- **M-4.** Ask 3 relies on the client: if the spine's `status` never comes (spine auth error frame, e.g. M-3 or a transient DB error), `awaitingSpineReconnectAuth` stays set and chapters are never re-synced on that socket, with no close (`transport.ts:960-963`). Add a timeout fallback. Also `invalidateMemberAuth` drops `pendingBookAuths` but not `pendingBookQueues`, and the old auth's `finally` then clears the new auth's queue count (`hub.ts:584-590`): the flood bound under-counts after a role change. READ.
- **M-5.** Comment error texts are English literals (`comments.ts:102,106,112,126,132,139,159,233,237,271,444,471,474,534`), unlike the rest of `src/agora` after round 4. Move to `agora.json`. READ.
- **M-6.** Restore window: between the `pre_restore` checkpoint (`snapshots.ts:237`) and the first overwrite (`:255`) there are awaits (`assembleAgoraBook` again, `loadDocument`); a co-author's edit landing there is in neither the checkpoint nor the result. Take the checkpoint and the writes without an intervening await, or re-assemble from the same live docs. READ.
- **M-7.** Comments carry `authorId` and an email-derived `authorName` (`access.ts:573-580`) into the owner's manuscript mirror, backups and checkpoints. When a member deletes their account these stay in the owner's book. Needs V's ruling (privacy inventory); no table is involved. READ.
- **M-8.** `useBookFeedback` re-walks every section's comments on every spine update (`FeedbackPanel.tsx:90-103`), i.e. on every structure change and every comment, for each mounted user of the hook. Fine for now; note for large books. READ.
- **M-9.** `comments.ts` mirrors the manuscript twice per comment (once in `disconnect`, `hub.ts:956`, once explicitly, e.g. `comments.ts:355`). READ.

## Security checklist (part 3 of the brief)

- Membership/role on every new route: the five comment routes go through `requireCommentMember` (fresh `resolveAgoraMembership`, `read` for list, `comment` + paid plan for writes) (`comments.ts:166-199`); the two read routes through `resolveAgoraMembership` + `read`. No route found without it. READ.
- Identity from the client: ignored on REST (body fields not read; R5-Ask7.2). Taken from the client on the socket path (C-1).
- `manuscripts.ts`: unchanged (CONFIRMED).
- Sign-out hooks: fire on logout, password change (only when other sessions were revoked), reset, revoke-all, revoke-one, account deletion (existing `routes.ts:336`). Not on expiry (I-5). Over-broad (M-1). Unwrapped in 4 of 5 places (M-2).

## New tables (part 4)

None. No migration, no `create table` in the diff, and `src/housekeeping/backup.ts` / `src/account/data.ts` are not touched (CONFIRMED: `git status --porcelain`, `git diff HEAD --stat`, grep of the diff). Comments live in the existing spine documents, so they are covered by `agora_docs`/`agora_snapshots`/`manuscripts` classification already. Privacy note in M-7.

## What I ran

- Probe A and B (`probes/r5-probes.test.mts`): 2/2 ran, outputs quoted above.
- Probe C, D/E (`probes/r5-probes2.test.mts`): 2/2 ran, outputs quoted above.
- A copy of `tests/agora/agora-round5.test.ts` with only the `react` stub and paths changed (`probes/r5-ask35-fixedstub.test.mts`), `--test-name-pattern "R5-Ask3|R5-Ask5"`: 2 pass, 0 fail.
- Studio `npx tsc --noEmit -p .` with the current generated packs: 4 errors, all in the drop's studio test.
- Import walk from `transport.ts` to `revision/state.ts` (`probes/chain.mjs`).
- Not run: whole suites, the e2e, page self-checks, the studio Follow behaviour (UI only).

---

## Controller ruling at the port (2026-12-14)

- Ported as a three-way merge (ours = `feat/agora-part-1` f5a8a35b, which already had main merged in; base = drop 9;
  theirs = drop 10): **5b4f8914**, the drop as it came. **cf1cc6f4** has the port fixes. Branch pushed at cf1cc6f4.
- **Not taken:** `package.json` (only a lint script was added), `package-lock.json`, AI Studio files. Strings were
  regenerated from `agora.json` instead of taking the drop's `client/index.html`. The drop's sign-off section 65 is
  section **69** here.
- **Fixed at the port, none by loosening a guard.** These were the four reds above:
  1. The round-5 server test's `react` stub now has the hooks main's import chain needs.
  2. `FeedbackPanel` watches through the store's `watchBook`, for the spine only, instead of `spine.on('update')`
     (model-door G3).
  3. The quote's font was the undeclared `--book-font`; it now uses the comment cards' quote face.
  4. The studio round-5 test's fixtures now typecheck against the real types.
- **Not fixed at the port:** C-1 and I-1 to I-5 go back to Gemini as round 6. Agora is switched off in prod and the
  branch is a draft, so nothing here is live.
- **M-7, V's ruling (2026-12-14):** a deleted member's comments stay in the owner's book, under their name with
  "deactivated" next to it (round-6 ask 8).

## Round 6 asks (the brief for Gemini)

Start from branch `feat/agora-part-1` at **cf1cc6f4**: round 5 as ported, plus the four port fixes above. Keep the
port fixes: watch the book only through `watchBook` (never `doc.on('update')` outside `book/store.ts`), and use only
declared CSS tokens. State in your report which tree you started from.

Every fix needs a test that **fails before the fix and passes after**. Report its name and that you saw it fail. Two
round-5 tests could not fail on the old code: R5-Ask4 is rejected by the round-4 pre-probe, and R5-Ask7.5 tests a
checkpoint-before-restore that already existed. Replace them with tests that reach the code they claim to test. List
every test file you ran, with its counts, and say what you did not run.

1. **C-1, Critical: comments over the socket.** "Every comment goes through the server" is enforced only for honest
   clients. A co-author's spine update can add a comment under the owner's id and name, or delete another member's
   comment, and the server stores it (probe in the review). In `handleClientUpdate`, for a spine update that touches
   `~c:` keys:
   - refuse (`write_refused`) an update that adds a comment id, removes one whose section still exists, or changes
     any field of an existing comment;
   - allow a comment that moves unchanged between sections (chapter split or merge, `studio/src/chapters/chop.ts`),
     or that disappears with its deleted section.

   Tests: the forged comment and the deleting update, sent over the socket, are refused. A chapter split and a merge
   that carry comments are still accepted.
2. **I-1: bound comments on the spine.** Before each comment mutation, check the spine's size plus the new note
   against `MAX_AGORA_DOC_STATE_BYTES` minus a margin, and answer 413, not 500. Cap comments per section and replies
   per comment; give the caps in your report. Test: a spine near the cap refuses the comment with 413, the live doc
   is unchanged, and the owner can still rename a chapter.
3. **I-2: only the author edits a comment.** The owner may resolve or delete any comment, but not rewrite another
   member's words. Test: the owner's edit of a reviewer's comment is refused, and the text is unchanged.
4. **I-3: no "refused but kept".** Make the pre-probe the only size gate, and keep `docStateBytes` exact on every
   path, including comments and restore. If a post-apply branch still fires, treat it as an internal error: close the
   sender, then evict and reload the doc once no socket holds it. Test: reach that branch (for example with a stale
   `docStateBytes`); the live doc doesn't keep the refused update.
5. **I-4: Follow stops on the follower's own scroll or typing,** even while the followed writer is typing. Never
   suppress `keydown` or `pointerdown`. For wheel and touch, compare against the scroll that Follow itself caused,
   not a time window that the peer's caret keeps renewing. Test: a peer types continuously; the follower presses a
   key and scrolls; Follow stops.
6. **I-5: session expiry.** A cached book auth must not outlive its session. Keep the session's `expiresAt` in the
   cached auth and re-check after it, or close sockets whose session expired. Test: expire the session, then open a
   chapter on the old socket; refused.
7. **Minor, in this round:**
   - **M-1:** close only the ended session's sockets (keep the token hash on the connection; close all of the user's
     sockets on reset and revoke-all).
   - **M-2:** wrap every session hook as logout does.
   - **M-3:** use a retryable code, not `removed`, when the generation changes three times during one auth.
   - **M-4:** a timeout fallback for a spine status that never arrives. Also clear `pendingBookQueues` with
     `pendingBookAuths`.
   - **M-5:** comment error texts go in `agora.json`; other languages UNSIGNED.
   - **M-6:** no await between the pre-restore checkpoint and the overwrite.
8. **M-7, V's ruling: a deleted member's comments keep their name, with "deactivated" next to it.** When a circle
   member deletes their Beuk account, their comments and replies stay in the owner's book, shown as their name
   followed by "deactivated" (for example "Mara Jones · deactivated", in the panel's own unboxed metadata style).
   - Mark it when the comments are shown, not by rewriting them: the server tells the studio which comment authors no
     longer have an account (for example a `deactivated` flag on each comment, or the list of such author ids, in the
     comments response). The stored `authorId` and `authorName` stay as they are.
   - Only a deleted account counts. A member who was removed from the circle, or who left it, still has an account and
     is not deactivated.
   - A deactivated author's comments can be resolved or deleted by the owner as before. No one can edit them (I-2: only
     the author edits, and the author is gone).
   - The word goes in `src/i18n/strings/agora.json` (for example `agora.comment.deactivated`); other languages UNSIGNED.
   - Comments still never reach EPUB, print PDF, Word or the preview.

   Tests (each seen to fail first): delete a commenter's account, and the comments response marks their comments
   deactivated, with the name unchanged; the Feedback card shows the name with "deactivated"; a removed member's
   comment is not marked; the owner can still resolve and delete a deactivated author's comment.
9. **Not to touch:** `src/routes/manuscripts.ts` stays owner-only. If a database table is added, classify it in
   `src/housekeeping/backup.ts` and, if it references users, in `src/account/data.ts`.
