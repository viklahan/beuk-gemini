# Beuk: build Agora Part 1b, the studio (landing step 5), as a plug-in drop

You are building one piece of one feature for Beuk (github.com/viklahan/beuk), a book-writing studio:
**the studio half of Agora Part 1**, where two or more writers write one book together, live. This drop is
landing step 5 in `2026-11-26-agora-landing.md`: the circle, invites, presence and the sync line, in the 2.0
React studio (`studio/`), behind a flag.

**The server half (Part 1a) is already on main** under `src/agora/`. You call it. You do not change it.

Attached and approved:
- `2026-11-25-agora-design.md`: read the whole of "Goals", "Anti-goals", "Constraints", "Part 1 — live Agora"
  (Studio, Roles, Testing), "Part 1 risks", "V's answers" and "Calls I made".
- `2026-11-26-agora-keystroke-rescue-design.md` and `2026-11-26-agora-landing.md` (step 5).
- **The Part 1a report, section 4:** the exact routes and socket messages the server offers. Build against
  that list and nothing else.

**The design is the authority.** Where this prompt and the design disagree, the design wins, except for the
hand-off rules at the end, which win over everything.

Out of scope: any server change, the 1.0 studio (`client/index.html` is dead for new features), and Parts 2–5.

## Stop conditions (check before writing code)

1. Note the commit you start from (hand-off rule 1).
2. `vendor/yjs/` must exist at that commit. If not, stop and say so on the first line of your report.
3. `src/agora/` must exist at that commit. If not, stop and say so. Do not write a stand-in server.
4. If a route or message you need is not in the Part 1a report, **do not invent it and do not add it to the
   server.** List it in your report under "missing from the server" and build the rest.

## What already exists (build on it, do not rebuild it)

- **The book on the device:** a spine plus one document per chapter, in `studio/src/book/store.ts`, with tabs
  relayed per document; the one-writer-per-device Web Lock; generations.
- **The editor:** `studio/src/editor/createEditor.ts`, with the caret keeper (`caretKeeper.ts`), the keystroke
  rescue (`rescueCore.ts`, `rescueEditor.ts`, `rescueNotice.ts`) and the position-migration hold
  (`positionMigrations.ts`). Do not change how any of the three decide.
- **Solo cloud save:** `studio/src/cloud/cloud.ts` (whole-book PUT with If-Match and the three-way conflict).
- **History:** `studio/src/history/history.ts`. **"Use on every chapter":** `studio/src/chapters/everych.ts`.
- **Yjs is the vendored copy** (`vendor/yjs/`). Never replace it, never add a second yjs. `@tiptap/y-tiptap`
  stays **3.0.10** exactly.
- **Interface strings:** sources in `src/i18n/strings/<feature>.json`; `npm run strings` generates the blocks.
  Never hand-edit a generated block.

## The plug-in boundary (how we take your work in)

1. **Everything new lives in new files:** `studio/src/agora/` for code, `studio/test/agora/` for unit tests,
   and a new e2e file beside `studio/e2e/book.mjs` for the two-writer suite.
2. **One wiring file, `studio/src/agora/WIRING.md`.** For every change you may not make directly, give the
   exact edit as a unified diff against your start commit, with one line on why. It covers the package
   additions to `studio/package.json` at exact pins: `@hocuspocus/provider` **4.8.0** and
   `@tiptap/extension-collaboration-caret` **3.32.0**. That pair has not been run with y-tiptap 3.0.10; say in
   your report what you saw.
