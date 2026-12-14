# Agora Part 1, round 2: finish live circles

This replaces the round-1 findings file. Your second build was read file by file (2026-12-12) and compared with your
first one and with the round-1 findings. Nothing was run against a live socket. Where this file says "read from the
code", it is a reading, not a test result.

## Start here: one branch, not your own copy

Start from branch **`feat/agora-part-1`** of github.com/viklahan/beuk, at commit **`52bcf2ba`**. The zip is
https://github.com/viklahan/beuk/archive/refs/heads/feat/agora-part-1.zip.

That branch is today's main plus your first build, already ported:
- the vendored Yjs (`vendor/yjs`);
- the migration as `033_agora.sql` (not 035);
- the wiring;
- the backup and account-deletion lists;
- the strings in `src/i18n/strings/agora.json`;
- the switch-off tests.

Your second build started again from main `cdd5b83f`, which is four days old and has no `vendor/yjs`. Do not do
that again.

The branch also carries five fixes to your first build. **Keep them:**
1. History no longer closes the open snapshot after every action, for every book.
2. A shutdown no longer drops edits still waiting to be saved.
3. The invite landing page links to `/studio/`; `/next/` is gone.
4. A malformed Agora id gets a 404 instead of leaving the request hanging on an unhandled rejection.
5. The account-deletion test names `agora_books.owner_id`.

Bring your second and third builds' Agora changes onto this branch:
- `src/agora/wsServer.ts` (new);
- `src/agora/hocuspocus.ts`, `storage.ts`, `routes.ts` and `index.ts`;
- `studio/src/agora/AgoraHost.tsx`, `transport.ts`, `CircleDrawer.tsx`, `api.ts` and `agora.css`;
- `tests/agora/agora-server.test.ts`.

Then fix what follows.

## Decision (V, 2026-12-12): your own socket server stays; Hocuspocus goes

Your second build replaced Hocuspocus with your own WebSocket server, `wsServer.ts`, which speaks the studio's JSON
protocol. Keep that, and finish the move:

- **Wiring:** `WIRING.md` attaches `attachAgoraWebSocket(server, hub)` in `src/index.ts` instead of `new Hocuspocus(...)`.
  Give it as an exact diff against the branch's `src/index.ts`.
- **Dependencies:** remove `@hocuspocus/server`, `@hocuspocus/provider` and `@tiptap/extension-collaboration-caret`,
  as exact diffs to `package.json` and `studio/package.json`.
  - Keep `ws` **8.18.0** and `@types/ws` **8.5.14**, exactly as the branch pins them.
  - If your code needs a newer `ws`, name the exact version and the reason. Your build had `^8.23.2`, and caret
    ranges are not accepted.
- **Naming:** rename `src/agora/hocuspocus.ts` to `src/agora/hub.ts`, and remove every remaining Hocuspocus mention
  from comments and `WIRING.md`.

The reason for this decision: your server sends `stored` only after `handleClientUpdate(..., { flushImmediately: true })`
accepts the update. That is the "Saved to the circle" rule exactly. **The cost:** we now own the sync protocol:
- the reconnect;
- the resync (`sync_step_1`/`sync_step_2`);
- presence;
- back-pressure.

That is why test T1 below is required, not optional.

## What your second build got right (keep it)

- **Studio and server match.** They now speak the same protocol; round 1's main blocker is gone (read from the code).
- **"Saved to the circle"** follows the server's answer: `wsServer.ts`, around lines 233–248.
- **Pictures stay out of the live documents:**
  - the server's `externalizeInlinePictures` (`storage.ts`);
  - the studio's `prepareShelfDoc` (`AgoraHost.tsx`);
  - the transport no longer pushes the `blobs` map.
- **Removing a member closes their live connection.** `wsServer.ts` registers each connection (around line 105), the
  hub records each open document (`conn.documents.set`, around line 402), and the member-removal route calls
  `disconnectUser` (`routes.ts`, around lines 185, 207, 627, 693). Read from the code; T1 must prove it.
- **The removal email is sent** when an owner removes a member (`routes.ts`, around line 629). Round 1 wrongly said
  it was never called.
- **Starting a circle now really saves first** (`saveShelfFirst`, `AgoraHost.tsx`, around line 253).

## Your third build: closing a circle (2026-12-12, 10:36)

