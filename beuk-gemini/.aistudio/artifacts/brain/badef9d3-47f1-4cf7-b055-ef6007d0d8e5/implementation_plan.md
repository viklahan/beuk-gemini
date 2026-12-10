# Pre-Publication Preflight & Prose Craft Inspector

A dedicated, strictly local-first **Preflight** tab in Beuk Studio that runs an instant, deterministic manuscript-wide diagnostic pass before export—auditing open editorial revisions and comments, Covenant name-spelling drift, prose craft and rhythm, and typesetting/markup readiness with one-click jump-to-fix.

## User Review & Critical Decisions

> [!IMPORTANT]
> Since the clarifying questions were skipped, this plan proceeds with the recommended flagship configuration below. Let me know if you want to adjust any of these choices before we build.

- **Recommended Scope (Selected)**: **Pre-Publication Preflight & Prose Craft Inspector** — unifies Editorial Revisions, Covenant, Prose Craft, and Typesetting readiness into one comprehensive pre-export audit.
- **Workspace Placement (Selected)**: Dedicated **Preflight** center tab (alongside Write, Style, Outline, and Workshop), giving full-width room for diagnostics while keeping the chapter spine and live reader preview accessible for rapid fix-and-verify passes.
- **Engine Posture (Selected)**: **100% local-first and deterministic** — zero external API calls, instant offline scanning, Yjs-persisted dismissals and author watchlist, unified tooltips, and native localization across all 15 interface languages.
- **Non-Blocking Philosophy**: Preflight acts as a calm editorial compass rather than an export gate; authors can dismiss intentional style choices per book and export whenever they choose.

---

## 1. Overview & Core Concept

### What It Does
Preflight scans the entire open manuscript in memory and organizes findings into four editorial pillars:

1. **Editorial Queue (Revisions & Comments)**: Aggregates every unaccepted suggestion and open inline comment across all chapters—grouped by severity and category (*Continuity*, *Fact-check*, *Plot*, *Prose*, *General*)—so nothing gets left behind before publishing.
2. **Continuity & Covenant Drift**: Cross-checks manuscript prose against your **Covenant** Story Bible entries and aliases to catch near-miss proper-noun typos (1–2 character spelling drifts like *"Vanse"* vs. *"Vance"*), capitalization inconsistencies, orphaned scene cards, and blank/stub chapters marked for export.
3. **Prose Craft & Rhythm**: Detects tight proximity word echoes, consecutive repeated sentence openers, unusually dense paragraphs (> 220 words), crutch/filter word clusters, unbalanced quotation marks, and matches against an **Author Custom Watchlist** (so you can police your own recurring phrases or sensory clichés).
4. **Typesetting, Markup & Accessibility**: Audits broken or orphaned footnote references (`[^n]` / `[^n]:`), unclosed document-frame containers (`:::`), malformed links, missing image alt text or missing library picture IDs, stray double spaces / uncurled straight quotes, and missing book metadata (Title, Author, Description).

### Target Audience & Key Value
Built for novelists, series authors, and indie publishers preparing a manuscript for EPUB, print PDF, or Word export. Instead of juggling external checkers and manually hunting through dozens of chapters, authors get one calm, book-aware preflight checklist where every finding jumps straight to the exact highlighted passage on the writing desk.

---

## 2. User Experience & Visual Design

### Key User Flows
1. **Launch & Instant Audit**: Click the **Preflight** tab in the center tab strip. The studio immediately runs the deterministic scan across all arrived chapters and renders a quiet readiness summary bar alongside categorized findings.
2. **Triage by Severity or Pillar**: Filter findings by severity (**Attention** / **Advisory** / **Polish**), by pillar (**Editorial**, **Continuity**, **Craft**, **Typesetting**), by specific chapter, or via live search.
3. **One-Click Jump-to-Fix**:
   - Clicking **Jump to passage** on any text finding switches to the **Write** tab, selects that chapter, scrolls straight to the exact offset, and highlights the flagged span in the editor.
   - Clicking an **Editorial Queue** item opens the chapter with **Split View** focused directly on that suggestion or comment card.
   - Clicking a **Covenant Drift** item offers both **Jump to passage** and **Open in Covenant** (to verify the canonical spelling or add an alias).
   - Clicking a **Book Metadata** finding opens **Project Settings** directly.
