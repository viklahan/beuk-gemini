# Work Order — Poem Mode for the Beuk Writer Desk

**Origin:** Feature request from Myra (age 10) via Vik, 2026-11-24. Reference screenshot: `poemmode.png` (single centered block, enlarged type, generous line spacing, thin rule down the left of the block).
**Design reference:** mockup canvas "Poem Mode — Writer Desk" (three boards: writer desk with working P toggle and alignment switch; starter template; phone-reader EPUB preview). Quiet Shelf design language.
**Decisions (Vik, 2026-11-24):** ship both alignments with **fully-centered as default**; v1 covers **editor + EPUB/print export** (not editor-only); keep it light — no rhyme/syllable tooling.
**Target:** `viklahan/beuk` — run this in a session with the repo attached; map the requirements below onto the actual writer-desk and export code rather than inventing parallel structures.

## 1. Data model

- Chapter-level flag, not a new document type: `mode: "prose" | "verse"` (default `"prose"`), plus `verseAlign: "center" | "left"` (default `"center"`).
- Non-destructive both ways: toggling Poem Mode off and on never rewrites the text. The stored text is the source of truth; the flag only changes interpretation (line = line, blank line = stanza break) and presentation.
- Persist wherever chapter metadata already lives; migrations: additive field only, absent = prose.

## 2. Editor UX (writer desk)

- **P button** in the writer toolbar: set in the display serif (italic P), `aria-pressed`, tooltip "Poem Mode". Active state uses the ember accent (wash fill + ember border), matching the mockup.
- When on, a quiet settings strip appears: `POEM MODE` label (mono, letterspaced) + a two-segment alignment control (Centered / Left). Nothing else in v1.
- Typing model: **Enter = new line, blank line = new stanza.** No first-line indents, no justification, no autocorrect of her line breaks.
- Layout: narrow measure (~45ch, capped by the existing `--measure-script` 62ch), type bumped to ~21px (vs 19px prose), line gap ~1.4× prose, stanza gap roughly double the line gap. Thin rule down the left of the poem block (the oxblood index-card rule at reduced opacity), per the screenshot.
- Alignment semantics: **Centered** = every line individually centered (default, Myra's layout). **Left** = classic typesetting: lines left-aligned, the block as a whole centered on the page (fit-content width, auto margins).
- **Starter template** when a chapter is created in (or switched to) Poem Mode while empty: ghost title "Name your poem" + three ghost lines teaching the typing model ("Write your first line here… / …press Enter for the next one… / …and a blank line starts a new stanza."). Ghost text never exports and vanishes on first keystroke. Microcopy stays in the Quiet Shelf voice — warm, second person, no exclamation marks.

## 3. EPUB export

- Verse chapters export as real structure, never `<br>` chains and never one centered prose paragraph:
  - stanza: `<div class="stanza">`, line: `<p class="line">`. Lines as `<p>` so screen readers pause per line.
  - Left alignment: hanging indent for wrapped lines — `padding-left: 1.5em; text-indent: -1.5em;` — so a long line that wraps on a phone still reads as one poem line.
  - Centered alignment: `text-align: center`, no hanging indent (centered wrap is the accepted behavior); still line-per-`<p>`.
  - `break-inside: avoid` on stanzas (best effort), no justification, no first-line indents.
- Must pass EPUBCheck clean (current validator the pipeline uses; no new warnings introduced).
- Print-PDF / PDF-X path gets the same treatment; widows/orphans best effort via the stanza break rule.

## 4. Out of scope (v1)

Rhyme or syllable helpers, per-line indentation/shape (concrete poetry), per-poem fonts, drop caps, images in poems. If a poem chapter is empty, exports skip the ghost template.

## 5. Acceptance criteria

1. P toggle flips a chapter prose ↔ verse with zero text mutation (diff the stored text before/after a double toggle: identical).
2. Both alignments render in the editor per §2 and export per §3; default is centered.
3. A verse chapter with a line long enough to wrap at ~390px shows a hanging indent in the left-aligned EPUB rendering.
4. EPUBCheck passes on a book containing prose + verse chapters (both alignments).
5. Starter template appears only for empty poem chapters, never exports, and disappears on first input.
6. Keyboard-only: the P button and alignment control are reachable and operable; `aria-pressed` reflects state.
7. Manuscript insights/word counts still count poem text correctly.

## 6. Notes

- No pricing, billing, or launch-announcement implications; standing rule: nothing about this ships to public marketing before the usual gates.
- Credit where due: this one goes in the changelog as requested by a reader aged ten.