Kept:
- **The top-bar close button for everyone:** the owner gets "close circle", members get "leave".
- **The drawer's close button and the owner's Remove button.**
- **`POST /api/agora/books/:bookId/close`:**
  - it is owner-only;
  - it writes the live state back into the solo manuscript first;
  - it revokes the members' shares;
  - it deletes the circle and closes every connection (`disconnectBook`).

Fix:

- **C1. Closing a circle tells the members nothing.**
  - The members' rows are deleted with the circle, so no removal notice is recorded.
  - No email is sent.
  - Their devices keep the circle's local copy with nothing telling them to remove it.
  - Edits a member made offline and never synced are lost without a word.

  Closing must give every member what removal gives one member: the notice (with the exact unsynced count, item 3
  below), the email, and the local-copy cleanup after they acknowledge. Write the notices before the delete.

- **C2. The close test claims more than it checks.** Its name says "live edits are mirrored to solo manuscript, sockets
  disconnect", but it opens no socket and makes no live edit. Either prove both (see T1) or rename it to what it
  checks.

- **C3. English typed into the files:**
  - `"Close circle"`;
  - `"Close circle and return to solo"`;
  - `"Close this circle and return … to solo mode?"`;
  - `"Remove"`;
  - the toast `"Circle closed — book returned to solo mode"`;
  - the route's `"Only the book owner can close this circle."`

  All of these go in `src/i18n/strings/agora.json`.

- **C4. The large-file fix is not in this build.** It only adds `*.zip` to `.gitignore`, which is already on the branch.
  An update over 4 MB is still not sent and nothing tells the writer (item 7 below; `transport.ts` is unchanged).

## Fix these, in this order

1. **Agora switches itself on.** In your `src/app.ts` (around line 210) Agora is enabled whenever there is no
   `DATABASE_URL` and `AGORA_ENABLED` is unset.
   - Beuk's test suite runs without `DATABASE_URL`, so every test app would mount Agora, and so would every local run.
   - **Agora is on only when `AGORA_ENABLED=true`. Nothing else turns it on.**
   - Everything AI Studio's preview needs goes into `aistudio-preview.ts` and nowhere else (hand-off rule 2):
     - turning Agora on;
     - your PGlite query lock in `src/db.ts`;
     - the localhost `Host`/`X-Forwarded-Host` fallback in the Origin check.
   - Production keeps the exact Origin match.

2. **A lapsed plan does not take effect live.** `updateUserPlanState` (the hub, around line 650) is exported but called
   from nowhere.
   - Call it wherever a user's plan state changes: the billing webhook and the trial expiry. Give it as an exact diff in
     `WIRING.md`, because those files are off-limits to you.
   - Open connections switch to read-only at once, and the writer sees the notice.

3. **The removal notice cannot work.**
   - The server (`listPendingRemovalNotices`, `access.ts`, around line 337) returns `bookId`, `reason`, `actorName`.
     The studio's `AgoraRemovalNotice` (`studio/src/agora/types.ts`, around line 20) expects `agoraBookId`,
     `manuscriptId`, `bookTitle`, `ownerName`, `removedAt`, `headline`.
   - So the acknowledgement posts to `/api/agora/books/undefined/ack-removal`, and the notice never clears.
   - **Fix:** define the wire types once, in one file both sides import, so a mismatch fails typecheck.
   - The "unsynced edits" count is an in-memory counter (`transport.ts`, around line 167) that starts at 0 after a
     reload. Derive it from the pending updates stored with the document.

4. **Deleting an account or a book tells no one.**
   - `getOwnerDeletionWarning`, `notifyCircleMembersOfOwnerDeletion` and `cleanupMemberOnAccountDeletion`
     (`routes.ts`, around lines 89, 169, 201) are called from nowhere outside `src/agora/`.
   - So account deletion cascades the circle away silently, and so does book deletion.
   - **Fix:** give the exact diffs that call them from:
     - the account-deletion path, before the delete;
     - the book-deletion path in `src/routes/manuscripts.ts`.

5. **Writes from outside the circle are lost.** The three-way merge is imported only by `snapshots.ts`. A write to an
   Agora book through `PUT /api/manuscripts/:id`, the MCP `update_chapter` tool or Aris is overwritten by the next save
   from the live documents. Give the exact diffs that merge them.

6. **Starting a circle on a network error.** If the save throws, the circle starts anyway: `AgoraHost.tsx`, around
   line 317, "proceed with last known revision". That contradicts `StartCircleDialog.tsx`'s own header, which says
   conversion is refused when the save fails. **Refuse, and say why.**

