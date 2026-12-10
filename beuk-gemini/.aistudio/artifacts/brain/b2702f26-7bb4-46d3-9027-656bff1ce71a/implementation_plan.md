# Scene Cards Implementation Plan

Give every scene inside a Beuk chapter its own optional planning card — working title, synopsis, status, point of view, and tags — editable from the Outline board and directly from the editor's scene-break bar, while keeping all planning metadata strictly out of every exported book and reader surface.

## User Review & Critical Decisions

All key product and workflow choices were confirmed before drafting this plan:

- **Scene-bar editing experience**: Clicking **Scene card** on a scene break in the editor opens a compact modal dialog matching the existing Scene Picture picker pattern.
- **Editor Undo/Redo fidelity**: Because chapter prose and section metadata live in separate Yjs documents in Studio 2.0, scene-card remaps triggered by typing or deleting a scene break will attach exact pre-edit and post-edit card snapshots to the editor's UndoManager stack so Undo restores the original cards (including un-merging combined synopses) and Redo reapplies them.
- **Shared tag registry and Outline search**: Scene-card tags participate fully in the book's shared tag list (normalization, colour assignment, tag usage counts, Tag Manager deletion with Undo) and Outline text search matches scene-card titles, synopses, POVs, and tags alongside chapter fields.
- **Workspace & branch workflow**: All changes will be built live in this workspace and committed in small, green-tested steps on branch `feat/scene-cards` (without pushing, merging, or opening a PR).

> [!IMPORTANT]
> **Two-Document Architecture Finding (Editor Text Writes vs. Spec Section 5.5)**
> In Studio 2.0 (model v3), a chapter's body prose lives in its own per-chapter body `Y.Doc` (`Y.XmlFragment`) edited live by TipTap and `y-tiptap`'s `Collaboration` plugin, whereas section planning metadata (`synopsis`, `status`, `scenes`, and now `sceneCards`) lives on the shared spine `Y.Doc`. There is no single text-write helper where prose and section metadata share one Yjs transaction.
>
> **Planned resolution**: The editor host observes local prose transactions on the active chapter's TipTap instance (ignoring remote Yjs sync transactions). Whenever a local edit changes the chapter's scene-break count and the section holds `sceneCards`, the pure break-remap rule computes the updated array and writes it to the spine section map while pairing `{ before, after }` card snapshots with the active body `Y.UndoManager` stack item. Undo and Redo restore the exact card state cleanly across both documents.

> [!NOTE]
> **Confirmed Scene-Picture Drift (`scenes[].at`)**
> Codebase inspection confirms that scene-picture indices (`scenes[].at`) are currently updated only during chapter split and chapter merge operations — never when a scene break is typed or deleted in the editor — so scene pictures do drift on in-editor break edits. Per specification, this branch will **report** that finding and leave scene-picture remapping untouched so the diff stays focused on Scene Cards.

---

## 1. Overview & Core Concept

Writers working on multi-scene chapters need a way to plan, track, and filter individual scenes without polluting the manuscript text or breaking existing single-scene chapters.

- **Optional per-scene planning record**: Each section may hold an optional `sceneCards` array keyed by 0-based scene index (`at: 0` is the opening scene before the first break; `at: 1` follows the first break, and so on).
- **Fields and limits**:
  - `at`: non-negative integer scene index (unique per section; array sorted ascending by `at`).
  - `title`: optional working scene name (max 120 characters, never printed).
  - `synopsis`: optional scene notes (max 4,000 characters).
  - `status`: optional progress stage reusing the existing four outline statuses (`todo`, `draft`, `revised`, `final`).
  - `pov`: optional point-of-view character (max 80 characters; empty means "same as chapter").
  - `tags`: optional list of tags using the exact same cleaning, case-insensitive deduplication, 40-character tag cap, and 30-tag-per-card cap as chapter tags.
- **Zero-noise storage**: Empty cards are dropped automatically, and `sceneCards` is omitted from the section when no card has content. Books saved before this feature load identically, and books without `sceneCards` export byte-identically.
- **Strict planning-only isolation**: `sceneCards` never appear in EPUB, print PDF, PDF/X, Word, submission manuscript, ACX script, reader preview, or Read Aloud output.
- **Non-destructive orphan retention**: If a book arrives or is edited such that a card's `at` exceeds the chapter's current scene count (for example, from an older external edit or sync merge), the card is **kept** rather than silently discarded and surfaced in the Outline board so the writer can move or delete it deliberately.

