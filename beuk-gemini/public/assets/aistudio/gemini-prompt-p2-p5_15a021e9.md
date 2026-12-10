# Prompt for Gemini: four small Beuk features (P2 to P5)

Paste everything below the line into Gemini. It is written to be read cold and does not depend on the scene-cards prompt.

---

You are adding four small, separate features to an existing product called Beuk, a book-writing and typesetting studio. The code is the public repository `github.com/viklahan/beuk`, branch `main`. Every fact below marked "checked" was read from that repository at commit `b1b2eb9d` (9 Dec 2026). If the code you see differs, trust the code and say so.

The four jobs:

| Job | Branch | Size |
|---|---|---|
| A. Snippets | `feat/snippets` | Small |
| B. Outline export and project archive | `feat/outline-export` | Medium |
| C. Desk comfort: typewriter scroll and "pick up where I left off" | `feat/desk-comfort` | Small |
| D. Plot thread detail | `feat/thread-detail` | Small |

Each job is its own branch cut from `main`. No job may depend on another. Do them in the order A, D, C, B.

## 0. How to deliver (read this first)

A previous hand-off failed because the whole studio was rebuilt from scratch and sent back as a new app. That cannot be merged. This time:

- Work on a clone of the real repository.
- Deliver, per job, a **diff against `main`**: the branch, or a `git format-patch` file. If you cannot run git, return only the files you changed or added, each whole, each at its real repository path, grouped by job, with a list. Nothing else.
- Do not create a new project, a new `package.json`, a new build setup, a database folder, or a copy of the studio. Do not add dependencies. Do not reformat files you touch.
- Do not push, merge, or open a pull request. Vik does that from his own machine.
- **Stop once, after Step 1** (one design note covering all four jobs), and wait for Vik's reply before writing feature code.

## 1. How the code is laid out (checked)

- `client/index.html` is the old 1.0 studio, about 11.5 MB. Its **screens are closed to new features**. It still holds the book's data rules, and the new studio lifts those rules out of it at build time (`studio/scripts/extract-studio.mjs` writes `studio/src/generated/closure.js`; never edit generated files). A new **data rule** (what a saved book may contain, how it is cleaned on load) goes into `client/index.html` under a `BEUK:<name>` comment tag. `BEUK:poemmode` and `BEUK:platefit` are examples to copy.
- `studio/` is the 2.0 React studio. **All new screens go here.**
- `src/book/schema.ts` is the zod schema of a saved book. `docs/book-format.md` documents every field. Any new saved field is added to both.
- A new saved field is always **optional and present only when set**, so a book that does not use it saves byte-for-byte as before.
- Interface strings are never typed into code. Their source is `src/i18n/strings/<feature>.json`; `npm run strings` generates the rest. Read `docs/strings.md` first.
- Things that belong to the device and not the book (a display preference, a scroll position) are kept in `localStorage` under a versioned key and never written into the book. `studio/src/editor/deskSpacing.ts` (`beuk.deskSpacing.v1`) is the example to copy.

## 2. Job A: Snippets

**What it is.** A writer keeps short pieces of text they reuse (a recurring oath, a letterhead, a description they paste often) and drops one in at the cursor.

**What exists (checked).** The Notebook: notes stored in the book as `notebook.notes: [{ id, title, body, folder?, secs?, files?, url?, at? }]`. Data side in `studio/src/notebook/notebook.ts`, screen in `studio/src/notebook/NotebookDialog.tsx`. The cleaning rule is 1.0's `nbNormalize` in `client/index.html`. Text is put at the cursor by the helpers in `studio/src/editor/insert.ts`.

**Build this.**
- A note can be marked as a snippet: new optional note field `snippet: true`, stored only when true. Data rule under `BEUK:snippets`.
- In the Notebook: a "Snippet" switch on a note, a filter to show snippets only, and an "Insert at cursor" button that puts the note's body into the open chapter at the caret.
- In the editor toolbar (`studio/src/editor/EditorToolbar.tsx`): a Snippets button that opens a small list of snippets (title and first line), searchable by typing, Enter inserts.
- The insert is one undo step, goes through the existing insert helpers, and is refused with a plain message when no chapter is open or the open section is one Beuk generates itself.
- The snippet's text goes in exactly as the writer saved it. No reformatting.

**Not in this job.** A separate snippet store, AI, variables or placeholders inside a snippet, sharing snippets between books.

**Tests.** Flag survives save and load; absent flag saves as before; insert at start, middle and end of a paragraph; insert is one undo; refusal cases; toolbar list filters and inserts.

## 3. Job D: Plot thread detail

**Why this is not "a Subplot type in the Story Bible".** The Story Bible (called the Covenant on screen) has five entry types: `character`, `place`, `thing`, `group`, `lore` (`BIBLE_TYPES` in `client/index.html`, checked). An unknown type is refiled as `lore` on load, so a sixth type would be silently turned into Lore by any older build. And Beuk already has subplots under another name: **plot threads**. A thread is `{ id, name, colour }` in `outline.threads` (max 30), each section holds a note per thread in `threads: { threadId: note }`, and the Outline's Grid view shows sections against threads and Covenant entries. A second, parallel subplot record would split the writer's planning in two.

**Build this instead.** Make a plot thread a fuller record:
- New optional thread fields: `summary` (max 400 characters, what this thread is about) and `entries` (ids of Covenant entries involved in it, max 30). Data rule under `BEUK:threaddetail`. Each stored only when it holds something. An id that no longer names an entry is dropped on load.
- In the Outline (`studio/src/outline/board.ts`, `OutlineBoard.tsx`): the thread's header opens a small panel to edit name, colour, summary, and pick the Covenant entries involved.
- In the Covenant dialog (`studio/src/covenant/`): an entry shows "Plot threads" it is part of, each a link that opens the Outline Grid at that thread.
- Deleting a Covenant entry removes its id from every thread in the same write. Deleting a thread already removes its notes; keep that.

