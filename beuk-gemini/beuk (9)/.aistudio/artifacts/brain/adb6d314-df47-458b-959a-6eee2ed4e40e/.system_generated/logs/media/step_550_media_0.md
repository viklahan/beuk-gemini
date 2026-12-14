# Agora Part 1, round 3: close the gaps round 2 left

Your round-2 build (`beuk (7).zip`, 2026-12-12) was reviewed item by item against the round-2 prompt and ported onto
the branch. Of 46 items, 35 are done, 8 are partly done and 3 regressed. The port fixed all 3 regressions. This round
finishes the 8.

Where this file says "read from the code", it is a reading of the code, not a test result.

## Start here: the branch as it is now

Start from branch **`feat/agora-part-1`** of github.com/viklahan/beuk, at commit **`57a535c0`**. The zip is
https://github.com/viklahan/beuk/archive/refs/heads/feat/agora-part-1.zip.

That branch is today's main plus your round-2 build, already ported. **Work from it, not from your own copy.** It differs
from your drop in these ways. **Keep every one of them:**

1. **The socket wiring keeps its two guards** (`src/index.ts`).
   - An upgrade on any path other than `/agora` gets a 404.
   - A failed session or database check gets a 503.

   Your `WIRING.md` §4 diff deleted both. A missing guard here means a request that is never answered, or an unhandled
   rejection.
2. **A missing `agora_removal_notices` table is no longer swallowed.** `isMissingTableError` is gone from `access.ts`. The
   table ships in the same migration as `agora_books`, so "not migrated yet" can't happen. Swallowing it could only hide
   a real failure and lose every notice without a word.
3. **The migration is `035_agora.sql`**, including `agora_removal_notices`. It is classified for backup and account
   deletion, and has a row in the privacy inventory.
4. **Hocuspocus is gone from both `package.json` files** and their lockfiles. Don't add it back.
5. **The tests run on the real migration.** The inline schema copy is removed from `agora-server.test.ts`.
6. **T4 goes through the real `PUT /api/manuscripts/:id` route**, not `applyOutsideWriteToAgoraIfNeeded` directly.
7. **The mode strip's colours are tints of Agora's own palette.** Your two raw colours failed the studio's look guard.
8. **The strings section is 64 in `docs/strings-pending-signoff.md`.** It may be renumbered when it merges; that's ours.
9. **The invite email is V's approved wording again** (V, 2026-12-12). Your round 2 replaced it.
   - Subject: "{owner} invited you to write {book} with them in Agora".
   - Body: "{owner} asked you into the circle of {book}, as a {role}. Let's collaborate and write together."
   - Then "Join the circle", and "This invitation keeps for {days} days."
   - There is no headline and no footer.

   `tests/agora/invite-email.test.ts` pins it word for word. **Do not reword it, and do not add lines to it.** A new
   claim about what Agora does ("every keystroke merges cleanly, even offline") goes nowhere unless a test proves it.

## Hold: V is deciding these. Don't change them, don't extend them

Round 2 added these without being asked. They stay exactly as they are on the branch until V rules:

- the Agora mode strip above the top bar, and the "Agora · " tab title;
- "Start a circle" moved from the top bar into Export → Archiving & Sharing;
- import, backup, the sample, History restore and switching books being refused or confirmed while an Agora book is
  open;
- emails going out in the owner's request language, not each member's;
- a trial's end taking effect within 60 seconds, not at once.

## Fix these, in this order

**1. A change between 3.75 and 4 MiB closes the socket and loops** (item 7, read from the code).
- **The two limits:** the client checks the binary update against 4 MiB (`transport.ts:562-573, 639-649`). The server's
  limit is `maxPayload`, 5 MiB, and it applies to the JSON frame. Base64 makes the frame about 4/3 the update's size.
- **The loop:** an update from about 3.75 MiB up passes the client check. The server then closes the socket with 1009,
  and the reconnect sends it again.
- **The fix:** check the size of the frame you will actually send, against the server's real limit. Take that limit
  from one shared constant both sides import, not two numbers.
- **What the writer sees:** a change that is too big shows the existing `agora.updateTooLarge` message. It stays
  counted. It is never sent in a loop.

**2. A document state over 5 MiB is not stored, and the writer is never told** (item 7, read from the code).
- **What happens now:** `storeAgoraDocState` throws above 5 MiB (`storage.ts:121-125`). `handleClientUpdate` rejects.
  `wsServer.ts:294-296` only logs it. No `stored` and no `error` frame reach the writer, so the unsynced count never
  clears.
- **The fix:** send the writer an `error` frame with a reason the studio shows, in plain words, through a new string
  key. The count stays, because the change was not stored. Say what the writer can do.

**3. A reconnect inflates the unsynced count** (item 3b, read from the code).
- **What happens now:** a reconnect re-sends every tracked document and **adds** a marker per send (`transport.ts:715-732`
  → `sendFullOrDiffUpdate` `:633-659`). A member who reconnects sees their own count, plus one per open document,
  before the server answers.
- **What it should be:** the count is the number of the writer's changes the server has not acknowledged. A re-send of
  a change already counted must not count it twice.
- **Also:** fix `transport.ts:13-14`'s comment, which says the count is "persisted alongside the book"; it lives in
  `localStorage`. Then either make it true or make it say what is true.

**4. The studio reaches the book by hand: 6 reds in `studio/test/model-door.test.ts`** (pre-existing since round 1).
- **The rule:** the studio reads and watches a book only through the model door, and the guards enforce it.
  - G3: no studio source watches a book's Y.Doc by hand. Use `onBookUpdate` / `watchBook`.
  - G4: no studio source observes or walks the META map by hand. Use `observeMetaKeys`.
  - G6: no studio source touches the META map directly, outside the exact allowlist.