---

## 2. User Experience & Visual Design

All UI surfaces belong exclusively to the 2.0 Studio (1.0 screens remain closed) and follow Beuk's Paper & Candlelight aesthetic tokens, logical CSS properties for full RTL support, and accessible keyboard/ARIA conventions.

### A. Outline Board — Cards & List Views

- **Scene expansion control**: On any non-part section with more than 1 scene (or any section holding orphaned scene cards), a subtle inline toggle (**Scenes (N)** / **Open scenes**) sits in the card footer (Cards view) or row metadata (List view) with `aria-expanded` state and local-only expansion state (never written to the book).
- **Cards view scene drawer**:
  - Expanding a section reveals compact, indented sub-cards directly beneath the chapter card — one per scene (`Scene 1`, `Scene 2`, …) showing the scene number, live scene word count, editable working title, status picker, POV input (placeholder hinting "Same as chapter"), auto-growing synopsis field, and tag chips with inline tag adder/remover sharing the book's tag autocomplete and colours.
  - Visual hierarchy keeps scene cards quieter than chapter cards (subtle paper inset surface, lighter border, compact spacing) so chapter rhythm stays scannable.
- **List view scene sub-rows**:
  - Expanding a chapter row inserts indented scene rows directly under the chapter row with aligned inline fields (scene label + word count, title, status, POV, synopsis, tags) matching the List view's calm tabular density.
- **"Cards without a scene" recovery strip**:
  - Whenever a section has cards whose `at >= sceneCount`, an unmistakable soft-amber callout strip appears inside its expanded scene area (and badges the toggle if collapsed). Each orphaned card shows its saved title/synopsis preview alongside two explicit controls: **Move to scene…** (dropdown of valid scenes `1..sceneCount`, merging synopses if target already has a card or overwriting cleanly per clear prompt) and **Delete card**.
- **Grid view**: Left unchanged as specified.
- **Unified filtering & search**:
  - Status and tag filters match a chapter if the chapter **or any of its scene cards** matches the active criteria (a tag filter requiring multiple tags checks chapter + scene card tags consistently; matching scene cards receive a subtle highlight when expanded).
  - The Outline search bar matches scene-card titles, synopses, POVs, and tags alongside chapter fields, and automatically reveals a subtle match indicator on collapsed chapters whose match lives inside a scene card.
  - Tag usage counts in the Tag Manager count sections/cards using each tag, and deleting a tag removes it from both chapter tags and scene-card tags in a single undoable operation.

### B. Editor — Scene Bar & Compact Modal Dialog

- **Scene bar trigger**: When the writer places the caret on a scene break (`***` / ornament), the existing floating Scene Bar displays a **Scene card** button beside the Scene Picture controls. It targets the scene starting immediately after that break (`breakIndex + 1`). If that scene already has a saved card, the button shows a subtle filled dot or card title cue so the writer knows planning notes exist there.
- **Compact modal dialog**: Clicking **Scene card** opens a focused modal matching the Scene Picture picker's chrome, keyboard trap, Escape-to-close, and Paper & Candlelight tokens.
  - Header identifies the scene (e.g., **Scene 2 — Chapter Title** + scene word count).
  - Editable fields: working title, status selector, POV field, synopsis textarea, and shared tag chips/picker.
  - Footer actions: **Clear card** (when content exists) and **Done** (commits clean normalized card to the section; empty card is dropped cleanly).
  - Scene 0 (before the first break) remains edited from the Outline board only, keeping the editor uncluttered when writing at the top of a chapter.

### C. Plain-Language Localization (15 Languages)

- Every new UI label, placeholder, ARIA description, and toast uses plain writer-facing language added through a dedicated strings source bundle compiled across all 15 supported languages via the standard strings build step.
- All 15 languages are appended as a new **unapproved** section in the strings pending sign-off log for Vik's review, without marking any draft approved.

---

## 3. Key Product Decisions & Trade-Offs

1. **Dedicated `sceneCards` field (never reusing `Section.scenes`)**:
   - `Section.scenes` stores scene *pictures* indexed by break number and strips entries lacking an `imageId`. Keeping `sceneCards` as a sibling optional array indexed by 0-based scene number prevents data loss, avoids picture-picker regressions, and keeps schema semantics crisp.