**Raise in the design note** if you think a true Subplot entry type is still wanted, with how older builds would treat it.

**Tests.** Clean-on-load caps and dropped stale ids; a book without the fields saves as before; entry deletion updates threads; the Covenant entry lists its threads; undo of each edit.

## 4. Job C: Desk comfort

Two device preferences. Neither is ever written into the book.

**C1. Typewriter scroll.** A switch (off by default) that keeps the line being typed at a fixed height in the editor, about 40% from the top, as the writer types or moves the caret with the keyboard. It must not fight a mouse scroll: after the writer scrolls by hand, do nothing until the next keystroke. It must respect the system "reduce motion" setting (jump, do not animate). It applies in the normal desk and in Zen.

**C2. Pick up where I left off.** When a book is opened on this device, open the section the writer last had open, with the caret where it was. Store per book id: section id and a text offset. If the section is gone, open the book as today. If the offset is past the end, put the caret at the end. A switch turns it off. Opening the built-in sample book never records a place.

**What exists (checked).** `studio/src/editor/caretKeeper.ts` and `behaviour.ts` deal with the caret; `studio/src/editor/active.ts` knows the open editor; `studio/src/viewer/place.ts` already remembers a place for the book viewer and is a pattern to read; the settings screen is `studio/src/settings/SettingsDialog.tsx`.

**Not in this job.** A minimap. Smooth-follow animation options. Syncing the place between devices.

**Tests.** Typewriter: caret line position after typing at the top, middle and end of a long chapter; no jump after a manual scroll until a key is pressed; off by default. Resume: place restored; missing section; offset past end; switch off; sample book not recorded; two books keep separate places.

## 5. Job B: Outline export and project archive

**B1. Outline export.** One document of the book's plan, for the writer or an editor.
- Per section, in book order, parts as headings: number and title, status, point of view, tags, word count, synopsis, custom fields, and that section's plot-thread notes.
- Then one page per plot thread: its name and each section's note for it, in order.
- Formats: Markdown and Word (.docx). Use the Word writer the studio already has for its Word export; do not add a library.
- Sections the writer has excluded from the book are listed and marked as excluded, not hidden.
- Lives in the Export window's "Manuscript and other files" group (`studio/src/export/groups.ts`, group id `files`; `ExportModal.tsx`).
- If the scene-cards feature (`sceneCards` on a section) is present in the code by then, list each scene's card under its section. If it is not, do nothing about scenes. Do not depend on that branch.

**B2. Project archive.** One `.zip` the writer can keep as a full copy of their work.
- Contents: the book file exactly as Beuk's own save or backup writes it (find that function and reuse it; do not write a second serializer); the outline as Markdown (B1); the Story Bible in its existing export format (the closure has `BIBLE_FORMAT = "beuk-story-bible"`; reuse that export); Notebook notes as one Markdown file per note; research files as they were uploaded; a `README.txt` listing what is inside and the date.
- The zip is built in the browser with the JSZip the studio already carries.
- Lives in the Export window's "Archive and sharing" group (group id `archive`).
- The book file inside the zip must open in Beuk and produce the same book.

**Raise in the design note.** The Notebook's own text on screen tells the writer notes are "never exported". The archive is the writer's private copy, not a book export, but the wording may now mislead. Propose wording; do not change it without Vik's reply.

**Tests.** Outline: a fixture book with parts, an excluded section, tags, custom fields and two threads produces the expected Markdown exactly; the Word file opens and holds the same text in the same order. Archive: the zip's file list; the book file inside round-trips to an identical book; notes and research files match their sources byte for byte; a book with no bible, no notes and no research still produces a valid archive without empty folders.

## 6. Rules for all four jobs

- **The book never changes because of these features.** EPUB, print PDF, PDF/X, Word export of the manuscript and the reader preview must come out identical before and after each branch, for a book that does not use the new fields. Include one test per branch that proves it.
- Never invent a function, file or string key. If you need one that is not there, say so in the design note.
- Keep what the writer typed. No rule here may alter a section's text except Job A's insert, which adds exactly the snippet.
- Plain words in every interface string. The repository keeps 15 languages. Follow its practice: write the English, add drafts for the other 14, and record them as new unapproved sections in `docs/strings-pending-signoff.md`. Vik signs off every translation himself; never mark one approved. List the English strings in your report.
- Keyboard reachable, with `aria` labels in the pattern the neighbouring controls use.
- No `TODO`, no placeholder, no commented-out code.
- Every test asserts a specific value. No test that only checks "did not throw".
- Small commits, each leaving the tests green.

Run before you report, on each branch: `npm run strings`, `npm test` at the repository root, then in `studio/`: `npm run typecheck` and `npm test`. Report the real pass and fail counts per branch. If you could not run something, write "not run" and why. Do not write "should pass".

## 7. Steps

**Step 1. One design note for all four jobs. Then stop.** At most half a page per job, no code:
- every file you will change or add;
- for each new saved field, its name, where its cleaning rule goes, and what an older build does with it;
- Job A: whether a note's body is plain text or carries markup, and how it will be inserted;
- Job C: the function where you will hook the scroll, and where the place is read on open;
- Job B: the name of the existing save or backup function and the existing Story Bible export you will reuse;
- anything above that the code contradicts;
- open questions for Vik, each answerable in one line.

**Steps 2 to 5.** Jobs A, D, C, B, one branch each, tests in the same branch.

**Step 6. Report**, per branch: files changed; test counts as run; anything left undone; anything you were unsure of. Mark each statement as one of: seen in the code, worked out from the code, or a guess to be checked.