7. **A large change is dropped silently.** `transport.ts` (around line 519) sends an update only up to 4 MB. A bigger
   one is simply not sent, and nothing tells the writer. Show a message, and keep it counted as unsynced.

8. **The end-to-end test cannot run.** `studio/e2e/agora-two-writers.mjs` imports `playwright` (around line 42); the
   repo has `playwright-core`. Copy how the other files in `studio/e2e/` sign in and seed a book.

9. **The studio polls every second.** `AgoraHost.tsx` (around line 100) polls `syncLinkedId` with a 1-second
   `setInterval`. React to the shelf-link change instead: `onAuthChange` is already imported there.

**Unchanged since your first build** (the files are byte-identical), still to fix:
- **Invites:** not tied to the invited address.
- **Sign-in link:** "Sign in to join" (`/?next=`) lands on a page that ignores `next`.
- **Email colour:** the removal and owner-deleted emails use `#F7F5EE`, not the brand cream `#F9F1DD`.
- **English typed into files:** the emails, the landing page and the drawer's `aria-label`. Every string goes in
  `src/i18n/strings/agora.json`.
- **Billing off:** every account counts as paid (`access.ts`, around line 33). Keep that, but say it in a comment and
  pin it in a test.

## Tests that must come with this build

Each test fails on your second build and passes on your fix. Name which test covers which item above.

- **T1, two real clients, one process.** Start the server with `attachAgoraWebSocket` on a real port. Connect two
  writers and one viewer through `studio/src/agora/transport.ts` and prove each of these:
  - Writer A types and writer B receives it.
  - `stored` reaches A only after the row is committed: read it back from the database.
  - The viewer receives the text, their edit is refused, and they stay connected.
  - Removing B closes B's connection.
  - Lapsing A's plan makes A read-only at once.
  - A reconnect after a dropped connection resyncs without loss.
- **T2, the switch.** With `AGORA_ENABLED` unset, no Agora route answers and no socket upgrade is accepted, with or
  without `DATABASE_URL`.
- **T3, the removal notice.** B is removed while offline with 3 unsynced edits, then reconnects. B sees the notice with
  "3", acknowledges it, the notice is gone, and the local copy is closed.
- **T4, outside writes.** A `PUT /api/manuscripts/:id` lands on an Agora book, a live edit follows, and both survive.
- **T5, start on a 3-chapter book.** The circle has 3 chapters on both sides, not 6. A failed save refuses to start.
- **T6, closing a circle.** The owner closes it while member B is connected and member C is offline with 2 unsynced
  edits. Prove that:
  - B's connection closes;
  - the solo manuscript has B's last stored edit;
  - C later sees the notice with "2";
  - both members get the email.

---

## Hand-off rules (these override anything else in this prompt)

**1. Start from `feat/agora-part-1` at `52bcf2ba`, as above, and say so** on the first line of your report.

**2. Never edit these paths, even to make the preview run:**
- `src/app.ts`, `src/auth.ts`, `src/config.ts`, `src/db.ts`, `src/index.ts`, `src/routes/`, `migrations/`, `deploy/`;
- any `Dockerfile`, `docker-compose.yml`, `Caddyfile`;
- `package.json`, `package-lock.json`, `studio/package.json`, `.github/`.

If AI Studio needs something to run the preview (a database fallback, static serving, a different cookie), put all of
it in **one new file**, `aistudio-preview.ts` at the repository root, and import it from nowhere else. We delete that
one file. Changes Agora needs in those paths go in `src/agora/WIRING.md` **as exact diffs against the branch, never as
descriptions**. A section that only describes is not done.

**3. A new rule in `client/index.html` that the book's sections pass through must be named in the server's lists**
(`EPUB_CLOSURE` in `src/book/epub/closure.ts`, `WRAP_CLOSURE` in `src/book/wrap/closure.ts`).

**4. No empty test files.** Every test file has real tests that assert specific values.

**5. Never change an existing translation.** Add new keys only.

**6. New syntax in the writer's chapter text must be named in your report**, with what each export does with it.

**7. Report honestly.** List the tests you ran with their real pass and fail counts. Anything you could not run is
"not run". AI Studio cannot run the server's test suite; say so rather than implying it passed.

**8. Deliver only what changed:** a patch against `52bcf2ba`, or only the changed files, each whole, at its real path.
- Not a whole copy of the repository.
- None of AI Studio's own files: `.aistudio/`, `metadata.json`, `bun.lock`, `public/assets/aistudio`, `data/`.
- No zip archives inside the delivery.