2. **Single-source pure rules in the lifted book closure**:
   - Normalization (`normalizeSceneCards`), break remapping (`remapSceneCards`), scene splitting/word-counting (`olSceneSplits`), and planning-field mutations live together in one pure `BEUK:scenecards` module lifted into Studio 2.0 via the closure extractor — matching Beuk's One Source rule so validation, Outline edits, chapter split/merge, and editor remaps all share identical behavior.
3. **Pure Longest-Common-Prefix / Suffix Break Remap Algorithm**:
   - Given `(oldText, newText, oldCards)`:
     - If `oldCards` is empty or the scene-break count is unchanged, return `oldCards` untouched.
     - Split both texts into scene-break line offsets and compute the longest common prefix and suffix of lines/blocks around the edit region to determine the exact affected break range `[firstChangedBreak .. oldEndBreak]` vs. `[firstChangedBreak .. newEndBreak]` and net break delta `Δ = newBreaks - oldBreaks`.
     - **Break inserted (`Δ > 0`)**: The split scene keeps its card on the first half (`at = firstChangedBreak`); all cards with `at > firstChangedBreak` shift forward by `+Δ`.
     - **Break deleted (`Δ < 0`)**: Cards strictly after the deleted range shift backward by `Δ`. For adjacent scenes merged across a removed break (`k` and `k + 1`..`k - Δ`), if only one side has a card it survives at `k`; if both sides have cards, scene `k`'s title, status, POV, and tags are preserved (filling blank fields from the merged card only if needed? No — per spec: keep `k`'s fields and join non-empty synopses with `\n\n`, enforcing the 4,000-char synopsis limit).
     - **Out-of-range cards**: Cards that were already beyond the old scene count remain beyond the new scene count (or retain their safe out-of-range status without being deleted).
4. **Chapter Split & Merge Exact Index Math**:
   - **Split**: When a chapter is split into `chapter 1` (with `m` breaks → `m + 1` scenes) and `chapter 2`:
     - If the split occurs right at a scene break (the break itself separates the two chapters, so `chapter 1` has `m` breaks before the cut and `chapter 2` begins at original scene `m + 1`), cards with `at <= m` stay on `chapter 1` and cards with `at > m` move to `chapter 2` with `at - (m + 1)`.
     - If the split occurs mid-scene inside scene `k` (`k = breaks in part1`), scene `k`'s card stays on the first half (`chapter 1`), and original scenes `k + 1..` move to `chapter 2` with `at` reduced so they remain aligned with their exact scenes in `chapter 2` (accounting for whether the cut consumed a break or split mid-scene).
   - **Merge**: When `chapter A` and `chapter B` merge (inserting a `***` break between non-empty bodies), `chapter B`'s cards are appended to `chapter A`'s with `at` shifted by `A`'s scene count (`chopBreaks(A) + 1` when `A` has body text, or `0` when `A` is empty).
   - **Undo of split/merge**: Both chapter-operation snapshots preserve `sceneCards` verbatim so Undo restores every card to its original chapter and index.
5. **Step-by-step delivery on `feat/scene-cards`**:
   - **Step 2**: Schema, pure `BEUK:scenecards` normalization & remap rules, split/merge + Undo, paired editor Undo/Redo bridge, book format documentation, and comprehensive unit + export-isolation tests (committed).
   - **Step 3**: 15-language strings bundle + sign-off log, Outline Cards & List scene drawers, orphaned-card recovery, shared tag registry + Tag Manager delete + Outline search, and Outline unit/UI tests (committed).
   - **Step 4**: Editor SceneBar **Scene card** button & compact modal dialog + component tests (committed).
   - **Step 5**: Full verification suite (`strings --check`, root tests, Studio build/typecheck/tests, lint, live server check) and complete truthful report.

---

## 4. Technical Architecture & Data Strategy

### System Data Flow

