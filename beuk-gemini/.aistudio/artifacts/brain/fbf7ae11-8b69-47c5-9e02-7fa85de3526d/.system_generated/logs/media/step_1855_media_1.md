# Beuk: build Agora Part 1a, the server (landing step 4), as a plug-in drop

You are building one piece of one feature for Beuk (github.com/viklahan/beuk), a book-writing studio:
**the server half of Agora Part 1**, where two or more writers write one book together, live. This drop is
landing step 4 in `2026-11-26-agora-landing.md`: the server can hold an Agora book, behind a flag that is off.
**No studio UI is in this drop.** The studio is a separate, later drop (Part 1b).

Attached and approved:
- `2026-11-25-agora-design.md`: read the whole of "Goals", "Anti-goals", "Constraints", "Part 1 — live Agora"
  (Server, Data, Roles, Testing), "Part 1 risks", "V's answers" and "Calls I made".
- `2026-11-26-agora-keystroke-rescue-design.md`: the server half of the rescue.
- `2026-11-26-agora-landing.md`: step 4.

**The design is the authority.** Where this prompt and the design disagree, the design wins, except for the
hand-off rules at the end, which win over everything.

Out of scope: every studio screen (Part 1b), and Parts 2–5 (suggestions, conversations, who-wrote-what, stages).

## Stop conditions (check before writing code)

