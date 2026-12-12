# Kerning & Tracking Controls on the Editor Tools Block

## Goal

Bring an approachable, publication-grade **Kerning & Tracking** control directly onto the editor's tools block when a writer opens Beuk Studio. Writers will be able to toggle OpenType optical kerning, adjust chapter heading tracking, and apply spacing presets to selected inline prose—with changes reflected immediately in the live typeset preview and preserved in Print HTML and EPUB 3 exports.

**Estimated Effort:** Low-to-moderate (~2–3 hours of focused implementation). Because the studio workbench, live preview, Print HTML builder, and EPUB 3 packager share a single client-side rendering pipeline and flexible JSON manuscript storage, this requires **no database migrations**, **no backend schema changes**, and **no external dependencies**.

---

## Key Requirements & Decisions

- **Controls Included:** Optical font kerning on/off toggle plus curated tracking (letter-spacing) presets.
- **Target Scope:** Applies to both **selected text inline** within the chapter editor and **chapter headings** (chapter title and in-chapter subheadings), backed by book-level defaults synced with the Design inspector.
- **Export Parity:** Preserved consistently across the **Live Typeset Preview** (and browser print), **Print HTML** download, and **EPUB 3** package, while keeping word counts, plain Markdown exports, and shared reader snapshots clean of raw markup.
- **Backwards Compatibility:** Existing local manuscripts, cloud-synced books, and backup imports automatically inherit sensible defaults (optical kerning enabled, standard heading tracking) without any migration.

---

## Visual & UX Design

- **Tools Block Trigger:** A compact, single-line **`AV`** (Kerning & tracking) button positioned inside the primary formatting tool group next to Bold, Italic, Subheading, Blockquote, and Scene Break. It stays visually cohesive with Beuk Studio's warm paper, ink, and teal palette, displaying a subtle active border tint when non-default kerning or heading tracking is active.
- **Anchored Kerning Popover:** Clicking the button opens a clean, single-elevation floating panel anchored below the toolbar button (dismissible via Escape, clicking outside, or clicking the trigger again).
  - **Live Specimen Preview:** At the top of the popover, a quiet hairline-framed preview line displays the writer's currently selected phrase (or the active chapter title if nothing is selected) rendered in the book's actual typeface, updating instantaneously as presets or optical kerning are toggled.
  - **Optical Kerning Row:** A clean toggle switch (`Optical kerning · On / Off`) controlling OpenType pair kerning, with a concise one-line helper note explaining that optical kerning balances letter pairs like `AV`, `To`, and `Wa`.
  - **Chapter Heading Tracking:** A clean segmented button row with four calibrated presets—**Tight** (`-0.02em`), **Standard** (`0em`), **Open** (`+0.06em`), and **Wide** (`+0.12em`)—with tabular numeric readouts and an optional per-chapter reset to book default.
  - **Selected Text Tracking:** A compact button row (**Tight** `-0.02em`, **Snug** `-0.01em`, **Open** `+0.05em`, **Wide** `+0.12em`, **Display** `+0.20em`, and **Clear**) that wraps, updates, or unwraps the active text selection in the editor. When no text is highlighted, the row remains visible with a quiet inline hint ("Highlight words in the editor to track a selection") and wraps sample placeholder text if clicked directly, matching how Bold and Italic behave today.
- **Accessibility & Restraint:** Full keyboard navigation, visible focus rings, WCAG AA contrast across all states, zero static pill clutter, and immediate visual transitions under 150ms.

---

## Architecture & Data Flow

