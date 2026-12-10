# Prompt for Gemini: Scene cards in Beuk (P1)

Paste everything below the line into Gemini. It is written to be read cold.

---

You are adding one feature, **scene cards**, to an existing product called Beuk. Beuk is a book-writing and typesetting studio. The code is the public repository `github.com/viklahan/beuk`, branch `main`. Every fact below marked "checked" was read from that repository at commit `b1b2eb9d` (9 Dec 2026). If the code you see differs, trust the code and say so in your report.

## 0. How to deliver (read this first)

A previous hand-off failed because the whole studio was rebuilt from scratch and sent back as a new app. That cannot be merged. This time:

- Work on a clone of the real repository, on a new branch `feat/scene-cards` cut from `main`.
- Deliver a **diff against `main`**: either the branch, or a `git format-patch` file. If you cannot run git, return only the files you changed or added, each whole, each at its real repository path, with a list of them. Nothing else.
- Do not create a new project, a new `package.json`, a new build setup, a database folder, or a copy of the studio. Do not add dependencies. Do not reformat files you touch.
- Do not push, merge, or open a pull request. Vik does that from his own machine.
- **Stop after Step 1** (the design note) and wait for Vik's reply before writing feature code.

## 1. What the feature is

A chapter in Beuk is one "section". A writer divides a chapter into scenes with scene breaks (`***` and similar). Today the planning fields (synopsis, status, point of view, tags) exist only for the whole section. The writer cannot plan scene by scene.

Scene cards give each scene inside a section its own small record:

| Field | Rule |
|---|---|
| `title` | Optional. The writer's working name for the scene. Never printed. Max 120 characters. |
| `synopsis` | Optional. What happens. Max 4,000 characters (same cap as the section synopsis). |
| `status` | Optional. One of the section statuses already in the code: `todo`, `draft`, `revised`, `final`. |
| `pov` | Optional. Max 80 characters. Empty means "same as the section". |
| `tags` | Optional. Same cleaning and same cap as section tags. This is the scene's "label". |

Scene cards are **planning data only**. They never appear in the book. EPUB, print PDF, PDF/X, Word export, the reader preview and the read-aloud text must come out byte-for-byte the same with and without scene cards.

## 2. How the code is laid out (checked)

- `client/index.html` is the old 1.0 studio, about 11.5 MB. Its **screens are closed to new features**. But it still holds the book's data rules, and the new studio lifts those rules out of it at build time (`studio/scripts/extract-studio.mjs` writes `studio/src/generated/closure.js`; never edit generated files). New data rules do go into `client/index.html`, each under a `BEUK:<name>` comment tag. `BEUK:poemmode` and `BEUK:platefit` are examples to copy.
- `studio/` is the 2.0 React studio. **All new screens go here.**
- `src/book/schema.ts` is the zod schema of a saved book. `docs/book-format.md` documents every field.
- Interface strings are never typed into code. Their source is `src/i18n/strings/<feature>.json`; `npm run strings` generates the rest. Read `docs/strings.md` before adding one.

The pieces you will touch or copy from:

| What | Where |
|---|---|
| Section schema, including `scenes` and the outline fields | `src/book/schema.ts`, `const Section` |
| Rule that cleans a section on load | `normalizeSection` in `client/index.html` |
| Rule that cleans outline fields (the caps above come from here) | `olSectionFields` in `client/index.html` |
| How scenes are counted | `olScenes` in `client/index.html`: the section text is cut at blank lines, and a block matching `SCENE_BREAK_BLOCK_RE` is a break. Scenes = breaks + 1. Auto-generated sections and parts have 0. |
| Chapter split and merge, which already carry scene pictures across | `chopSplitPlan` and `chopMergePlan` in `client/index.html` (look for `sc1`, `sc2`); studio side in `studio/src/chapters/chop.ts` |
| Outline board (Cards, List, Grid views; filters) | `studio/src/outline/board.ts`, `studio/src/outline/OutlineBoard.tsx`, `studio/src/styles/outline.css` |
| Scene bar shown when the caret is on a break | `studio/src/pictures/SceneBar.tsx`, `studio/src/pictures/scene.ts` |
| History snapshots | `studio/src/history/history.ts` |
| Tests to extend | `studio/test/outline.test.ts`, `outline-ui.test.tsx`, `chop.test.ts`, `chop-ui.test.tsx`; server tests in `tests/` |

## 3. Two traps (checked)

**Trap 1. Do not put scene cards in the existing `scenes` array.** `Section.scenes` holds scene *pictures*: `{ at, imageId, name, caption, alt }`. `normalizeScenes` throws away any entry that has no `imageId`, so a card without a picture would vanish on the next load. Also, `at` there counts *breaks* (the picture stands at a break), while a card describes a *scene* (the text between breaks). Use a new field.

**Trap 2. Scenes have no ids. They are known only by position.** If the writer adds or deletes a scene break, every later scene's number changes. A card must follow its scene, not its number. This is the hard part of the job; section 5 says what is required.

## 4. Data design (the starting design; raise objections in the Step 1 note, do not change it on your own)

Add one optional field to a section:

