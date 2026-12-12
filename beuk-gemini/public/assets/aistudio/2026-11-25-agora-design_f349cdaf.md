# Agora — writers writing one book together, live

Status: approved by V, 2026-11-25 (V's three answers in; caret spike passed). From the brainstorm with V the same day.
Builder-checked before V's read (see the end). Part 0A (item 8) shipped 2026-11-26 (PR #62, origin/main b5c966d).
**Revised 2026-11-26** (below): revisions APPROVED by V 2026-11-27 ("Approved, get Agora going").

## Revisions (2026-11-26)

Each line is one change in this document. Facts cite the file and ref read; "not checked" where not checked.

1. Status: 0A shipped (PR #62, merge b5c966d on origin/main).
2. Parts table, Part 0 row: y-tiptap **stays 3.0.10 with the migration hold** (was "3.3.0, pinned exactly"); the
   caret keeper shipped; the keystroke rescue added.
3. "Part 1 is not released until Part 0's caret fix is in" now reads: until items 8 (shipped) **and 9, the
   keystroke rescue,** are in. Same change in "Calls I made".
4. Goal 3: notes that 0A shipped the keeper, and the one case it leaves (item 9).
5. Constraints: `@tiptap/extension-collaboration-caret` 3.32.0's peer is `@tiptap/y-tiptap ^3.0.7` (npm
   metadata, read 2026-11-26), so 3.0.10 satisfies it; that pair has not been run together.
6. Spike evidence: marked where it says 3.3.0 (the shipped keeper runs on 3.0.10; its matching rule was
   tightened); the "undo after both typed" row scoped to typing.
7. Part 0, item 8 rewritten as **shipped**: the version hold and its bisect (3.1.0–3.3.1 let an undo of a toolbar
   edit move a writer's character; Yjs 13.6.33 UndoManager, yjs/yjs#823; fix PR yjs/yjs#810 unmerged), the
   keeper as shipped (what it does, its final matching rule, cost), the upgrade gate, the accepted known red.
8. **New Part 0, item 9: the keystroke rescue**, which gates Part 1. Its design and spike are in
   `2026-11-26-agora-keystroke-rescue-design.md` (draft for V).
9. "What is unsafe today" gains three findings from the rescue spike (jsdom, OBSERVED): a split at the moment
   of typing strands the letter in the line before; two writers who rebuild one paragraph at once get it twice;
   an undo of a rebuild deletes what others typed into the rebuilt block since.
10. New section **"Changed on main since 2026-11-25"**: Poem Mode's section fields `mode` and `verseAlign`;
    "Use on every chapter" (one transaction across chapters, with a History snapshot); `plateFit: "across"` on
    the unmerged branch `feat/across-both-pages`; 0A itself.
11. Part 1, Server: Hocuspocus 4.8.0 broadcasts its own re-encoding of each update (read in its dist), which is
    what limits the rescue through the server; the server-side half of the rescue is added. The MCP write path
    gains "against the copy it was made from" (three-way), since a whole-section write from an older copy
    deletes what writers typed since.
12. Part 1, Studio: every example string rewritten per the Brand paragraph: "circle" for the gathering
    ("Start a circle…", "In the circle", "Not in this circle", "Saved to the circle", "never reached the
    circle"), plain "Agora" for the feature (emails, the paid-plan notice).
13. New section **"Part 1 risks (named)"**: the Yjs UndoManager bug with undo interleaved with others' edits;
    undo of a rebuild; two rebuilds of one paragraph; the rescue's limit through a relay; remote carets in
    rebuilt blocks; members on different builds; WebSockets through the tunnel (not verified); the USPTO check.
14. Part 1, Testing: the rescue's cases and its relay limit added.
15. V's answers and "Calls I made": the notice strings that said "the Agora" for the gathering
    ("never reached the Agora", "everyone in them") now say "the circle" ("everyone in their circle").
16. Brand paragraph: the bullet that said the strings would follow the brand later now says they do.
17. Part 0, item 7: notes 0B's stated departure (migration by a new generation, not one transaction), which
    asks V to confirm.
18. Part 1, Studio: example additions marked as my wording for V: the invite email and landing text, studio
    notices, and a book's Agora badge ("Agora · 3 in the circle").
19. Part 1, Server: "Calls I made" gains the rescue's own-letters rule and the three-way outside write.
20. "Changed on main" names a Part 1 question my call answers: in an Agora book, "Use on every chapter" asks
    the server for its History snapshot before writing.

This document covers the whole of Agora in outline (Parts 0–5) and Parts 0
and 1 in detail. Parts 2–5 each get their own design pass before their plan.

## Intent

V's words: a shared-Google-Doc feeling — writers write at the same time and
never overwrite each other — and **"a gold standard for 2 writers or a whole
team."** Time is not the constraint ("does not matter if we take more than 4
weeks, we have to get the best of this feature"). Not a bare-minimum share.

Who it serves: two co-authors writing one book; a writer with an editor; a
whole team (co-authors, editors, copyeditors, proofreaders) taking a book from
draft to the store.

Why now: the 2.0 editor already runs on Yjs (TipTap 3 + Yjs + y-indexeddb), so
the merging is built; only the transport, identity and rights are missing.
The market's best (Dabble) proves writers want it; Novelcrafter's own help page
says its collaboration is "not actual real-time cowriting".

**Name: Agora** (V, 2026-11-25; it replaces the working name Chorus). Used as
a feature name inside Beuk, not a separate brand; no trademark filing.
What a quick search found on 2026-11-25 is not a clearance. AGORA is a
crowded word mark with many unrelated filings. The nearest live software mark
seen is AGORA, reg. 7691679 (Agora Data, Inc., Class 42, registered
2025-02-18; its services were not read). Agora, Inc. (agora.io) sells
real-time voice, video and engagement SDKs, the field nearest to a live
co-writing feature, but its USPTO records did not come up and were not checked.
No writing tool named Agora was found. Before any public use (landing page,
Weekly, stores), one clearance check: a USPTO search on AGORA in Classes 9
and 42, reading the services of reg. 7691679 and any marks owned by
Agora, Inc. The people in an Agora are named in the UI as they are (names,
roles); no second coined word.

**Brand (V, 2026-11-26: "agora-brand-sheet-locked.html", locked).** The
wordmark is **ãgØra**: the stylised name in flowing cursive inside an olive
wreath (the "olive circle"). Tagline: "Let's collaborate and write together."
Palette: deep olive #45450C (mark and wordmark), warm cream #F9F1DD (ground),
ink #2B2B1E (text); terracotta #C06B4A suggested as an accent, not yet locked.
Type: cursive wordmark, classical serif headlines, clean sans interface;
exact faces still to pick. Voice: plain and welcoming; no jargon, no hustle.
"Circle" is the brand word for the gathering. Hero: watercolour of writers in
the ancient Greek agora. Assets (V's): agora-logo-agora.webp,
agora-hero-greek-writers.webp. My calls on how the brand meets the product,
for V to correct:
- **ãgØra in the logo, plain "Agora" in running text** (buttons, notices,
  emails, screen-reader labels): a screen reader spells "ã-g-Ø-r-a".
- **"Circle" in the interface wording**, e.g. "Start a circle…", "In the
  circle", "Not in this circle"; this document's example strings are written
  that way (revision 12).
- **Olive and cream on Agora's own surfaces** (the invite email, the invite
  landing page, a book's Agora badge); Beuk's studio look stays everywhere else.
- The trademark check above still stands: the stylised mark helps as a
  design mark, but the word is still AGORA.

**Scope (V, 2026-11-26: "c").** The brand sheet calls ãgØra "a circle for
indie writers: people bringing pages, reading each other's work, helping each
other finish books". V chose: first the circle around **one book**
(co-authors, editors, readers; this document's Parts 0–5); **later**, its own
design, the wider circle of writers who each bring their own books and read
each other's pages.

## Goals

1. Two or more writers type in the same book, the same chapter, even the same
   sentence, at the same time; every keystroke of every writer survives.
2. Each writer sees who is in the book, in which chapter, and their caret;
   a faint tint marks a paragraph someone else is in (no locks).
3. A writer's caret stays where they put it while others edit around it —
   including when a co-author presses Enter above it, turns its paragraph
   into a heading, or joins it with the paragraph above. (The library alone
   fails these three; see Spike evidence. 0A's caret keeper, shipped
   2026-11-26, keeps them; the letter typed at the very moment of such a
   change is item 9's.)
4. Writing offline works; on reconnect the book merges with nothing lost and
   the studio says honestly what is still waiting.
5. Invite by email; roles; removal takes effect at once; the words a removed
   writer wrote stay in the book.
6. Nothing in the book can be lost silently by two people editing at once —
   not the prose, not the settings, not History, not the pictures.
7. Every shared book is covered by backup, restore, off-site and account
   deletion like everything else on the server.
8. (Parts 2–5) suggestions with accept/reject; comments between
   collaborators; who-wrote-what; editorial stages with sign-off and
   per-chapter rights — the last two shipped by no tool we checked.

## Non-goals

- Paragraph or chapter locks (V chose "A": anyone types anywhere).
- A hosted sync service (Liveblocks, TipTap Cloud, Y-Sweet): manuscripts stay
  on V's box.
- Operational-transform sync (prosemirror-collab): it cannot merge offline
  edits.
- Chat between collaborators (comments are Part 3; chat is not planned).
- Real-time co-editing of the cover/wrap designer, print preview or EPUB
  checks — they read the merged book; their own settings merge like any
  other book setting (Part 0).

## Anti-goals (failure even if it "works")

- A writer's words disappear because someone else edited at the same moment.
- A book setting (title, style, cover) changes back with no one having asked.
- A picture vanishes from a book because a cleanup ran during someone
  else's edit.
- A removed collaborator can still read or write the live book.
- An owner who stops paying loses access to their own book (P4,
  `src/entitlements.ts:16-19`).
- The sync line says "saved" when the server does not have it.
- The shared document grows without bound (the 796 KB result below).

## Constraints

- **The one law**: validate and report; honest status words; no fake-green.
- **P4**: no route that reads, lists, exports or shares a writer's own work is
  ever paywalled.
- **Prod**: V's own box, Caddy in front of the app, Cloudflare tunnel in front
  of Caddy. Deploys are V's. WebSockets through the tunnel are believed to
  work and are **not yet verified** — V checks on the box before Part 1 ships.
- **Pinned dependencies, exactly.** New: `@hocuspocus/server` and
  `@hocuspocus/provider` **4.8.0** (MIT; peer `yjs ^13.6.8`, `y-protocols
  ^1.0.6`; Node ≥ 22 — prod runs `node:24-slim`; the server `package.json`'s
  `engines` says `>=20` and moves to `>=22` with this). 4.9.0 is five days old on
  2026-11-25; take it later through a normal bump. `@tiptap/extension-
  collaboration-caret` **3.32.0** (matches the TipTap pins; its peer is
  `@tiptap/y-tiptap ^3.0.7`, npm metadata read 2026-11-26, so the studio's
  3.0.10 satisfies it; the spike ran it with 3.3.0, and it has not been run
  with 3.0.10). `ws` for the upgrade (pin at build time). `@tiptap/y-tiptap`
  stays **3.0.10** exactly, with the position-migration hold (Part 0, item 8).
- **The studio is local-first.** It works with no network, today and after.
- **Device books must still be imported** (memory: 1.0 studio is dead, but its
  books are not). The book format v1 (`src/book/schema.ts`, `readBook`) stays
  the interchange format; `exportBook` of a book must not change.
- **The content is the writer's.** Agora changes who can write, never what
  was written.
- **Completeness guards**: every new table is classified in `BACKUP_TABLES` /
  `EXCLUDED_TABLES` and, with an FK to users, in `ACCOUNT_DELETED_TABLES` /
  `ACCOUNT_DETACHED_TABLES`; every new server page in the l10n ledger. Classify
  first, then test.
- **The 16 GB bench**: `npm run test:bench`; one suite at a time; the page
  self-checks after any `client/index.html` change.
- **Mail** goes out through V's Gmail SMTP (`src/mailer.ts`): invites are
  low-volume; no bulk sends.

## The parts and their order

| Part | Delivers | Depends on |
|---|---|---|
| **0 — A merge-safe book** | settings, History and pictures merge field by field; one Y.Doc per chapter body; the caret keeper and the y-tiptap 3.0.10 hold (**shipped**, 0A); the keystroke rescue (item 9) | — |
| **1 — Live Agora** | sync server, presence, tint, invites by email, roles, offline merge, server storage, guards | 0 (items 1–9) |
| **2 — Suggestions** | track changes, accept/reject one or all, an Editor role locked to suggesting | 1 |
| **3 — Conversations** | comments between collaborators (anchored like beta-reader comments), @mentions by email, assign, resolve; export gate while anything is open | 1 |
| **4 — Who wrote what** | author colours that outlive a departure; History that names who changed what | 1 |
| **5 — Stages and rights** | draft → developmental edit → copyedit → proof with sign-offs on the authorship record; per-chapter rights on the live book | 1, 4 |

Each part ships as its own branch and PR; nothing half-built reaches writers.
Part 1 is not released to writers until Part 0's item 8 (the caret keeper,
shipped) and item 9 (the keystroke rescue) are in. The order of landing is
proposed in `2026-11-26-agora-landing.md`.

## Approaches considered

**Sync engine.**
1. *Hocuspocus inside the Express process* — **picked (V)**. TipTap's own Yjs
   server; hooks for auth and storage; multiplexes many documents on one
   socket (needed for per-chapter documents). Cost: a dependency with its own
   conventions; v4 changed the integration API (web `Request`, the caller
   feeds messages and closes).
2. *Our own relay on `y-protocols`* — every line ours, and every reconnection
   and edge case ours too.
3. *Hosted* (Liveblocks, TipTap Cloud) — ruled out: data leaves V's box.
4. *OT* (`prosemirror-collab`) — ruled out: no offline merge.

**Editing model** (V: "A").
- A. No locks; carets and names; a tint on paragraphs others are in — **picked**.
- B. Paragraph locks — fights the CRDT, breaks on offline writers.
- C. Chapter locks — too coarse for two co-authors in one chapter.

**Book shape.**
- One Y.Doc per book (today) — the server cannot enforce per-chapter rights
  without decoding every update; every writer downloads every chapter.
- **A spine document plus one Y.Doc per chapter body — picked (my call,
  proven in the spike: chapter 2 refused while chapter 1 synced on the same
  socket).** Hocuspocus has no Yjs-subdocument support; separate named
  documents are the supported pattern.

## Spike evidence (2026-11-25, throwaway, outside the repo)

Hocuspocus 4.8.0 attached to Express 4.21 on one port (`ws` noServer upgrade →
`hocuspocus.handleConnection(ws, new Request(...))`, messages and closes fed by
hand). Auth by an HttpOnly cookie on the upgrade request. TipTap 3.32.0 with
Collaboration + CollaborationCaret, Beuk's shape (a chapter fragment inside a
section's Y.Map). Real Chromium (playwright-core), one browser context per
writer. Localhost on the Legion.

| Test | Result |
|---|---|
| Attach + cookie auth; late joiner | pass; mount 36–47 ms |
| Live latency, 20 single edits | median 2–3 ms, worst 13–25 ms (localhost) |
| Two writers typing at the same spot at once (5 trials + full run) | all 20 characters kept, screens identical |
| Offline writer (14 edits) then reconnect | merged in 26–40 ms, nothing lost |
| Undo after both typed | undoes only the undoer's own edit (typing only; an undo of a block rebuild is different, see "Part 1 risks") |
| Viewer (server `readOnly`) types | server and others never get it; **the viewer's own screen shows it** — the product must make the viewer's editor non-editable |
| Per-document rights on one socket | refused on ch2, ch1 kept syncing |
| No session cookie | refused on both documents |
| Server restart | text identical after |
| A lost keystroke (first runs) | **a harness artifact, proven**: TipTap's `focus()` lands a frame later; 6/6 lost keys went to `<body>`; 0/8 lost once the test waited for focus. The real-browser suite must wait for focus the same way. |

**The caret finding** (writer B's caret parked mid-word; writer A does one edit
in B's paragraph; B types):

| A's edit | y-tiptap 3.0.10, records kept | y-tiptap 3.3.0 |
|---|---|---|
| types earlier in the paragraph; bolds a word; bolds B's word; Enter after B; deletes the paragraph above | caret kept | caret kept |
| **Enter before B's caret** | kept | **moved** |
| **paragraph → heading** | kept | **moved** |
| **join with the paragraph above** | kept | **moved** |
| doc size after 15 heading-toggle + undo cycles | **1.5 KB → 796 KB** (32 records) | 2.8 KB (0 records) |

The studio's `positionMigrations.ts` keeps the record map empty to stop the
undo storm (its comment: safe because "studio/src reads no relative positions,
awareness or cursors" — Agora ends that). With the studio's hold on, 3.0.10
behaves like 3.3.0 on carets. y-tiptap 3.1.0+ stopped writing records (its npm
deprecation of 3.0.x: "Persistent position migrations can cause excessive
collaborative document growth"). Nothing is ever lost in any case — B's
keystroke lands in the wrong paragraph.

*(2026-11-26: the y-tiptap 3.3.0 column above is the spike's; Beuk did not
take 3.3.0, see Part 0, item 8. The keeper below was spiked on 3.3.0 and
shipped on 3.0.10 with the hold, about 320 lines, with a stricter matching
rule; item 8 says what shipped.)*

**The caret spike (2026-11-25): the caret keeper.** The plan was hints sent
by the writer who made the change. I built something simpler instead, because
a hint only exists when a writer in an editor makes the change: it misses
another writer's undo, catching up after being offline, and the server's own
writes (the MCP, a restore). The keeper sends nothing and stores nothing.
Every client already receives the whole change. Just before a remote change,
it notes its own caret (the Yjs position and up to 24 letters on each side).
Just after, if the character the caret hung on was deleted, it looks for those
same letters only in the text that change wrote, and puts the caret back
between them. Both sides must match in full, except where a block now begins
or ends at the caret (a split or a join). Several equal matches: the one
nearest the old spot. No match (the words were really deleted): it does
nothing, and y-tiptap's own answer stands. It runs on y-tiptap 3.3.0 and is
about 150 lines, a TipTap extension beside Collaboration. The harness is
`diag6.mjs` and `diag7.mjs`, two real browsers and one Hocuspocus server.

| Case (B parked at "bro\|wn", B then types "#") | 3.3.0 | 3.3.0 + keeper |
|---|---|---|
| the eight cases above | 5 kept, 3 moved | **8 kept** |
| A makes it a heading, then undoes it | moved | **kept** |
| A presses Enter before B, then Backspace joins it back | moved | **kept** |
| the server turns it into a heading (direct connection) | moved | **kept** |
| the server re-sends the whole chapter with a word added above | kept | **kept** |
| B is offline while A makes it a heading; B comes back | moved | **kept** |
| B **types 24 letters while** A makes it a heading | letters split into two places | **all 24 together** |
| B types 24 letters while A splits before B, then joins | letters split into three places | **all 24 together** |
| A really deletes "brown fox " around B | "The #jumps" | the same (it does not invent a position) |
| A's screen shows B's caret at "bro\|wn" | in the 5 kept cases | **in all 13** |
| 100 heading-toggle + undo cycles: size of the shared doc | 159 B → 2,764 B | **2,764 B, byte for byte the same**, 0 records; caret still kept after 200 fixes |
| cost per remote keystroke, 62,923-character chapter, 200 keystrokes | — | **0.02 ms average, 0.2 ms worst** |

The size column is ordinary Yjs tombstones, about 27 bytes a cycle. I wrote
"flat" as the pass mark; that was wrong, since no CRDT stays flat. The real
mark is "nothing beyond plain Yjs", and it is met exactly. The writer's own
in-memory copy is larger (13.7 KB) because their undo history holds deleted
text; that is the same with and without the keeper, and it is never stored.
Not measured: the cost of one whole-chapter rewrite by the server on a long
chapter. That search covers everything the change wrote, so it is a one-off
cost that grows with the chapter. Part 0's tests measure it.
A first version re-read the whole chapter on every remote change and cost
60 ms per keystroke (88 ms worst) on that chapter. It was rewritten to read
only what the change wrote.

## Part 0 — a merge-safe book

### What is unsafe today (read in the code, 2026-11-25)

- `importBook` / `setMetaValue` (`src/book/editor/model.ts:153,303`) store each
  top-level book key as **one JSON value** in the `meta` Y.Map; a write replaces
  it whole. The book's `meta` object (title, settings, cover…) is one value:
  two writers changing two different settings at once keep one change and
  drop the other, silently.
- History is stored the same way — verified: two whole values, `history` and
  `historyPool`, written by `setMetaMany`
  (`studio/src/history/history.ts:121,133,249`).
- **The book's list-valued data** is rewritten whole too: the studio exports
  the book, changes it with 1.0's code and writes back each changed top-level
  value (Covenant `bible`, research, `images`, the audio include map, the
  notebook: `imagelib.ts:74`, `structure.ts:136`, `covenant.ts:197`,
  `chop.ts:237`). Two writers each adding a Covenant entry or a picture at
  once keep one. **Goal 6 covers all of it** (my call, from V's "gold
  standard"): these write paths are rewritten to change elements, not whole
  values. This is the largest single piece of Part 0.
- Pictures live in a `blobs` Y.Map, already one entry per distinct picture
  under its SHA-256 (`model.ts:22-27,284`); `collectBlobs` (`model.ts:318-340`)
  deletes every blob no value in `meta` names. With the drop above, a picture
  another writer just added can be collected; and after the split it must look
  in the chapter documents too.
- **On the server, pictures are per account**: the `pictures` table and
  `manuscript_pictures` refs keyed by `user_id` (`src/pictures.ts:79-133`); a
  save naming a picture the account lacks is refused 422
  (`src/routes/manuscripts.ts:136-138,274-276`); collection is per user
  (`manuscripts.ts:99-105`).
- Generations (`studio/src/book/store.ts:7-24`): every import is a new Y.Doc
  that must never meet an older one. Opening a backup swaps the generation.
- "Create the structure if missing" is unsafe under concurrency: two clients
  that both create the same key at once keep one; the other's subtree is
  orphaned (the spike's own `created s1` would be unsafe with two fresh
  writers).
- **Added 2026-11-26, from the keystroke-rescue spike** (jsdom, the
  `studio/test/caret-pair.ts` pair on origin/main b5c966d, OBSERVED; two tabs
  of today's studio have the same exposure, DERIVED, since they run the same
  editor and Yjs, not run in a browser):
  - a letter typed at the moment another writer **joins** the paragraph or
    makes it a **heading** is lost (0A's known red);
  - a letter typed at the moment another writer **splits** the paragraph
    before it is not lost but **stranded**: it stays at the end of the first
    half, away from its words, and the caret and the next letters follow it
    there (y-tiptap trims the first half in place and writes the second half
    as a new block);
  - two writers who make **the same paragraph a heading at once** get the
    paragraph **twice** (each deletes it and inserts its own heading);
  - when a writer **undoes** turning a paragraph into a heading, the letters
    another writer typed into that heading since are **deleted** with it.

### Changed on main since 2026-11-25 (read on origin/main b5c966d unless stated)

- **0A merged** (PR #62): `studio/src/editor/caretKeeper.ts` (new), wired in
  `createEditor.ts` right after Collaboration; `positionMigrations.ts`'s header
  holds the version evidence and the upgrade gate; `docs/ENGINEERING.md` has
  the section "Studio: carets when two writers edit one chapter (the caret
  keeper)"; `studio/e2e/book.mjs` has `caretChecks` (`E2E_ONLY=caret`), red on
  purpose in one check until item 9 lands.
- **Poem Mode** (PR #58) added two optional section fields, `mode` (`verse`)
  and `verseAlign` (`left`), each present only when set, enforced on load
  (`docs/book-format.md`, the section row; `src/book/schema.ts`,
  `src/book/read.ts` `SECTION_MODES` / `VERSE_ALIGNS`). The studio writes each
  as its own key of the section's Y.Map, one transaction per switch
  (`studio/src/editor/poem.ts:56-70`). Section fields already merge per field
  (`writeFields`), so they need nothing new in Part 0; they must stay in the
  byte-identical export checks (0B's fixtures include Poem Mode cases in
  `tests/book-editor-model.test.ts`, +43 lines with Poem Mode).
- **"Use on every chapter"** (PR #59, `studio/src/chapters/everych.ts`): copies
  chosen section fields to every other chapter **in one Y transaction, with a
  History snapshot first** (`everych.ts:254-271`), and its Undo puts back only
  chapters whose keys still hold what it wrote (`:283-307`). The fields merge
  per key; the History write goes through `setMetaMany` (`history.ts:121`),
  so 0B's door covers it. In an Agora book, History snapshots move to the
  server (item 3), so this feature's "snapshot first, in the same transaction"
  needs a Part 1 answer (left to Part 1's plan; my call: the studio asks the
  server for the snapshot before writing, and the write waits for it).
- **`plateFit: "across"`** (a plate across both pages) is on the branch
  `feat/across-both-pages` (head 6bd8e38), **not merged** into origin/main as
  of b5c966d. Its `docs/book-format.md` change says an older reader drops
  `across` and fills the page: in a circle whose members run different builds,
  an older build that rewrites the section could drop it (a Part 1 risk below;
  whether an older build ever rewrites that field is not checked).

### Design

1. **Spine + chapter documents.** A book is a spine Y.Doc (book settings,
   section list and order, section metadata, History index, picture index)
   and one Y.Doc per section body. Names: `book/<bookId>/spine`,
   `book/<bookId>/sec/<sectionId>`. Locally each is its own y-indexeddb
   database under the book's generation; tabs relay per document as today.
   `exportBook` assembles the same v1 JSON from spine + bodies as it does
   today from one doc — **byte-identical output for the same book is the
   acceptance test**, run on the real-book fixtures and the private
   manuscript.
2. **Settings merge per field.** Every setting a writer can change on its own
   is its own Y.Map entry (nested Y.Maps for grouped settings such as a
   chapter's style), so two different settings never collide. Same-field
   concurrent writes are last-writer-wins — that is the honest meaning of
   "both changed the title"; Part 4 shows who changed it.
3. **History merges.** Snapshots are entries keyed by id, never one array
   value; two snapshots at once are two entries. In an Agora book
   (my calls): snapshots are whole-book copies, so they leave the spine and
   live on the server (fetched when History is opened), not in what every
   member downloads; **automatic snapshots are taken by the server** (one
   place, so pruning cannot race between devices); any writer can take a
   manual one; restoring a snapshot is in place and owner-only, like a
   backup (below); co-authors can open any snapshot and copy from it.
4. **Pictures are never collected under someone's feet.** Blobs are already
   keyed by SHA-256. In an Agora book the bytes do not travel in the Yjs
   state: the spine holds the hash and the picture's facts, and clients fetch
   bytes by hash from the server (so members do not each download every
   picture, and bytes are not stored twice). On the server an Agora book's
   pictures are held in the **owner's** picture store and count against the
   owner's quota (my call; V's answer 1 left it open), so the JSON mirror always
   names pictures its account holds. Clients never delete pictures in a
   Agora book; the server sweeps one only when no document of the book has
   named it for 30 days (my call on the window). Solo books keep today's
   prompt collection.
5. **Every list-valued book value merges per element** (Covenant, research,
   images, audio map, notebook): entries keyed by their own ids; the 1.0
   write-back-whole paths above are replaced. `exportBook` stays
   byte-identical.
6. **Structure is created once, with unique ids.** New sections get random
   ids; nothing does "create if missing" on a shared key; the spine is
   created by whoever converts the book (Part 1: the server), never raced.
   Chapter document names use the section's internal key, never the 1.0
   `id` (1.0 ids can repeat, `src/book/editor/sections.ts:96-104`).
7. **Model v3 migration** of every device book: lossless, one transaction per
   book, `MIGRATE_ORIGIN`; verified by exportBook before/after word for word
   and by the real-book fixtures. 1.0 device import keeps working (it lands
   in v3 directly). (0B's plan migrates by export, import into a new
   generation, then the word-for-word check, instead of one transaction, for
   two reasons it states; it asks V to confirm that departure.)
8. **The caret fix — SHIPPED 2026-11-26** (0A, PR #62, merge b5c966d; the
   ledger and reports are in the 0A worktree,
   `.superpowers/sdd/2026-11-26-agora-part-0a-caret/`).
   - **y-tiptap stays 3.0.10, with the position-migration hold** (V's ruling,
     recorded as Ruling 6; `studio/src/editor/positionMigrations.ts` header).
     The bisect (`ytiptap-bisect-report.md`): every y-tiptap from 3.1.0
     through 3.3.1 lets one undo of a toolbar edit move a writer's character
     (`studio/test/insert.test.ts`, 4 reds; e.g. "**strong word** here[^1].s"
     for "**strong words** here[^1]."). The cause is in **Yjs 13.6.33's
     UndoManager** (reproduced in plain Yjs; issue yjs/yjs#823, with #811 and
     #806 inferred to be the same family; the fix PR **yjs/yjs#810 is
     unmerged**, and was not run against Beuk's case). y-tiptap up to 3.0.12
     masked it by rewriting the edited paragraph with fresh items; 3.1.0
     removed that rewrite. 3.0.11 and 3.0.12 give undo-caret reds with the
     hold. Of the versions tested (3.0.10–3.3.1) only 3.0.10 is green on
     insert, undo-storm, undo-caret and dedupe. 3.0.10 writes migration
     records; the hold keeps them out of the book, which is what this item
     wanted from 3.3.0.
   - **The caret keeper** (`studio/src/editor/caretKeeper.ts`, about 320
     lines, a TipTap extension wired right after Collaboration in
     `createEditor.ts`). Just before each remote transaction it notes the
     caret (and a range's two ends) as a Yjs relative position plus up to 24
     letters on each side; just after, if the transaction touched its
     chapter: the caret's character survived, Yjs's answer stands (`alive`);
     it died, the keeper looks only in the text that transaction wrote for the
     same words and puts the caret between them (`found`); not found, it does
     nothing (`lost`). Its own edits, undo and redo, the hold's clears and
     other chapters are ignored; during an IME composition it does nothing;
     it never throws into Yjs's transaction events and cannot be left stuck by
     another listener's throw. **Its matching rule, as finally fixed**
     (`findInText`): both sides found in full, or one side found in full and
     not empty while the other matches only up to the start or end of the
     written text (a split or a join at the caret); one letter at an edge of
     the written text is never enough; an empty block matches only a caret
     that stood in an empty block; several matches, the nearest to where the
     caret was. It stores nothing and sends nothing (100 heading + undo
     cycles: 1,957 bytes with and without it). Each keeper move is an undo
     boundary in the writer's own typing (one `stopCapturing`).
   - **Cost** (`docs/ENGINEERING.md`, the caret-keeper section): jsdom, one
     server rewrite of a 63,130-character, 400-paragraph chapter, keeper
     1.15–3.63 ms of a 10.54–27.54 ms apply; 200 remote keystrokes, 2.22–11.73
     ms in all; with the caret in the last of 401 paragraphs (the note walks
     every block before it) 11.54 and 12.45 ms. Chromium, two tabs, five
     runs: the same rewrite, keeper 2.4–2.9 ms against 37.9–52.9 ms from A's
     write to B's screen and 15.5–18.8 ms for B's own apply.
   - **The upgrade gate**: y-tiptap is pinned exactly; a candidate is taken
     only when `test/insert.test.ts`, `test/undo-storm.test.ts`,
     `test/undo-caret.test.ts`, the `caret-keeper*.test.ts` suites and
     `E2E_ONLY=caret node e2e/book.mjs` are green on it, the last except the
     one known red below. Watch yjs#810.
   - **The accepted known red** (V's ruling "A", 2026-11-26): the e2e check
     "typing through a split then join" stays red, in the default run, until
     item 9 lands. OBSERVED in Chromium 4 of 4: B's "n" and A's join fell in
     the same millisecond; the "n" is gone from both tabs and B's next letters
     went to the end of the paragraph. The CHANGELOG entry of 2026-11-26 says
     so to writers.
9. **The keystroke rescue — gates Part 1** (design and spike:
   `2026-11-26-agora-keystroke-rescue-design.md`, draft for V). After each
   remote change, the writer's own studio finds **its own** letters that the
   change deleted only because their block was deleted (a join, a heading, a
   server rewrite) or left stranded (a split), checks that the change's own
   bytes do not name them (the sender's document never had them: a deliberate
   deletion of text the other writer had seen stays deleted), finds the words
   around them in what the change wrote (the keeper's rule), and puts them
   back there in one ordinary edit, the caret after them. It stores nothing
   and sends nothing new, invents nothing, and says what it could not put
   back. The spike (jsdom, 30 cases): join, heading, split, server heading,
   server rewrite, offline catch-up and two writers rescuing at once all keep
   every letter exactly once; both deliberate-deletion controls stay deleted.
   Its stated limit: through a relay that already held the letter (Part 1's
   server re-encodes what it broadcasts) the test cannot tell, and the letter
   is lost as today; the design closes that on the server (it holds each
   sender's own bytes) for Part 1. Two questions for V are in that document.
   The e2e known red is expected to turn green with it (DERIVED; the tab relay
   carries each tab's own bytes).

## Part 1 — live Agora

### Server

- Hocuspocus 4.8.0 in the app process, sharing Express's port; upgrade path
  `/agora` (`ws`, `noServer`). Caddy gets `handle /agora*` → app (Caddy
  proxies WebSockets natively); CSP `connect-src 'self'` covers same-origin
  `wss:` in current browsers — verify in the page self-checks.
- **The upgrade is checked twice**: the `Origin` header must be Beuk's own
  origin (cookies ride on WebSockets, so a foreign page could otherwise open a
  socket as the writer — cross-site WebSocket hijacking), then
  `onAuthenticate` resolves the `beuk_session` cookie through the one session
  lookup (`sessionUser`, `src/auth.ts:94`), finds the writer's membership of
  the book and sets `readOnly` by role. The token the provider sends is a
  non-secret placeholder; the cookie is the credential.
- Hocuspocus limits on: `maxPayload` on the socket, the unauthenticated queue
  limits, a per-user connection cap, the existing rate limiter on the upgrade.
- **Storage**: `onLoadDocument` / `onStoreDocument` (debounced) read and write
  `agora_docs.state` (the Yjs state, bytea). After each store of a book's
  documents the server also writes the book's v1 JSON into the owner's shelf
  manuscript row (`manuscripts.doc`) — **the JSON mirror** — so exports,
  beta-reader shares, backups in v1 format and everything that reads
  manuscripts see the live book.
- **Members reach the book through a membership check.** One manuscript row,
  the owner's. Every manuscript read is owner-scoped today (`where id = $1 and
  user_id = $2`: `src/routes/manuscripts.ts:166,188,215,347`,
  `src/routes/shares.ts:314,439`, `src/account/data.ts:179`), so the routes a
  co-author may use (read, export, beta-reader shares) move to one helper,
  "owner or member with this right", in one place; account-data export keeps
  the owner scope plus the member's own membership rows. A beta-reader share
  a co-author creates is theirs (`shares.owner_id` = creator); removing them
  revokes their shares of that book (my call; the owner can share again).
- **Writes from outside the editor** go through `openDirectConnection` so live
  editors merge them: the MCP service (a separate container built from
  `../beuk-ai`, `docker-compose.yml:224-235`) writes by bearer-authenticated
  whole-book `PUT /api/manuscripts/:id` (`manuscripts.ts:262-330`); for a
  Agora book that route turns the incoming book into per-section changes
  (only the sections that differ) applied through the direct connection —
  never a whole-book overwrite (my call; the MCP repo itself is out of
  scope). The same for Aris-approved text and restore-in-place. Nothing
  writes `manuscripts.doc` directly for an Agora book. **Added 2026-11-26:**
  "differ" is measured against the copy the outside writer read (the JSON
  mirror at its ETag), not against the live text, and the difference is
  applied three-way; a whole-section write made from an older copy would
  delete what writers typed since, and the keystroke rescue cannot save those
  letters (the server held them). Restore-in-place is the exception: it
  replaces on purpose (owner only, confirmed).
- **What the server broadcasts** (read in `@hocuspocus/server` 4.8.0's dist,
  2026-11-26): its own document's `update` event, that is its re-encoding of
  each change it applied (`hocuspocus-server.esm.js:513, 681-695`), merged per
  event-loop turn by default (`flushDelay: 0`, `:701-716`); and it offers the
  raw incoming message first (`beforeHandleMessage`, `:460`). So the keystroke
  rescue's test, exact on the tab relay, is only sound through the server: a
  letter the server already held when the deleting change arrived is named in
  the broadcast. **The server half of the rescue** closes that: the server
  reads each sender's own delete set from the raw message and puts back, as
  the server writer, the letters its own document deleted by cascade that the
  sender's delete set did not name (the sender never had them). The two halves
  never fire for one letter (DERIVED; not spiked). Detail in the rescue
  design.
- Removal: deleting a membership closes that user's connections at once
  (`closeConnections` filtered by user) and refuses the next upgrade.

### Data (new tables; classified before any test runs)

| Table | Holds | Backup | Account deletion |
|---|---|---|---|
| `agora_books` | book id → manuscript id, owner, created | BACKUP | owner's: DELETED, and its documents, members and invites with it (V's answer 2) |
| `agora_docs` | book id, doc name, state bytea, updated_at | BACKUP | with the book |
| `agora_members` | book id, user id, role, invited_by, added_at, removed_at | BACKUP | member's rows DELETED |
| `agora_invites` | book id, email, role, SHA-256 of token, expires_at, accepted_at, revoked_at | BACKUP | inviter's: DETACHED |

Invite tokens like share tokens: 32 url-safe chars, returned once, only the
hash stored. Privacy inventory gains these rows.

### Roles (my calls; V may change any)

| | Owner | Co-author | Viewer |
|---|---|---|---|
| Write the book (text, settings, pictures) | ✓ | ✓ | — (editor non-editable) |
| Export, share with beta readers | ✓ | ✓ | — |
| Invite, change roles, remove | ✓ | — | — |
| Delete the book / end Agora | ✓ | — | — |
| Leave | — | ✓ | ✓ |

Editor (suggest-only) and Reviewer (comment-only) arrive with Parts 2 and 3;
the role column is ready for them. Members per book: 25 (confirmed by V, 2026-11-27: "25"; one number
in config).

### Studio

- **Starting an Agora**: on a shelf book, "Start a circle…" — the server
  converts the manuscript into spine + chapter documents (from `manuscripts.doc`,
  the server's own `importBook`), the owner's device switches that book to the
  Agora generation. **Conversion waits for the shelf to hold this device's
  latest** (a forced save first; refused with the reason if it cannot save).
  The owner's other devices learn from the shelf list that the book is now a
  Agora and switch on next open; a device holding solo edits the shelf never
  got keeps them as a separate solo book and says so — never merged blindly,
  never dropped (my call).
- **Device identity**: the book keeps its `meta.bookId` (so `exportBook` stays
  byte-identical), but device storage and the registry address an Agora book
  by its Agora id, so a solo copy of the same book on the same device (a
  backup file, the owner's old generation) never
  collides with it (my call). The book's solo cloud save (1.0's whole-book PUT with
  If-Match and the three-way conflict, `studio/src/cloud/cloud.ts`) is off for
  Agora books: the circle is the save.
- **Providers**: each open document has y-indexeddb (offline cache, instant
  open) and a HocuspocusProvider on one shared socket. The one-writer-per-
  device Web Lock does not apply to Agora books (every tab connects).
- **The sync line** (honest words; brand wording, revision 12): *In the
  circle* · *Connecting…* · *Offline — 14 changes waiting*
  (`unsyncedChanges`) · *Not in this circle* (refused, with the reason) ·
  *Saved to the circle* only when the server acknowledged. Its plain-Agora
  label for screen readers: "Agora: saved to the circle".
- **The book's Agora badge** on the shelf and the editor (my call, for V):
  the olive wreath (Agora's own surface, olive and cream per the Brand
  paragraph), with the text "Agora · 3 in the circle"; everything else in the
  studio keeps Beuk's look.
- **Presence**: avatars of who is in the book (names, colours); who is in which
  chapter (spine awareness); carets with names (CollaborationCaret); the tint
  on a paragraph another writer's caret is in (a decoration from awareness).
- **Invites**: owner enters email + role; Beuk mails an invite (the existing
  mailer; template beside `src/email/invite.ts`); the link signs in or signs
  up, then puts the book on the invitee's shelf. Pending invites expire in 14
  days (my call) and can be revoked. Example wording (my wording, for V;
  plain "Agora" for the
  feature, "circle" for the gathering; olive and cream, the wordmark ãgØra as
  an image with the alt text "Agora"): subject "<owner> invited you to write
  <book> with them in Agora"; body "<owner> asked you into the circle of
  <book>, as a co-author. Let's collaborate and write together." (the
  tagline), the button "Join the circle", and "This invitation keeps for 14
  days." The landing page: "You're invited into the circle of <book>"; when
  the plan is not paid, "Agora is part of the paid plan" with the way to
  subscribe.
- **Notices in the studio** (same rule; my wording except the removal
  confirmation, which is V's answer 3): "<Name> joined the circle", "<Name>
  left the circle", the owner's removal confirmation "<Name> loses access now.
  Beuk removes the book from their devices the next time they open it. What
  they wrote stays in the book."
- **Opening a backup into an Agora book** restores **in place**: the backup's
  content is written into the existing documents as one ordinary, attributed
  edit (after a History snapshot), so everyone merges it — never a new
  generation under other writers' feet. Owner only, confirmed.
- l10n: every new string through the closure tables; new server pages (the
  invite landing) in the l10n ledger with reasons.

### Testing

- Server: Hocuspocus in-process against PGlite; auth, roles, origin check,
  removal-disconnects, store → JSON mirror byte-identical to `exportBook`,
  restore and off-site drills with an Agora book (two members, an invite,
  chapter documents) surviving.
- Studio: unit tests for the v3 model and migration; the real-browser
  two-writer suite grown from the spike harness (it must wait for real focus
  before typing); offline/reconnect, server restart, concurrent edits to two
  settings, concurrent picture add + cleanup.
- The keystroke rescue through the real server (added 2026-11-26): the
  rescue spike's cases with Hocuspocus between the writers, both orders of
  arrival at the server (the deleting change first, the letter first), so the
  typer's half and the server's half are each seen to fire alone; the
  reconnect order (is the server's catch-up for a writer computed before that
  writer's offline letters reach it?); two writers rebuilding one paragraph at
  once; an undo of a rebuild after another writer typed in it.
- `tools/sim` personas gain a co-author pair.
- Baselines as CLAUDE.md states; the page self-checks after any
  `client/index.html` change.

### Part 1 risks (named, 2026-11-26)

- **Yjs's UndoManager bug, with undo interleaved with others' edits.** 0A's
  bisect found it in Yjs 13.6.33 itself (yjs/yjs#823; fix PR #810 unmerged):
  a restored copy split by a later insert, inside a parent deleted and
  restored, puts a character in the wrong place. y-tiptap 3.0.10 masks it for
  one writer's own sequence by rewriting edited paragraphs; whether another
  writer's edits in between reach the unmasked case is **not tested**. Part 1's
  two-writer suite must include undo after the other writer typed in the same
  paragraph, and after a toolbar edit; upgrade y-tiptap only through 0A's
  gate, and watch #810.
- **An undo of a rebuild deletes what others typed into the rebuilt block**
  (OBSERVED, jsdom, 2026-11-26): A makes a paragraph a heading, B types "XYZ"
  into it, A undoes; "XYZ" is gone from both. Not a concurrency case (A had
  the letters), so the typer's rescue rightly leaves it. The rescue design
  proposes an undoer-side rule (the undo puts back, in its own transaction,
  other writers' letters it deleted only because it deleted their block); not
  spiked. Until it exists, this is a way for a co-author's words to vanish.
- **Two writers rebuild one paragraph at once** (OBSERVED, jsdom): both make
  it a heading at the same moment; the paragraph is then in the book twice.
  Nothing is lost, but text is doubled without anyone asking. Idea, not
  designed: a deterministic "twin" rule every studio applies alike.
- **The rescue through the server.** Exact on the tab relay, only sound
  through Hocuspocus (it re-encodes what it broadcasts); the server half of
  the rescue completes it. Not spiked.
- **Remote carets in rebuilt blocks.** The hold keeps y-tiptap 3.0.10's
  migration records out of the book, and those records are what would carry a
  remote caret across a rebuild (`positionMigrations.ts` header: Beuk does not
  use "a remote collaborator's caret"; Part 1 will). DERIVED: each writer's own
  keeper puts their caret back and their awareness then republishes it, so
  another writer's view of it is right from that writer's next awareness
  update; between the two it can be drawn in the wrong place. The real-browser
  suite should check what A sees of B's caret after each case (0A's jsdom
  `remoteCaretInA` checks the position, not the timing).
- **Members on different builds.** A field an older build does not know or
  normalises away (e.g. `plateFit: "across"`, unmerged, which older readers
  drop) can be lost if that build rewrites the value. My call: the server
  refuses a connection from a studio older than the book's model needs, with
  the reason ("Update Beuk to write in this circle"). Not designed further.
- **WebSockets through the Cloudflare tunnel**: not verified (Constraints).
- **The name**: the USPTO check on AGORA (Classes 9 and 42) before any public
  use (Intent).

## V's answers (2026-11-25)

1. **Who pays — "Available only for paid members, both have to be paid
   members."** Every member of an Agora is a paying member: the owner and
   each person they invite.
   - **Paid** means the access state is `subscribed` or `grace`
     (`src/access.ts`). Beuk's own free trial (`trial`) is not paid, so a
     trial account cannot start, join or write in an Agora. Someone who has
     subscribed during their trial shows as `subscribed` (Stripe reports
     `trialing`) and counts as paid (my call: they have chosen the plan).
   - **Every role** pays, the viewer included. That is my reading of
     "available only for paid members"; V may free viewers.
   - **Starting** an Agora and **accepting** an invite both check it on the
     server. An invite can go to anyone. Opening the link without a paid plan
     shows "Agora is part of the paid plan" with the way to subscribe, and
     the invite keeps until it expires.
   - **When a member's plan lapses** (`paused`), their connection turns
     read-only at once, with a notice saying why. Reading and exporting stay
     open, per P4. They keep their seat, and writing comes back when they pay.
     The same applies to the owner: each member's writing follows their own
     plan (my call). An owner who has lapsed cannot invite.
   - **Pictures**: not answered. They stay in the owner's storage (my call
     above).
2. **The owner deletes their account — "Author deletes, book goes."** The
   Agora book is deleted with the account, for every member.
   - `agora_books` is ACCOUNT_DELETED for the owner. Its documents, members
     and invites go with it.
   - **Warning to the owner, before deleting**: the account-deletion
     confirmation lists each Agora book they own, with its member names: "These
     books are deleted for everyone in their circle." It sits in the existing two-step
     confirmation, not a new page.
   - **Warning to the members**: an email when it happens ("<owner> deleted
     their account, and with it <book>"). Their device copies then go the way
     answer 3 says, with the same on-device warning.
3. **A removed writer's device copy — "Removed next time, provide correct
   warnings before deletions."** The device copy is removed the next time
   that device opens Beuk and the server says they are no longer a member.
   The warnings, all stating exact facts and no softened ones:
   - **The owner, before removing someone**: a confirmation that names the
     person and says what happens. "<Name> loses access now. Beuk removes the
     book from their devices the next time they open it. What they wrote
     stays in the book."
   - **The removed writer, at once**: an email ("<owner> removed you from
     <book>"), so the warning comes before anything on their device is
     deleted.
   - **The removed writer, on that device**: before the book opens, a notice:
     "<owner> removed you from <book> on <date>. It will be removed from this
     device." If the device holds changes that never reached the circle, it
     says so with the exact count: "14 changes made on this device never
     reached the circle and will be lost." The book cannot be opened past that
     notice. It is removed when they acknowledge it, and closing the tab only
     postpones the notice. One button; no "keep a copy" route (V's answer).
   - The same notice and removal cover a member who **leaves**, an Agora book
     the owner **deletes**, and the owner's **account deletion** (answer 2).
   - The device can only learn this when it connects. Offline, it cannot be
     told; it is told at the next connection.

## Calls I made (check these while reading)

- One Y.Doc per chapter body + a spine (spike-proven per-document rights).
- Roles Owner / Co-author / Viewer in Part 1; Editor and Reviewer with Parts 2–3.
- 25 members per book; invites expire in 14 days; blob sweep after 30 days unnamed.
- Same-field concurrent setting edits are last-writer-wins.
- Opening a backup into an Agora book restores in place, owner only.
- Origin check on the upgrade; cookie is the only credential.
- The JSON mirror into `manuscripts.doc`, so nothing that reads manuscripts changes.
- Hocuspocus 4.8.0, caret 3.32.0, y-tiptap **3.0.10 with the hold** pinned exactly (V's ruling in 0A; was 3.3.0), plus the caret keeper (my build; the spike replaced the planned hint messages; shipped).
- Part 1 is not released before the caret fix (Part 0, item 8, shipped) and the keystroke rescue (item 9).
- The keystroke rescue rescues each writer's own letters only, on proof from the change's own bytes; the server does the same for the letters it held (Part 1).
- An outside writer's whole-section change is applied three-way, against the copy it read.
- Goal 6 covers every list-valued book value (Covenant, research, images,
  audio map, notebook), not only settings, History and pictures.
- In an Agora book: History snapshots live on the server; the server takes
  the automatic ones; restoring a snapshot is owner-only and in place.
- Picture bytes travel by hash from the server, not in the Yjs state; they
  sit in the owner's picture store.
- Members reach the owner's manuscript row through one "owner or member"
  helper; a co-author's beta-reader shares are theirs and are revoked on
  removal.
- The whole-book PUT the MCP uses becomes per-section changes through the
  direct connection for an Agora book; the MCP repo is unchanged.
- Conversion forces a save first; the owner's other devices switch on next
  open, and unsynced solo edits there become a separate solo book.
- An Agora book is addressed on the device by its Agora id, keeping
  `meta.bookId`.
- From V's answers: "paid" means `subscribed` or `grace`. A Stripe
  subscription taken out during the trial counts as paid; Beuk's free trial
  does not. Viewers pay too.
- A lapsed member (owner included) goes read-only at once and keeps their
  seat. A lapsed owner cannot invite.
- Warnings before any deletion: an email at the moment of removal, leaving, book
  deletion or the owner's account deletion; a notice on the device that blocks
  the book, with the exact count of changes that never reached the circle; the
  owner's account-deletion confirmation names each Agora book and its members.

## Builder check (2026-11-25)

A fresh reviewer read this against the code. Five claims were corrected in
place (owner-scoped reads; picture blobs already hashed; the MCP writes by a
whole-book PUT from its own container; History verified as two whole values;
`engines` is `>=20`). Its questions are answered above as calls, except the
three only V could answer; V answered them the same day (see "V's answers").

## Left to the builder

File layout, module names, the exact Y.Map layout of each setting group,
migration mechanics, debounce timings, the tint's look within the existing
theme tokens, test file organisation.
