# Beuk — build Agora Part 1 (live co-writing) as a plug-in drop

You are building one feature for Beuk (github.com/viklahan/beuk), a book-writing studio: **Agora Part 1 — live
Agora**, where two or more writers write one book together, live. The approved design is attached:
`2026-11-25-agora-design.md` (read the whole of "Part 1 — live Agora", "Goals", "Anti-goals", "Constraints"
and "Part 1 risks"), with `2026-11-26-agora-keystroke-rescue-design.md` and `2026-11-26-agora-landing.md`.
**The design is the authority.** Where this prompt and the design disagree, the design wins, except for the
hand-off boundary below, which wins over everything.

Build Part 1 only. Parts 2–5 (suggestions, conversations, who-wrote-what, stages) are out of scope. Each of them
gets its own design first.

## What already exists on main (build on it, do not rebuild it)

- **Part 0 shipped:**
  - settings, History and pictures merge field by field;
  - one Yjs document per chapter body plus a spine document;
  - the caret keeper (`studio/src/editor/caretKeeper.ts`);
  - the keystroke rescue (`studio/src/editor/rescueCore.ts`, `rescueEditor.ts`, `rescueNotice.ts`);
  - the position-migration hold (`studio/src/editor/positionMigrations.ts`).
- **Pinned:** `@tiptap/y-tiptap` stays **3.0.10** exactly.
- **Yjs is a vendored, patched copy** (`vendor/yjs/`, yjs 13.6.33 + the five commits of yjs/yjs#810, which fixes
  the UndoManager bug the design's risks section names). Every package resolves to that one copy. Never
  replace it, never add a second yjs, never change its version.
- **The mailer:** `src/mailer.ts`, with the invite email beside `src/email/invite.ts`.
- **Sessions:** the session lookup is `sessionUser` in `src/auth.ts`.
- **Guards:** backup classification is `src/housekeeping/backup.ts` (`BACKUP_TABLES` / `EXCLUDED_TABLES`);
  account deletion is `src/account/data.ts` (`ACCOUNT_DELETED_TABLES` / `ACCOUNT_DETACHED_TABLES`).
- **Interface strings:** sources in `src/i18n/strings/<feature>.json`; `npm run strings` generates the blocks in
  `client/index.html`. Never hand-edit a generated block.

## The plug-in boundary (how we take your work in)

Part 1 needs things you may not touch directly (see the hand-off rules at the end): server wiring, routes,
migrations, packages, Docker, Caddy. So build it as a **plug-in**:

1. **Everything new lives in new files.** Use new folders:
   - `src/agora/` for the server: Hocuspocus setup, auth on upgrade, storage, JSON mirror, membership/access
     helper, invites, removal, the server half of the rescue;
   - `studio/src/agora/` for the studio: providers, sync line, presence, carets, tint, badge, invite and
     member UI;
   - `tests/agora/` and `studio/test/agora/` for tests.

   Each server module exports plain functions that take their dependencies as arguments (db, mailer, config,
   the session lookup), so they can be tested alone and wired in one place.
2. **One wiring file: `src/agora/WIRING.md`.** For every change outside your new files that the feature needs,
   give the exact edit as a unified diff against the main commit you started from, with one line on why. This
   covers:
   - `src/app.ts` and `src/index.ts`: the `/agora` upgrade, `ws` with `noServer`, the Origin check, the rate
     limiter;
   - the `src/routes/` edits: the "owner or member with this right" helper replacing the owner-scoped reads at
     the lines the design names, and the MCP/Aris/restore writes going through `openDirectConnection`
     three-way;
   - the migration SQL for the four tables (`agora_books`, `agora_docs`, `agora_members`, `agora_invites`);
   - the package additions, at exact pins: `@hocuspocus/server` and `@hocuspocus/provider` **4.8.0**,
     `@tiptap/extension-collaboration-caret` **3.32.0**, `ws` with its exact version stated;
   - the `engines` change to Node ≥ 22;
   - the Caddyfile `handle /agora*`;
   - any Dockerfile or compose change.

   We apply WIRING.md by hand, and none of those files may appear in your delivery.
3. **One switch.** All of Agora sits behind a server config flag `AGORA_ENABLED` (default off) and the
   studio's matching flag. With it off, Beuk behaves exactly as today: no socket, no new UI, and every existing
   test unchanged. Say in WIRING.md where the flag is read.
4. **Edits you may make in place:**
   - the classification lists in `src/housekeeping/backup.ts` and `src/account/data.ts` (classify every new
     table, as the design's Data table says);
   - new keys in `src/i18n/strings/*.json`;
   - studio files where the feature must hook in (the shelf, the editor, `studio/src/cloud/cloud.ts`, since
     solo cloud save is off for Agora books).

   Keep each in-place edit small, and list every one in your report.

## What to build (the design's Part 1, in this order)

1. **Server core:**
   - Hocuspocus in-process, upgrade path `/agora`, the twice-checked upgrade (Origin, then the `beuk_session`
     cookie through `sessionUser`, then membership and `readOnly` by role);
   - Hocuspocus limits (`maxPayload`, the unauthenticated queue limits, a per-user connection cap);
   - storage in `agora_docs` (debounced store) and **the JSON mirror** into the owner's `manuscripts.doc` after
     each store, byte-identical to what `exportBook` gives for that book;
   - removal closes that user's connections at once and refuses the next upgrade.
2. **Access:** the "owner or member with this right" helper and its route diffs (WIRING.md); the roles table
   exactly as the design gives it (owner / co-author / viewer); 25 members per book, as one config number.
3. **Starting a circle:** "Start a circle…" on a shelf book.
   - The server converts the manuscript into spine plus chapter documents.
   - The conversion waits for this device's latest save, and is refused with the reason if it cannot save.
   - Device identity is the Agora id.
   - A device holding solo edits the shelf never got keeps them as a separate solo book and says so.
4. **Studio sync:**
   - y-indexeddb plus a `HocuspocusProvider` per open document on one shared socket; the one-writer-per-device
     Web Lock off for Agora books;
   - the sync line with the design's honest words. *Saved to the circle* appears only when the server
     acknowledged; *Offline — N changes waiting* comes from `unsyncedChanges`.
5. **Presence:** avatars, who is in which chapter, named carets (CollaborationCaret), and the faint tint on a
   paragraph another writer is in. No locks.
6. **Invites:**
   - owner enters email and role; the mail goes through the existing mailer;
   - tokens are 32 url-safe characters, shown once, only their SHA-256 stored;
   - invites expire after 14 days and can be revoked;
   - an invite landing page, added to the l10n ledger with a reason;
   - the design's example wording, used as written.
7. **The server half of the keystroke rescue,** as the rescue design describes. The design marks it "not
   spiked", so build it with its tests and report honestly what they show.
8. **Restore in place** for an Agora book: owner only, confirmed, one attributed edit after a History snapshot.

## Do not invent designs for these (the design names them as open)

- The undoer-side rule for "an undo of a rebuild deletes what others typed into the rebuilt block".
- The "twin" rule for two writers rebuilding one paragraph at once.
- Refusing studios on older builds ("Update Beuk to write in this circle").

For each one, write a test that shows today's behaviour, mark it as a known open case with the design's
reason, and list it in your report. Do not make it pass by weakening it.

## Brand

- Running text says "Agora" for the feature and "circle" for the gathering, as in the design's strings.
- Olive and cream (#45450C, #F9F1DD, ink #2B2B1E) appear **only on Agora's own surfaces**: the badge, the
  invite email, the landing page. Everything else keeps Beuk's existing look and tokens.
- The wordmark is an image we supply. Leave a named slot for it (`studio/src/agora/wordmark` with alt text
  "Agora") and do not draw a logo.

## Tests

Your tests must fail without your code and pass with it, and assert real values. Cover:
- **Server, in-process against the test database helper the repo already uses:** auth, roles, the Origin check,
  removal disconnects, store → JSON mirror byte-identical to `exportBook`, invite token hashing and expiry, and a
  backup/restore drill with an Agora book (two members, an invite, chapter documents) surviving.
- **Studio:** the sync line's states, presence, and Agora off = unchanged.
- **The two-writer real-browser suite** the design describes, including:
  - undo after the other writer typed in the same paragraph;
  - undo after a toolbar edit;
  - offline and reconnect;
  - a server restart;
  - concurrent edits to two settings;
  - a concurrent picture add + cleanup;
  - the rescue cases through the real server in both arrival orders.

AI Studio cannot run the server suite (it embeds a database) or a real browser. Write those tests anyway and
mark each one **not run** in your report. Never claim a run you did not do.

## Your report (first line: the main commit you started from)

1. Every file added, every in-place edit (path + why), and WIRING.md's list of edits.
2. Tests: written, run, passed, failed, and not run, with real counts.
3. The open cases above and what their tests show today.
4. Any place you departed from the design, and why.
5. Any new syntax stored in chapter text (there should be none: Agora changes who writes, never what is
   written).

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