```
sceneCards: [ { at: number, title?, synopsis?, status?, pov?, tags? } ]
```

- `at` is the scene's index in the section: 0 is the text before the first break, 1 is the text after it, and so on.
- Present only when at least one card has content. A card with no content is not stored. One card per `at`. Sorted by `at`.
- Cleaned on load by a new rule in `client/index.html` under the tag `BEUK:scenecards`, called from `normalizeSection`. Reuse the existing tag-cleaning and status list; do not write second copies.
- A card whose `at` is beyond the section's last scene is **kept**, not dropped. The outline shows it under "cards without a scene" so the writer can move or delete it. Never delete a writer's words silently.
- Add the field to `src/book/schema.ts` and to the section row in `docs/book-format.md`.
- A book saved before this feature must load exactly as it did. A book with scene cards opened by an older build must not break (the older build will drop the field; say so in the docs line).

## 5. Keeping cards on their scenes

Required behaviour:

1. **Chapter split.** Cards before the cut stay; cards after it move to the new chapter with `at` reduced. Same pattern as `sc1` / `sc2`.
2. **Chapter merge.** The second chapter's cards are appended with `at` increased by the first chapter's scene count.
3. **Undo of split or merge** restores the cards exactly.
4. **A break typed or deleted in the editor.** Write one pure function, in `client/index.html` under `BEUK:scenecards`, that takes the old text, the new text and the old cards and returns the new cards:
   - Find the changed region (longest common prefix and suffix of the two texts).
   - Scenes wholly before it keep their cards. Scenes wholly after it shift by the change in break count.
   - A break added inside scene k: the card stays on the first half; later cards shift up by one.
   - A break removed between scenes k and k+1: the joined scene keeps k's card. If k had none, it takes k+1's. If both had one, keep k's fields and join the two synopses with a blank line.
   - Break count unchanged: return the cards untouched.
5. Call that function at the single place where the studio writes a section's text into the document, in the same write, so undo takes both back together.

Out of scope, but **report it**: scene pictures (`scenes[].at`) look as if they have the same drift when a break is typed or deleted in the editor. Check whether that is true and say what you found. Do not fix it in this branch.

## 6. Screens (2.0 studio only)

**Outline board**
- Cards view: a section card with more than one scene gets an "open scenes" control. Opened, it shows one small card per scene: scene number, title, synopsis, status, POV, tags, and the scene's word count. All editable in place, same controls as the section card.
- List view: the same, as indented rows under the section.
- Grid view: no change in this branch.
- Filters by status and tags keep working on sections as today. A section also matches when one of its scene cards matches.
- The existing keyboard moves and the `aria` labels pattern on section cards apply to scene cards.

**Scene bar (in the editor)**
- When the caret is on a scene break, the bar that today offers the scene picture also offers "Scene card" for the scene that starts after that break. For scene 0, the entry is on the outline only.

**Not in this branch:** Aris or any AI use of the cards, export of cards, the MCP tools, the 1.0 screens, a drag-to-reorder of scenes.

## 7. Tests (required, in the same branch)

- The clean-on-load rule: caps, bad status dropped, duplicate `at`, empty card dropped, out-of-range card kept.
- The remap function, as a table of cases: break added at start, middle, end; break removed with a card on neither side, one side, both sides; several breaks changed in one paste; no break change; empty text.
- Split, merge, and their undo carry cards correctly.
- A book with no `sceneCards` saves byte-identical to before.
- EPUB and print output of one fixture book is identical with and without scene cards.
- Outline: open scenes, edit each field, filter matches through a scene card.
- Every test asserts a specific value. No test that only checks "did not throw".

Run before you report: `npm run strings`, `npm test` at the repository root, then in `studio/`: `npm run typecheck` and `npm test`. Report the real pass and fail counts. If you could not run something, say "not run" and why. Do not write "should pass".

## 8. Steps

**Step 1. Design note. Then stop.** One page, no code:
- the exact place in the studio where section text is written to the document (file and function), which is where the remap will be called;
- every file you will change or add;
- anything in sections 3 to 6 that the code contradicts;
- what you found about scene-picture drift;
- open questions for Vik, each answerable in one line.

**Step 2.** Data: schema, clean-on-load rule, remap function, split and merge, docs, tests for all of them.

**Step 3.** Outline screens and strings, with tests.

**Step 4.** Scene bar entry, with tests.

**Step 5. Report.** List of files changed; test counts as run; anything left undone; anything you were unsure of. Mark each statement as one of: seen in the code, worked out from the code, or a guess to be checked.

## 9. House rules

- Never invent a function, file or string key. If you need one that is not there, say so in the design note.
- Keep what the writer typed. No rule in this feature may change a section's text.
- Plain words in every interface string. The repository keeps 15 languages. Follow its practice: write the English, add drafts for the other 14, and record all of them as a new unapproved section in `docs/strings-pending-signoff.md`. Vik signs off every translation himself; never mark one as approved. List the English strings in your report.
- No `TODO`, no placeholder, no commented-out code in what you deliver.
- Small commits, one per step, each leaving the tests green.