3. **One switch.** The studio shows nothing of Agora unless the server says Agora is on for this account (the
   flag and the allowlist are the server's; read them, never duplicate the rule). With it off, the studio
   behaves exactly as today and every existing test passes unchanged.
4. **Edits you may make in place:** the studio files where the feature must hook in (the shelf, the editor
   setup, `store.ts`, `cloud.ts`, `history.ts`, `everych.ts`), and new keys in `src/i18n/strings/*.json`.
   Keep each in-place edit small, guard it on "this is an Agora book", and list every one in your report.

## What to build, in this order

### 1. Starting a circle
- "Start a circle…" on a shelf book, owner only, shown only to a paid account. A trial or lapsed account sees
  "Agora is part of the paid plan" with the way to subscribe.
- **A forced save first.** The conversion waits for the shelf to hold this device's latest. If it cannot save,
  refuse and say why.
- After the server converts, this device switches that book to the Agora generation.
- **Device identity:** the book keeps its `meta.bookId` (so `exportBook` stays byte-identical); device storage
  and the registry address an Agora book by its Agora id, so a solo copy of the same book on the same device
  never collides with it.
- The owner's other devices learn from the shelf list that the book is now an Agora book and switch on next
  open. **A device holding solo edits the shelf never got keeps them as a separate solo book and says so.**
  Never merged blindly, never dropped.

### 2. Providers
- Each open document has y-indexeddb (offline cache, instant open) and a `HocuspocusProvider`, all on one
  shared socket to `/agora`. The token is a non-secret placeholder; the cookie is the credential.
- The one-writer-per-device Web Lock does not apply to Agora books: every tab connects.
- Solo cloud save is **off** for Agora books. The circle is the save.

### 3. The sync line (honest words, as the design gives them)
*In the circle* · *Connecting…* · *Offline — N changes waiting* (from `unsyncedChanges`) · *Not in this circle*
(refused, with the server's reason) · *Saved to the circle* **only when the server acknowledged**. Screen-reader
label: "Agora: saved to the circle". It must never say saved when the server does not have it.

### 4. Roles in the studio
- **A viewer's editor is non-editable.** The spike found that a viewer who types sees their own letters on
  their own screen even though the server drops them. Make the editor read-only for a viewer, and for anyone
  the server has turned read-only.
- **A lapsed member** (the owner included) is told why writing is off, keeps reading and exporting, and gets
  writing back when the server says so, without reopening the book.
- Controls a role may not use are not shown as working: only the owner invites, changes roles, removes, ends
  the circle or restores.

### 5. Presence
Avatars of who is in the book (names, colours); who is in which chapter (spine awareness); carets with names
(CollaborationCaret); a faint tint on a paragraph another writer's caret is in, from the existing theme tokens.
No locks of any kind.

### 6. Invites and members
- Owner enters email and role; a list of members and pending invites; revoke an invite; change a role.
- The invite link is shown once (the server returns the token once).
- **Removing someone** asks first, with V's exact words: "<Name> loses access now. Beuk removes the book from
  their devices the next time they open it. What they wrote stays in the book."
- A member can leave. Notices: "<Name> joined the circle", "<Name> left the circle".
- The 25-member limit comes from the server; show its refusal as it is given.

### 7. The removed writer's device (V's answer 3)
When the server says this account is no longer a member (removed, left, the book deleted, or the owner's
account deleted), then before the book opens, show a notice: "<owner> removed you from <book> on <date>. It
will be removed from this device." If the device holds changes that never reached the circle, say so with the
**exact count**: "14 changes made on this device never reached the circle and will be lost." The book cannot
be opened past that notice. It is removed when they acknowledge it; closing the tab only postpones the notice.
One button. No "keep a copy" route.

### 8. The badge
On the shelf and in the editor: the olive wreath slot with the text "Agora · 3 in the circle" (the live
count). Olive and cream (#45450C, #F9F1DD, ink #2B2B1E) on the badge only; everything else keeps Beuk's look
and tokens. The wordmark is an image we supply: leave a named slot (`studio/src/agora/wordmark`, alt text
"Agora"). Do not draw a logo.

### 9. History, pictures, and "Use on every chapter" in an Agora book
- **History:** snapshots live on the server. Fetch the list when History is opened. Any writer can take a
  manual one. Co-authors can open any snapshot and copy from it. **Restore is owner-only, confirmed, in
  place.** Opening a backup file into an Agora book goes the same way, never a new generation.
- **Pictures:** bytes are fetched by hash from the server, not carried in the Yjs state. The studio never
  deletes a picture in an Agora book; solo books keep today's collection.
- **"Use on every chapter":** in an Agora book, ask the server for its snapshot first and write only after the
  server says it is stored.

### 10. Running text and strings
"Agora" for the feature, "circle" for the gathering, using the design's example strings as written. Every new
string goes through `src/i18n/strings/`. English only; do not write translations.

## Do not invent designs for these (the design names them as open)

- The undoer-side rule for "an undo of a rebuild deletes what others typed into the rebuilt block".
- The "twin" rule for two writers rebuilding one paragraph at once.
- Refusing studios on older builds ("Update Beuk to write in this circle").
- How another writer's caret is drawn in the moment between a rebuild and that writer's next awareness update.

For each, write a test that shows today's behaviour, mark it a known open case with the design's reason, and
list it in your report. Do not make it pass by weakening it.

## Tests

Your tests must fail without your code and pass with it, and assert real values.

**Unit (vitest, `studio/test/agora/`):** each sync-line state and the rule that "Saved to the circle" needs the
server's acknowledgement; the viewer and lapsed-member editors are read-only; the removal notice and its exact
count; the forced save before conversion and its refusal; the separate solo book for unsynced solo edits; the
device addressing by Agora id; solo cloud save off for an Agora book; Agora off = unchanged.

**The two-writer real-browser suite** (two browser contexts, the real server), which **must wait for real
focus before typing** (the spike lost keystrokes to `<body>` until it did):
- two writers typing at the same spot: every character kept, screens identical;
- the caret cases from the design's spike table, and what writer A sees of writer B's caret after each;
- the keystroke-rescue cases through the real server, in both arrival orders;
- undo after the other writer typed in the same paragraph; undo after a toolbar edit;
- offline for a stretch, then reconnect; the reconnect order;
- a server restart;
- concurrent edits to two settings;
- a picture added while a sweep runs;
- a viewer types: nothing shows, nothing is sent;
- removal while connected, and the notice on next open.

AI Studio cannot run a real browser or the server. Write the suite anyway and mark each test **not run** in
your report. Never claim a run you did not do.

## Your report (first line: the main commit you started from)

1. Every file added, every in-place edit (path and why), and WIRING.md's list of edits.
2. Tests: written, run, passed, failed, and not run, with real counts.
3. The open cases above and what their tests show today.
4. Missing from the server: anything you needed that the Part 1a report does not offer.
5. Any place you departed from the design, and why.
6. Any new syntax stored in chapter text (there should be none: Agora changes who writes, never what is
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
`src/agora/`, `migrations/`, `deploy/`, any `Dockerfile`, `docker-compose.yml`,
`Caddyfile`, `package.json`, `package-lock.json`, `studio/package.json`, `.github/`.
If AI Studio needs something to run the preview (a database fallback, static
serving, a different cookie), put all of it in **one new file**,
`aistudio-preview.ts` at the repository root, and import it from nowhere else. We
delete that one file. An earlier drop changed the login cookie to `SameSite=None`,
chosen from headers the browser controls; that cannot reach Beuk's server.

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
the server's test suite (it embeds a database) or a real browser; say so rather
than implying it passed.

**8. Deliver only what changed.** Deliver a patch or branch against the commit in
rule 1. If that is impossible, send only the files you changed or added, each
whole, at its real path. Not a whole copy of the repository, and none of AI
Studio's own files (`.aistudio/`, `metadata.json`, `bun.lock`, `public/`,
`data/`).