```
  Editor Tools Block ("AV" Kerning Button)
                    │
                    ▼
        ┌───────────────────────┐
        │   Kerning Popover UI  │
        │  - Live specimen bar  │
        │  - Optical kern switch│
        │  - Heading tracking   │
        │  - Selection tracking │
        └───────┬───────┬───────┘
                │       │
     ┌──────────┘       └───────────────────┐
     ▼                                      ▼
Book & Section State               Inline Markup in Editor
- design.kerning (bool)            - Wraps/replaces selection with
- design.headingTracking             semantic preset token
- section.headingTracking          - Clean unwrap on "Clear"
  (synced with Design tab)         - Preserves undo/input events
     │                                      │
     └──────────────────┬───────────────────┘
                        ▼
        Shared Prose & Style Pipeline
        - Safe HTML escaping + inline span rendering
        - Nested bold/italic compatibility
        - Markup stripping for word count, MD export & shares
                        │
        ┌───────────────┼───────────────┐
        ▼               ▼               ▼
  Live Preview     Print HTML        EPUB 3
  (& print CSS)    Stylesheet     OEBPS Stylesheet
```

---

## Implementation Details

### 1. Editor Tools Block & Popover Interaction
- Add the `AV` Kerning & tracking trigger button and anchored popover container to the editor toolbar.
- Track the editor's active selection range (`selectionStart` / `selectionEnd`) when the writer opens the popover so clicking controls inside the popover operates on the exact highlighted text and restores editor focus cleanly afterward.
- Mirror the book-level **Optical kerning** and **Heading tracking** settings inside the right-hand **Design** inspector tab so both surfaces stay bidirectionally synchronized, and include appropriate defaults in each built-in theme preset (for example, wider heading tracking on the *Quiet Folio* Cinzel preset and subtle optical kerning enabled across all presets).

### 2. Semantic Inline Tracking Syntax & Smart Wrapping
- Represent inline tracked runs using lightweight, readable semantic tokens (e.g., `[track:open]{tracked phrase}`) rather than raw inline CSS, preventing unsafe HTML injection and keeping plain-text manuscripts readable.
- When applying a tracking preset to a selection:
  - If the selection is already wrapped in a tracking token, cleanly replace the preset token in place rather than nesting duplicate wrappers.
  - Clicking **Clear** strips the tracking wrapper while leaving the inner prose untouched.
  - Inline formatting such as bold and italics works seamlessly inside tracked spans.
- Update the word counter, plain Markdown exporter, and shared beta-reader snapshot extractor to strip tracking tokens down to their underlying words so metrics and plain-text outputs stay accurate.

### 3. Typography Rules Across All Three Outputs
- **Optical Kerning:** Emit `font-kerning: normal` with `font-feature-settings: "kern" 1` when enabled, and `font-kerning: none` with `font-feature-settings: "kern" 0` when turned off, applied consistently to both body prose and headings.
- **Heading Tracking:** Apply the resolved tracking value (section override if set, otherwise book design default) to the chapter title and in-chapter subheadings in the writing sheet preview, Live Typeset Preview, Print HTML, and EPUB 3 stylesheet.
- **Inline Tracking Classes:** Define dedicated semantic CSS classes (`.trk-tight`, `.trk-snug`, `.trk-open`, `.trk-wide`, `.trk-display`) in the Studio preview stylesheet, Print HTML `<style>` block, and EPUB 3 `OEBPS/styles.css`. In EPUB 3, keep rules lightweight and standards-compliant so print-faithful readers display exact spacing while restrictive e-readers degrade gracefully without layout breakage.

---

## Verification Plan

1. **Build & Static Checks:** Run project build and lint checks to ensure zero syntax, TypeScript, or bundling issues.
2. **Live Editor & Preview Walkthrough:** Open the Studio workbench, click the `AV` button on the tools block, and verify:
   - Toggling optical kerning updates the live specimen and live typeset page immediately.
   - Switching chapter heading tracking updates the live preview headings and stays synced with the Design inspector tab.
   - Highlighting prose and applying, switching, and clearing inline tracking presets updates the editor text cleanly without duplicating wrappers, renders correctly in the live preview, and does not inflate the chapter or book word count.
3. **Export Inspection:** Trigger both **Print HTML** and **EPUB 3** exports and confirm the generated stylesheets and chapter XHTML include the configured `font-kerning`, heading `letter-spacing`, and `.trk-*` inline spans with valid markup, while **Markdown** export outputs clean prose.
4. **Persistence & Regression Check:** Reload the page to confirm kerning and tracking preferences persist in local storage alongside existing manuscripts without affecting legacy books.