4. **Mechanical Quick-Fix & Watchlist**:
   - For safe, mechanical chapter issues (e.g., double spaces or stray straight quotes), a **Fix in chapter** action cleans that chapter in a single undoable transaction.
   - Expand the **Watchlist** strip to add custom words or phrases (comma-separated) that Preflight flags across the whole manuscript.
5. **Dismiss Intentional Choices**: Any finding can be dismissed for the current book with one click (and reviewed or restored anytime via a quiet **Dismissed (N)** toggle).

### Visual Identity & Theme
- **Aesthetic Direction**: Warm monograph editorial desk—matching Beuk Studio’s Outline and Workshop tabs (`max-width: 1120px`, container-query responsive layout, calm whitespace, zero pill bloat or noisy badges).
- **Color Palette & Tokens**: Strictly studio CSS tokens (`--panel`, `--panel-2`, `--panel-3`, `--ink`, `--ink-2`, `--muted`, `--line`, `--line-2`, `--accent`, `--accent-soft`, `--good`, `--gold`, `--gold-ink`, `--bad`) with `color-mix()` tints so both **Paper** (light) and **Candlelight** (dark) themes look native and crisp.
- **Typography & Hierarchy**:
  - Room title & chapter group headers in **EB Garamond** (`24px` display heading, `17px` excerpt quotes with highlighted match spans).
  - Compact tabular-numeral counts (`font-variant-numeric: tabular-nums`) in the readiness strip and pillar tabs.
  - Strictly logical CSS properties (`inline-start`, `block-end`, etc.) so Arabic RTL layout mirrors automatically.
- **Interactive Feedback & Motion**:
  - Clean empty/passing state ("Manuscript ready for press") with subtle check iconography when all active items are resolved.
  - Smooth ≤150ms hover/focus transitions respecting `prefers-reduced-motion`.
  - Partial-arrival notice banner (matching Insights) whenever a chapter’s body has not finished arriving in multi-tab sync.
  - Unified Beuk `data-tip` tooltips across every filter, severity readout, action button, and watchlist control across all 15 languages.

---

## 3. Key Product Decisions & Trade-Offs

- **Dedicated Center Tab vs. Modal Dialog**
  - *Chosen Approach*: Fifth center tab (**Preflight**), mirroring Outline and Workshop (`body.zen` hides it in Zen mode).
  - *Why*: Pre-export auditing is an iterative jump-fix-verify loop. A full-width tab avoids modal claustrophobia, lets you inspect findings alongside the left chapter list and right live preview, and preserves your exact scroll position and active filters when bouncing between Preflight and Write.
  - *Alternatives Considered*: Putting Preflight inside a modal dialog like Insights—rejected because modals close every time you jump to a chapter and lose triage momentum.

- **Deterministic Pure-JS Engine vs. AI/External Services**
  - *Chosen Approach*: Pure deterministic scanner running locally in-browser over Y.Doc chapters, Covenant entries, images, and editorial metadata.
  - *Why*: Zero latency, works completely offline, 100% reproducible, respects author privacy, and requires no API keys or quotas.
  - *Alternatives Considered*: LLM-based critique—rejected per local-first studio principles and speed/predictability requirements.

- **Stable Fingerprinted Dismissals on the Book**
  - *Chosen Approach*: Store dismissed finding fingerprints (rule ID + section ID + normalized excerpt hash) and custom watchlist terms in the book’s Yjs `meta` map (`preflightDismissed`, `preflightWatchlist`).
  - *Why*: Dismissals survive page reloads, sync across tabs, travel inside `.beuk-backup.json` backups, and never pollute chapter prose or exported EPUB/PDF/DOCX files.

---

## 4. Technical Architecture & Data Strategy *(Technical Reference)*

### Architecture & Component Flow