1. Note the commit you start from (hand-off rule 1).
2. **`vendor/yjs/` must exist at that commit.** Beuk uses a vendored, patched Yjs (yjs 13.6.33 plus the five
   commits of yjs/yjs#810). If `vendor/yjs/` is not there, stop and say so on the first line of your report.
   Do not build on stock yjs, and do not add the vendored copy yourself.

## What already exists (build on it, do not rebuild it)

- **Part 0 shipped:** a book is a spine Yjs document plus one document per chapter body
  (`src/book/editor/model.ts`); settings, History and pictures merge field by field; `exportBook` output is
  unchanged.
- **Yjs is the vendored copy** (`vendor/yjs/`). Every package resolves to that one copy. Never replace it,
  never add a second yjs, never change its version. `@tiptap/y-tiptap` stays **3.0.10** exactly.
- **Sessions:** `sessionUser` in `src/auth.ts`.
- **Who is paid:** the access states in `src/access.ts`; the rule that an owner never loses their own work is
  P4 in `src/entitlements.ts`.
- **The mailer:** `src/mailer.ts`; the existing invite email is `src/email/invite.ts`.
- **Guards:** backup classification in `src/housekeeping/backup.ts` (`BACKUP_TABLES` / `EXCLUDED_TABLES`);
  account deletion in `src/account/data.ts` (`ACCOUNT_DELETED_TABLES` / `ACCOUNT_DETACHED_TABLES`).
- **Pictures:** per account today, in `src/pictures.ts`.
- **Interface strings:** sources in `src/i18n/strings/<feature>.json`; `npm run strings` generates the blocks
  in `client/index.html`. Never hand-edit a generated block.

## The plug-in boundary (how we take your work in)

The server needs edits you may not make directly (hand-off rule 2). So:

1. **Everything new lives in new files:** `src/agora/` for code, `tests/agora/` for tests. Each module exports
   plain functions that take their dependencies as arguments (db, mailer, config, the session lookup, the
   clock), so each can be tested alone and wired in one place.
2. **One wiring file, `src/agora/WIRING.md`.** For every change outside your new files, give the exact edit as
   a unified diff against your start commit, with one line on why. It covers:
   - `src/app.ts` and `src/index.ts`: the `/agora` upgrade (`ws`, `noServer`), the Origin check, the rate
     limiter;
   - `src/config.ts`: the flag, the allowlist, the member cap, the invite expiry, the picture sweep window;
   - `src/routes/`: the "owner or member with this right" helper replacing the owner-scoped reads at the lines
     the design names; the whole-book `PUT /api/manuscripts/:id` turning into per-section changes for an Agora
     book; the new Agora routes mounted;
   - the migration SQL for the four tables;
   - package additions at exact pins: `@hocuspocus/server` **4.8.0**, `ws` with its exact version stated;
   - `engines` to Node `>=22`;
   - the Caddyfile `handle /agora*`;
   - any Dockerfile or compose change.

   We apply WIRING.md by hand. None of those files may appear in your delivery.
3. **One switch and one allowlist.** Server config `AGORA_ENABLED` (default off) and `AGORA_ALLOWLIST` (a list
   of account ids; empty means every paid member once the flag is on). With the flag off there is no socket
   route, no Agora route answers, and every existing test passes unchanged. With the flag on and an allowlist
   set, only listed accounts can start a circle or accept an invite. Say in WIRING.md where each is read.
4. **Edits you may make in place:** the classification lists in `src/housekeeping/backup.ts` and
   `src/account/data.ts`; new keys in `src/i18n/strings/*.json`; the privacy inventory
   (`docs/privacy-inventory.md`) gaining the new rows. Keep each small and list every one in your report.

## What to build, in this order

### 1. Data
The four tables exactly as the design's Data table gives them: `agora_books`, `agora_docs`, `agora_members`,
`agora_invites`. **Classify all four before writing any test** (`BACKUP_TABLES`; the account-deletion column of
the design's table: the owner's `agora_books` DELETED with its documents, members and invites; a member's
`agora_members` rows DELETED; an inviter's `agora_invites` DETACHED).

### 2. The socket
- Hocuspocus 4.8.0 in the app process, sharing Express's port, upgrade path `/agora`.
- **The upgrade is checked twice:** the `Origin` header must be Beuk's own origin; then `onAuthenticate`
  resolves the `beuk_session` cookie through `sessionUser`, finds the membership, and sets `readOnly` by role.
  The provider's token is a non-secret placeholder. The cookie is the only credential.
- Limits on: `maxPayload`, the unauthenticated queue limits, a per-user connection cap, the existing rate
  limiter on the upgrade.
- Document names: `book/<bookId>/spine` and `book/<bookId>/sec/<sectionId>`, using the section's internal key,
  never the 1.0 `id`.

### 3. Who may connect: membership, roles, and the paid check
- Roles exactly as the design's table: Owner, Co-author, Viewer. The role column must accept Editor and
  Reviewer later; do not build them.
- Members per book: 25, one config number.
- **Paid members only (V's answer 1).** "Paid" is the access state `subscribed` or `grace`. Beuk's own free
  trial (`trial`) is not paid. Someone who subscribed during their trial shows as `subscribed` and counts.
  Every role pays, the viewer included. The server checks it in three places: **starting** a circle,
  **accepting** an invite, and **every connection**.
- **A lapsed member** (`paused`), the owner included, goes read-only at once on their open connections, with a
  reason the studio can show. Reading and exporting stay open (P4). They keep their seat. A lapsed owner cannot
  invite. Writing returns when the state is paid again.
- **Removal:** deleting a membership closes that user's connections at once (`closeConnections` filtered by
  user) and refuses the next upgrade.

### 4. Storage and the JSON mirror
- `onLoadDocument` / `onStoreDocument` (debounced) read and write `agora_docs.state`.
- After each store of a book's documents, write the book's v1 JSON into the owner's `manuscripts.doc`.
  **Byte-identical to what `exportBook` gives for that book** is the acceptance test.
- Nothing writes `manuscripts.doc` directly for an Agora book except the mirror.

### 5. Access for members over HTTP
One helper, "owner or member with this right", in one place, replacing the owner-scoped manuscript reads the
design lists (read, export, beta-reader shares). Account-data export keeps the owner scope plus the member's
own membership rows. A beta-reader share a co-author creates is theirs; removing them revokes their shares of
that book.

### 6. Starting a circle (the conversion, server side)
An endpoint that converts a shelf manuscript into spine plus chapter documents using the server's own
`importBook`, creates the `agora_books` row and the owner's membership, and returns the Agora id. It takes the
manuscript's ETag and refuses, with the reason, if the shelf copy is not the one the caller names (the studio
forces a save first; that is Part 1b). The spine is created here, once, never raced. The shelf list must say
which books are Agora books, so other devices can learn it.

### 7. Invites
- Owner sends email and role. The mail goes through the existing mailer, with a new template beside
  `src/email/invite.ts`, using the design's wording as written.
- Tokens: 32 url-safe characters, returned once, only the SHA-256 stored. Expiry 14 days (config). Revocable.
- The invite landing page (a server page): signs in or signs up, then puts the book on the invitee's shelf.
  Without a paid plan it shows "Agora is part of the paid plan" with the way to subscribe, and the invite keeps
  until it expires. Add the page to the l10n ledger with a reason.
- Olive and cream (#45450C, #F9F1DD, ink #2B2B1E) on the email and the landing page only. The wordmark is an
  image we supply: leave a named slot with the alt text "Agora". Do not draw a logo.

### 8. History snapshots on the server
In an Agora book, snapshots are whole-book copies held on the server, not in the spine. The server takes the
automatic ones. Any writer can take a manual one. Restoring is **in place and owner-only**: the snapshot's
content is written into the existing documents as one ordinary, attributed edit, after a new snapshot.
Also expose "take a snapshot now and tell me when it is stored", which the studio's "Use on every chapter"
will call before it writes.

### 9. Pictures
Bytes do not travel in the Yjs state. The spine holds the hash and the picture's facts; a route serves bytes by
hash to members. An Agora book's pictures sit in the **owner's** picture store and count against the owner's
quota. The server sweeps a picture only when no document of the book has named it for 30 days (config).
Clients never delete pictures in an Agora book.

### 10. Writes from outside the editor
Through `openDirectConnection`, so live editors merge them:
- the whole-book `PUT /api/manuscripts/:id` (the MCP's route) becomes per-section changes for an Agora book,
  only the sections that differ;
- **"differ" is measured against the copy the caller read** (the JSON mirror at its ETag), and the difference
  is applied three-way. A whole-section write from an older copy must not delete what writers typed since;
- the same for Aris-approved text.
The MCP repository itself is out of scope.

### 11. The server half of the keystroke rescue
As the rescue design describes: the server reads each sender's own delete set from the raw message
(`beforeHandleMessage`) and puts back, as the server writer, the letters its own document deleted by cascade
that the sender's delete set did not name. The design marks this "not spiked". Build it with its tests, in both
orders of arrival (the deleting change first, the letter first), and report exactly what they show.

### 12. Deletion and its warnings (V's answers 2 and 3)
- Owner deletes their account: the Agora book goes for every member. The existing two-step account-deletion
  confirmation lists each Agora book the owner holds, with member names, and the line "These books are deleted
  for everyone in their circle." Members get an email when it happens.
- A member is removed: an email at once ("<owner> removed you from <book>").
- The server must be able to tell a device "you are no longer a member of this book, since <date>, removed by
  <owner>", so the studio (Part 1b) can show its blocking notice.
- The same signals cover a member who leaves and an Agora book the owner deletes.

## Do not invent designs for these (the design names them as open)

- The undoer-side rule for "an undo of a rebuild deletes what others typed into the rebuilt block".
- The "twin" rule for two writers rebuilding one paragraph at once.
- Refusing studios on older builds ("Update Beuk to write in this circle").

For each, where it can be shown on the server, write a test that shows today's behaviour, mark it a known open
case with the design's reason, and list it in your report. Do not make it pass by weakening it.

## Tests

Your tests must fail without your code and pass with it, and assert real values. In-process, against the test
database helper the repo already uses:
- the Origin check; no cookie; a wrong cookie; a non-member; each role's `readOnly`;
- the paid check at start, at accept and at connect; a member who lapses mid-session turns read-only and keeps
  the seat; a lapsed owner cannot invite; reading and exporting stay open;
- the allowlist; the flag off (no route answers, existing suites unchanged);
- the member cap;
- removal disconnects at once and the next upgrade is refused;
- store, then the JSON mirror byte-identical to `exportBook`, on the repo's real-book fixtures;
- per-document rights on one socket;
- invite token hashing, single use, expiry, revoke, accept without a paid plan;
- the three-way outside write: a whole-section write from an older copy keeps what was typed since;
- the rescue's server cases, both arrival orders;
- snapshots: automatic, manual, restore in place owner-only;
- the picture sweep: a picture named by any document inside the window is kept;
- a backup, restore and off-site drill with an Agora book (two members, an invite, chapter documents)
  surviving; account deletion for an owner and for a member.

AI Studio cannot run the server suite (it embeds a database). Write the tests anyway and mark each one
**not run** in your report. Never claim a run you did not do.

## Your report (first line: the main commit you started from)

1. Every file added, every in-place edit (path and why), and WIRING.md's list of edits.
2. Tests: written, run, passed, failed, and not run, with real counts.
3. The open cases above and what their tests show today.
4. The exact HTTP routes and socket messages the studio (Part 1b) will call, with request and response shapes.
   Part 1b is built from this list.
5. Any place you departed from the design, and why.
6. Any new syntax stored in chapter text (there should be none).

---

## Hand-off rules (these override anything else in this prompt)

**1. Start from today's main, and say which commit.** Before writing code, note the
commit you started from (`git log -1 --format=%H` on `main` of
github.com/viklahan/beuk) and put it on the first line of your report. Both earlier
drops started from a main two days old and carried older copies of files main had
since improved. If a file you need already exists on main, change main's version.
Never send your own copy.

**2. Never edit these paths, even to make the preview run:** `src/app.ts`,
`src/auth.ts`, `src/config.ts`, `src/db.ts`, `src/index.ts`, `src/routes/`,
`migrations/`, `deploy/`, any `Dockerfile`, `docker-compose.yml`, `Caddyfile`,
`package.json`, `package-lock.json`, `studio/package.json`, `.github/`. If AI Studio
needs something to run the preview (a database fallback, static serving, a
different cookie), put all of it in **one new file**, `aistudio-preview.ts` at
the repository root, and import it from nowhere else. We delete that one file. An
earlier drop changed the login cookie to `SameSite=None`, chosen from headers the
browser controls; that cannot reach Beuk's server.

**3. A new rule in `client/index.html` that the book's sections pass through must
be named in the server's lists.** The server builds EPUBs and cover wraps by
lifting the studio's own functions out of `client/index.html`, by the names in
`EPUB_CLOSURE` (`src/book/epub/closure.ts`) and `WRAP_CLOSURE`
(`src/book/wrap/closure.ts`). If `normalizeSection` (or anything else those builds
call) calls your new function or reads your new constant, add the name to both
lists. Adding it to `studio/scripts/extract-closure.mjs` alone is not enough. An
earlier drop missed `normalizeSceneCards`, `normalizeSceneCard` and
`SC_TITLE_MAX`, and every server EPUB of a book with scene cards failed.
`tests/book-epub-closure.test.ts` and `tests/book-wrap-closure.test.ts` fail when a
name is missing.

**4. No empty test files.** Every test file you add has real tests that assert
specific values. An earlier drop shipped four test files with nothing in them. If
you could not write a test, leave the file out and say so in your report.

**5. Never change an existing translation.** Add new keys only. Do not reword or
"fix" an existing string in any language. If you think one is wrong, list it in
your report.

**6. New syntax in the writer's chapter text must be named in your report.** If
your feature stores anything new inside chapter text (like `{trk:open|word}`),
list it in your report, together with:
- what a writer who types those same characters as ordinary words gets;
- what every export (EPUB, print, Word, plain text) does with it.

**7. Report honestly.** Your report says which tests you ran and their real pass
and fail counts, and anything you could not run as "not run". AI Studio cannot run
the server's test suite (it embeds a database); say so rather than implying it
passed.

**8. Deliver only what changed.** Deliver a patch or branch against the commit in
rule 1. If that is impossible, send only the files you changed or added, each
whole, at its real path. Not a whole copy of the repository, and none of AI
Studio's own files (`.aistudio/`, `metadata.json`, `bun.lock`, `public/`,
`data/`).