- **What breaks it:** `transport.ts` watches a Y.Doc and the META map itself.
- **The fix:** move it onto the door's functions.
- **Leave the guards alone.** Don't add `transport.ts` to an allowlist to make them pass: the allowlists are exact on
  purpose. If the door lacks something transport genuinely needs, say exactly what, and add it to the door
  (`studio/src/book/` model code) with its own test.

**5. Error messages still typed in English in the code** (item S4).
- **Where:** `routes.ts` ("Circle not found.", "Agora is not enabled for this account.", "Only the book owner can
  change member roles." / "remove members." / "restore a snapshot."), and `invites.ts:120, 408`.
- **Also:** the fallbacks "Untitled Book" and "The owner", and the socket close reasons.
- **The fix:** put them in `agora.json` and use them through `agoraT`. English goes in `en`. The 14 other languages get
  the English text as a placeholder, as round 2 did; we draft translations ourselves.
- **The drawer's close button** reuses `history.close`. Give it its own key.

**6. The server never enforces its unauthenticated-message limit** (a lead from the review, read from the code).
- **What happens now:** `wsServer.ts` never calls `hub.recordUnauthMessage`, so `unauthQueueLimit` (2) isn't enforced.
  Every message for a document that isn't authenticated yet triggers a database auth check.
- **The fix:** enforce it, then test that the third such message is refused without a database call.

**7. The end-to-end test can't run** (item 8).
- **The server:** `studio/e2e/agora-two-writers.mjs` boots `e2e/serve.mjs`, which has no `/agora` upgrade handler and no
  `/agora` pages (`serve.mjs:85-130`), so no live socket can open. Its header says it "attaches
  `attachAgoraWebSocket`"; that isn't true.
- **The main guard:** it compares against `` `file://${process.argv[1]}` `` (`:276`), which never matches on Windows. Use
  `pathToFileURL(process.argv[1]).href`.
- **The fix:** make it boot something that really has the socket. If that means the real server on a test database,
  say how it starts. Then report whether you could run it, and the result.

## Tests that must come with this build

Each one has to fail on today's branch, for the reason named, before your fix makes it pass. Say which ones you watched
fail.

- **T3, finished:** B is removed while offline with 3 unsynced edits.
  - B's controller is started again after the reload.
  - B reconnects, and B's studio shows the notice with the **3**, not 3 plus one per document.
  - The local copy is closed by the app's own path after acknowledging the notice, not by the test calling
    `clearPersistedAgoraBookState` itself (today `:1792`).
- **T6, finished:** closing a circle with C offline holding 2 edits. C reconnects and C's studio shows the notice with
  **2**, read from what C is shown, not from the test's storage (today `:2170`).
- **T7:** an update whose frame would exceed the server's limit is refused by the client with the message, stays
  counted, and is never sent. No socket is closed with 1009.
- **T8:** a document state over the storage limit gets an `error` frame to the writer, the writer is told, and the count
  stays.
- **T9:** `model-door.test.ts` is 0 red with the allowlists unchanged.
- **T10:** the third unauthenticated message on a socket is refused, with no database auth for it.

## Hand-off rules (these override anything else in this prompt)

**1. Start from `feat/agora-part-1` at `57a535c0`, as above, and say so** on the first line of your report.

**2. Never edit these paths, even to make the preview run:**
- `src/app.ts`, `src/auth.ts`, `src/config.ts`, `src/db.ts`, `src/index.ts`, `src/routes/`, `migrations/`, `deploy/`;
- any `Dockerfile`, `docker-compose.yml`, `Caddyfile`;
- `package.json`, `package-lock.json`, `studio/package.json`, `studio/package-lock.json`, `.github/`;
- `tools/sim/`.

Your round-2 drop deleted three Dockerfiles and `tools/sim/sim.env`, and changed the `dev` script. None of that was
taken. Keep everything AI Studio needs to run the preview in `aistudio-preview.ts`, as you did in round 2: that part was
right. Changes Agora needs in the paths above go in `src/agora/WIRING.md` as exact diffs against the branch, never as
descriptions.

**3. A new rule in `client/index.html` that the book's sections pass through must be named in the server's lists**
(`EPUB_CLOSURE` in `src/book/epub/closure.ts`, `WRAP_CLOSURE` in `src/book/wrap/closure.ts`).

**4. No empty test files.** Every test file has real tests that assert specific values.

**5. Never change an existing translation, and never reword approved English.**
- **Translations:** add new keys only.
- **Approved English:** the invite email (item 9 above) is approved English; leave it.

**6. New syntax in the writer's chapter text must be named in your report**, with what each export does with it.

**7. Report honestly.**
- **Counts:** list the tests you ran with their real pass and fail counts.
- **Not run:** anything you could not run is "not run".
- **The server suite:** AI Studio cannot run the server's test suite; say so rather than implying it passed.
- **Comments:** a comment or header that says what the code does must be true. Round 2 had five that weren't.

**8. Deliver only what changed:** a patch against `57a535c0`, or only the changed files, each whole, at its real path.
- Not a whole copy of the repository. Round 2's drop was one, with `.aistudio/`, `bun.lock`, `metadata.json`,
  `public/assets/aistudio/` and `start-local.ps1`.
- None of AI Studio's own files: `.aistudio/`, `metadata.json`, `bun.lock`, `public/assets/aistudio`, `data/`,
  `start-local.ps1`.
- No zip archives inside the delivery.