```
┌──────────────────────────────────────────────────────────────────────┐
│                         Shared Y.Doc Book                            │
│  sections[] (body, comments, revisions, scenes, images)              │
│  meta (title, author, description, preflightDismissed, watchlist)    │
│  bible (Covenant entries & aliases)  ·  images (picture library)     │
└──────────────────────────────────┬───────────────────────────────────┘
                                   │ read-only snapshot (debounced on change)
                                   ▼
┌──────────────────────────────────────────────────────────────────────┐
│                 Deterministic Preflight Audit Engine                 │
│  ┌────────────────┐ ┌────────────────┐ ┌──────────────┐ ┌──────────┐ │
│  │ Editorial Queue│ │ Covenant Drift │ │ Prose Craft  │ │ Typeset  │ │
│  │ (Suggestions & │ │ (Edit-dist 1-2 │ │ (Echoes,     │ │ (FNs,    │ │
│  │  Comments)     │ │  names, stubs) │ │  Crutches,   │ │  Fences, │ │
│  │                │ │                │ │  Watchlist)  │ │  Alt txt)│ │
│  └────────────────┘ └────────────────┘ └──────────────┘ └──────────┘ │
└──────────────────────────────────┬───────────────────────────────────┘
                                   │ structured PreflightReport
                                   ▼
┌──────────────────────────────────────────────────────────────────────┐
│                   Preflight Center Tab (Studio UI)                   │
│  ┌────────────────────────────────────────────────────────────────┐  │
│  │ Readiness Strip (Attention · Advisory · Polish · Re-scan)      │  │
│  ├────────────────────────────────────────────────────────────────┤  │
│  │ Filter Bar (Pillar tabs · Chapter picker · Search · Watchlist) │  │
│  ├────────────────────────────────────────────────────────────────┤  │
│  │ Grouped Chapter Findings List (Excerpt + Highlighted Match)    │  │
│  │   • Jump to passage   ──► Switch to Write + select span        │  │
│  │   • Open revision     ──► Write + Split View focused on card   │  │
│  │   • Open in Covenant  ──► Opens Covenant modal on entry        │  │
│  │   • Open Settings     ──► Opens Project Settings modal         │  │
│  │   • Fix / Dismiss     ──► Single Yjs transaction / persist     │  │
│  └────────────────────────────────────────────────────────────────┘  │
└──────────────────────────────────────────────────────────────────────┘
```

### Data Model & State
- **Preflight Finding**: `{ id, fingerprint, pillar ('editorial' | 'continuity' | 'craft' | 'typeset'), severity ('attention' | 'advisory' | 'polish'), rule, sectionId?, sectionIndex?, sectionName, start?, end?, matchText?, excerpt?, detailParams, editorialItemId?, covenantEntryId?, actionKind? }`.
- **Book-Level Persistence** (in Y.Doc `meta` map, clean and export-safe):
  - `preflightDismissed`: string array of stable finding fingerprints dismissed by the author.
  - `preflightWatchlist`: string array of author-defined phrases/clichés to flag across the book.
- **Ephemeral View State** (component state, preserved across tab switches while the tab stays mounted): active pillar filter, severity filter, chapter filter, search query, show-dismissed toggle, and watchlist drawer open/closed state.

### Interactive Component & State Mapping
- **Live Book Sync**: Subscribes to `watchBook(ydoc)` only while the Preflight tab is active (`shown === true`), recomputing the report on a short debounce so editing a chapter and returning to Preflight always reflects fresh counts immediately.
- **Jump-to-Passage Navigation**: Sets active center tab to `'content'`, selects the target `sectionIndex`, and waits via `requestAnimationFrame` for the mounted chapter editor to align before dispatching a `TextSelection` + `scrollIntoView()` to highlight the exact span.
- **Editorial Queue Deep-Link**: For open suggestions or comments, jumps to the target chapter, ensures Split View is open on the `'revisions'` tab, and sets `focusEditorialItem(id)` so both the editor highlight and the Split View card scroll into focus.
- **Dismiss / Restore & Watchlist Mutations**: Write directly to Y.Doc `meta` via single transactions, immediately recomputing visible vs. dismissed counts with live screen-reader announcements and toast feedback.
- **Safe Mechanical Fix**: For double-space cleanup within a chapter, applies a targeted single-step edit through the chapter’s text pipeline so Undo works cleanly.
- **Localization & Style Guardrails**: All new strings added across all 15 interface languages, regenerated and checked via `npm run strings`, and validated against the studio's token/logical-CSS lint suite (`look.test.ts`), tooltip suite (`tips.test.tsx`), and dedicated Preflight unit & integration tests.