```
┌─────────────────────────────────────────────────────────────────────────┐
│                          Book Yjs State (Model v3)                      │
│                                                                         │
│   ┌───────────────────────────────┐   ┌──────────────────────────────┐  │
│   │          Spine Y.Doc          │   │     Per-Chapter Body Y.Doc   │  │
│   │  • outline (tags, filters…)   │   │  • Y.XmlFragment (prose +    │  │
│   │  • sectionMap.sceneCards[]    │   │    scene-break blocks)       │  │
│   │  • sectionMap.scenes[] (pics) │   │  • Y.UndoManager             │  │
│   └──────────────┬────────────────┘   └──────────────┬───────────────┘  │
└──────────────────┼───────────────────────────────────┼──────────────────┘
                   │                                   │
                   ▼                                   ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                    Shared Book Rules Closure (BEUK:scenecards)          │
│                                                                         │
│  • normalizeSceneCards  (caps, clean tags, dedup by at, sort, keep OOR) │
│  • remapSceneCards      (pure LCP/LCS break-delta remap & merge)        │
│  • olSceneSplits        (slice text into scenes + per-scene word count) │
│  • olMatches / olNormalize / olDeleteTag / olSectionFields / olBookSet  │
│  • chopSplitPlan / chopMergePlan (transfer & shift sceneCards + Undo)   │
└──────┬───────────────────────────┬───────────────────────────┬──────────┘
       │                           │                           │
       ▼                           ▼                           ▼
┌──────────────────┐    ┌─────────────────────┐    ┌──────────────────────┐
│  Outline Board   │    │  Editor Remap &     │    │  Editor Scene Bar    │
│  (Cards & List)  │    │  Undo/Redo Bridge   │    │  & Compact Modal     │
│                  │    │                     │    │                      │
│ • Expand scenes  │    │ • Local tx watcher  │    │ • Caret on break i   │
│ • Inline edit    │    │ • Break count diff  │    │   → edits scene i+1  │
│ • Orphan strip   │    │ • Writes spine map  │    │ • Shared tag picker  │
│ • Unified filter │    │ • Pairs {pre,post}  │    │ • Clear / Done       │
│   & search       │    │   with UndoManager  │    │                      │
└──────────────────┘    └─────────────────────┘    └──────────────────────┘
                                   │
                                   ▼
┌─────────────────────────────────────────────────────────────────────────┐
│                       Export & Reader Isolation                         │
│  EPUB • Print PDF • PDF/X • DOCX • Manuscript • ACX • Preview • Aloud   │
│         (never read sceneCards — byte-for-byte identical output)        │
└─────────────────────────────────────────────────────────────────────────┘
```

### Data Model & Normalization Rules

- **Schema definition**: Optional `sceneCards` array on `Section`, validated with strict limits (`title` ≤ 120 chars, `synopsis` ≤ 4,000 chars, `pov` ≤ 80 chars, `status` ∈ `OL_STATUSES`, `tags` ≤ 30 items of ≤ 40 chars each, `at` non-negative integer).
- **Load-time cleanup**: Runs inside section normalization: trims and clamps strings, cleans and deduplicates tags with `olCleanTag`/`olTagKey`, drops cards with no non-empty fields, deduplicates by `at` (first or merged deterministically, sorted ascending by `at`), deletes `sceneCards` key when empty, and preserves out-of-range cards intact.
- **Write-through planning keys**: `sceneCards` is included in the outline planning keys carried on write so Outline edits, SceneBar modal saves, and Tag Manager deletes serialize cleanly into the spine `Y.Doc` in a single transaction.

### Verification Strategy

1. **Normalization & backward compatibility tests**: Field caps, empty-card pruning, duplicate `at` handling, out-of-range retention, old books without `sceneCards` loading and exporting byte-identically.
2. **Remap test matrix**: Pure unit tests covering break insert mid-scene, break insert before/after existing cards, break deletion merging two cards (keeping `k`'s fields and joining synopses with `\n\n`), break deletion where only one side has a card, multi-break paste/delete, unchanged break count (no-op), and out-of-range cards.
3. **Split, merge & Undo tests**: Splitting before/at/after scenes, merging two chapters with cards, verifying Undo restores exact original `sceneCards`, and verifying editor Undo/Redo restores exact pre-edit cards across the two-doc bridge.
4. **Export isolation tests**: Generating EPUB and print/HTML outputs for identical books with and without rich `sceneCards` and asserting byte-for-byte equality.
5. **UI & localization checks**: Component tests for Outline Cards/List expansion, inline edits, orphan move/delete, filter/search matching, Tag Manager delete, and SceneBar modal editing; full `strings --check`, root test suite, Studio build + typecheck + test suite, and live server health check.
