# Clean Prose Line Breaks & Enhanced Poem Mode (with Page Background Themes)

Fix the visible gray backslash (`\`) left behind by `Shift+Enter` in prose paragraphs so soft line breaks feel completely invisible and native on the writing desk, and elevate **Poem Mode** into a dedicated, distraction-free poetry workspace featuring curated, image-free **light page background themes** you write directly over—plus automatic import detection, Import Report controls, live cadence metrics, stepped-verse indentation, and full-fidelity rendering across Preview, EPUB, Print PDF, DOCX, and Markdown.

---

## User Review & Critical Decisions

> [!IMPORTANT]
> This revised plan incorporates your request for built-in, image-free **Poem Page Background Themes** that writers type directly over and that survive every export. Review and approve when ready to build.

- **Confirmed Decision 1 — Prose `Shift+Enter` Appearance**: Completely hide the underlying backslash marker on the writing desk so `Shift+Enter` renders as a clean, invisible soft line break while preserving 100% lossless compatibility with Beuk's stored book format and exporters.
- **Confirmed Decision 2 — Poem Mode Capabilities & Simplifications**: Include all six upgrades—simplified poetry-only toolbar, live line/stanza/syllable counter, clean `Tab`/`Shift+Tab` indentation for stepped verse, stanza spacing & print keep-together controls, 3-way alignment (Centered, Left, Right), and automatic disabling of Suggest Mode and Auto-format inside poems.
- **Confirmed Decision 3 — Image-Free Poem Page Background Themes**: Add a curated palette of 6 soft, luminous literary page surfaces (`Parchment`, `Moonlight`, `Blossom`, `Sage`, `Dusk`, and `Linen Frame`, plus `Plain`) rendered purely with CSS paper washes, subtle gradients, and hairline chapbook frames—no images inserted, effortless typing directly over the canvas, and full preservation across Preview, EPUB, Print PDF, DOCX, and Markdown.
- **Confirmed Decision 4 — Import Detection**: Automatically detect poem chapters across imported manuscripts and highlight every detected poem in the Import Report with a one-click revert-to-prose toggle.
- **Confirmed Decision 5 — Preview & Export Fidelity**: Preserve full Poem Mode formatting (page background theme, alignment, stepped indents, stanza spacing, and stanza keep-together) across all five outputs: Live Preview, EPUB, Print PDF, DOCX, and Markdown (with lossless Markdown round-trip).

---

## 1. Overview & Core Concept

- **What It Does**:
  1. **Invisible Soft Line Breaks in Prose**: Eliminates the distracting gray backslash shown when pressing `Shift+Enter` in prose, while smoothing cursor movement and `Backspace`/`Enter` behavior so the underlying break marker stays completely invisible to the writer.
  2. **Elevated Poem Mode with Atmospheric Page Surfaces**: Transforms any body chapter marked as a poem into a calm, poetry-first writing room—stripping away prose-heavy distractions (Suggest Mode, Auto-format, headings, lists, tables, drop caps, indent ruler) while adding curated light page background themes, poetry craft controls (Centered/Left/Right alignment, Tight/Standard/Airy stanza spacing, Print keep-together toggle, `Tab` stepped-line indentation), and a live line/stanza/syllable cadence readout.
  3. **End-to-End Poem Continuity**: Recognizes poetry automatically on manuscript import (highlighting detected chapters in the Import Report) and carries every poetic layout and page-background choice faithfully into Live Preview, EPUB, Print PDF, DOCX, and Markdown.
- **Target Audience / Persona**: Poets, chapbook makers, and hybrid prose-and-verse authors drafting or importing poetry collections in Beuk Studio.
- **Key Value**: Removes line-break friction on the desk, surrounds poems with print-worthy light atmospheric pages without bloating files with raster images, protects delicate verse layout from prose transformations, and exports faithfully everywhere.

---

## 2. User Experience & Visual Design

### Key User Flows

1. **Prose Soft Line Break (`Shift+Enter`)**:
   - Pressing `Shift+Enter` inside a prose paragraph moves text cleanly onto the next line with **no visible gray backslash**.
   - Pressing `ArrowLeft` / `ArrowRight` across the line break steps seamlessly in a single keystroke (never pausing on a hidden character).
   - Pressing `Backspace` at the start of the new line rejoins the lines cleanly; pressing `Enter` immediately after a soft break starts a fresh paragraph cleanly.
2. **Writing Over Curated Poem Page Backgrounds**:
   - Clicking the italic serif **P** button toggles Poem Mode without altering a single character of chapter text.
   - The toolbar simplifies immediately: prose-only controls (Headings, Lists, Tables, Pull-Quotes, Verse block, Auto-format, Suggest Mode) step aside cleanly, and any active Suggest Mode pauses for the poem chapter.
   - Directly below the toolbar, the quiet **Poem Strip** surfaces all poetry controls in one clean editorial band:
     - **Page Background Swatch Picker**: Circular/rounded tactile paper swatches with accessible labels and tooltips for **Plain**, **Parchment**, **Moonlight**, **Blossom**, **Sage**, **Dusk**, and **Linen Frame**. Clicking a swatch gently tints the entire writing sheet behind the poem immediately—the writer types right over it with calibrated high-contrast ink and matching hairline measure rules.
     - **3-Way Alignment Switch**: `Centered` · `Left` · `Right` (mirroring naturally for RTL scripts).
     - **Stanza Spacing Switch**: `Tight` · `Standard` · `Airy`.
     - **Print Break Control**: `Keep stanzas whole` toggle.
     - **Live Cadence Readout**: Unboxed tabular-numeral text (`14 lines · 3 stanzas · Line 7: 10 syl`), updating live as the caret moves or text changes.
   - Pressing `Tab` inside a poem indents the current line (or all selected lines) by 4 spaces for stepped or concrete verse; `Shift+Tab` outdents cleanly without losing focus.
3. **Importing a Poetry Manuscript**:
   - On `.docx`, `.epub`, `.md`, `.txt`, `.rtf`, or `.odt` import, Beuk evaluates each body chapter for explicit poetry markup (DOCX `Verse`/`Poem` styles, poetry EPUB/HTML containers, fenced `::: verse` blocks including `bg=...` attributes) and calibrated structural verse patterns (short line lengths, stanza grouping, explicit soft breaks).
   - Qualifying chapters open automatically in Poem Mode with their inferred alignment (and restored page theme on Markdown re-import).
   - The **Import Report** surfaces a dedicated **"Poem chapters detected"** section listing each detected chapter with a reversible one-click **"Switch to prose"** button.
4. **Previewing & Exporting**:
   - **Live E-Reader & Print Previews** render the poem's chosen light page surface, subtle paper wash/frame, alignment, stepped indents, and stanza rhythm immediately.
   - **EPUB Export** embeds clean pure-CSS background color + radial/linear gradient washes and hairline frames—zero extra image bloat, rendering crisply on color e-readers (Apple Books, Kindle Colorsoft, Kobo Colour, Play Books) and degrading gracefully to crisp high-contrast ink on grayscale e-ink devices.
   - **Print PDF Interior** applies exact color printing (`print-color-adjust: exact`) across the poem page's paper surface, hairline chapbook frame, alignment, and keep-stanza-together pagination rules.
   - **DOCX Export** carries matching soft paragraph shading (`w:shd`), subtle chapbook borders (`w:pBdr` on framed styles), Word `Verse` line breaks, preserved stepped spaces, custom alignment, stanza spacing, and `keepLines`.
   - **Markdown Export** writes Pandoc/Beuk-compatible fenced verse blocks preserving alignment, spacing, and page theme (e.g., `::: verse right bg=parchment`) so re-importing into Beuk restores the exact page appearance.

### Visual Identity & Theme

- **Aesthetic Direction**: Museum-grade literary chapbook studio harmonizing with Beuk's Paper and Candlelight workspaces—strictly token-driven via Beuk's central token stylesheet (`tokens.css` extracted from the single source) with zero literal colors inside studio stylesheets and 100% logical CSS properties for full RTL parity.
- **Curated Poem Page Surfaces (Pure CSS — Zero Inserted Images)**:
  - **Plain**: Clean default book paper (omits metadata).
  - **Parchment**: Warm archival deckle-cream wash with soft sepia-tinted radial vignette and deep espresso-charcoal ink.
  - **Moonlight**: Pale winter slate-blue wash with a soft top-centered lunar glow and deep indigo-slate ink.
  - **Blossom**: Whisper-soft rose-petal linen wash with gentle blush warmth and deep plum-charcoal ink.
  - **Sage**: Pressed-leaf celadon-sage botanical wash with quiet forest-slate ink.
  - **Dusk**: Soft twilight lavender-ivory gradient wash with deep aubergine-charcoal ink.
  - **Linen Frame**: Crisp gallery ivory framed by a delicate double-hairline inset chapbook border and subtle typographic corner accents.
  - *Dual-Theme Legibility Guarantee*: Every themed poem sheet pairs its own light archival paper surface with calibrated dark literary ink ($\ge 7:1$ WCAG AAA contrast) in both Paper and Candlelight themes—just like Beuk's book viewer—so writing over a light poem theme at night remains serene and effortlessly readable without inverted or washed-out ink.
- **Typography & Hierarchy**:
  - Poem text uses Beuk's generous literary serif measure (`45ch` column with hairline margin rule, elevated `21/19` display-prose scale, and stanza gaps scaled cleanly to `Tight` / `Standard` / `Airy`).
  - The Poem Strip uses crisp single-line controls, tactile swatch dots (functional interactive buttons with crisp focus rings), and unboxed tabular numerals (`font-variant-numeric: tabular-nums`) separated by quiet middle dots (`·`)—zero pill badge clutter.
- **Interactive Feedback & Motion**:
  - Background theme crossfades, toolbar simplification, and Poem Strip transitions settle smoothly within `180ms` (`prefers-reduced-motion` compliant).
  - Invoking Auto-format or Suggest Mode shortcuts inside a poem displays a calm toast explaining that Poem Mode protects exact poetic spacing and line breaks.

---

## 3. Key Product Decisions & Trade-Offs

- **Decision 1 — Pure CSS/Token Page Surfaces Instead of Raster Background Images**
  - *Chosen Approach*: Define all 6 poem page themes purely through lightweight CSS color tokens, soft radial/linear gradients, and hairline border frames stored as a single keyword (`poemBg`) on the section—never creating or embedding raster image blobs in the book's picture library.
  - *Why*: Keeps `.beuk-backup.json` and EPUB file sizes tiny, scales with razor-sharp vector crispness at any zoom or print DPI, never interferes with the writer's chapter plate or picture gallery, and adapts cleanly across EPUB, Print PDF, and DOCX shading.
  - *Alternatives Considered*: Bundling generated PNG/JPG paper textures—rejected per your request ("not inserting images") and because raster textures inflate EPUBs, pixelate at print DPI, and complicate DOCX export.

- **Decision 2 — Visually Collapsing `\\\n` Instead of Changing Storage Format**
  - *Chosen Approach*: Keep `\\\n` as the stored soft line-break marker in prose paragraphs, hide `.ms-brmark` visually via zero-width/transparent rendering (never `display: none`), and add atomic cursor/delete navigation across the 2-character marker.
  - *Why*: Preserves 100% backward compatibility with existing backups, Yjs cloud sync, and every export parser while giving the writer a completely invisible `Shift+Enter` experience.
  - *Alternatives Considered*: Introducing a new ProseMirror `hardBreak` leaf node—rejected because it would alter the book serialization model and risk breaking existing Yjs sync clients.

- **Decision 3 — Non-Destructive Section Metadata with Default-Omission**
  - *Chosen Approach*: Extend the section's optional metadata with `mode: "verse"`, `verseAlign: "left" | "right"`, `stanzaGap: "tight" | "airy"`, `stanzaKeep: false`, and `poemBg: "parchment" | "moonlight" | "blossom" | "sage" | "dusk" | "linen"`, omitting all default values.
  - *Why*: Existing prose and plain centered poems serialize byte-for-byte identically to before; toggling Poem Mode on/off never alters a single character of text and remembers the writer's chosen background and alignment.

- **Decision 4 — Conservative, Explainable Poem Detection on Import**
  - *Chosen Approach*: Combine high-confidence format signals (DOCX `Verse`/`Poem` styles, EPUB/HTML verse classes, Markdown `::: verse` fences with optional `bg=`/`align` hints) with a calibrated structural heuristic (short-line ratio, stanza cadence, exclusion of dialogue/lists/front-matter), then surface every detected poem in the Import Report with one-click revert.
  - *Why*: Accurately detects poetry collections across DOCX, EPUB, TXT, and Markdown without false positives on dialogue-heavy prose—while keeping every decision transparent and reversible.

- **Decision 5 — Disabling Suggest Mode & Auto-Format Scope in Poems**
  - *Chosen Approach*: Keep Suggest Mode and Auto-format untouched in prose chapters; inside a poem chapter, automatically suspend Suggest Mode interception to plain typing and guard Auto-format with a calm toast.
  - *Why*: Protects stepped verse indentation and intentional whitespace from inline revision diff clutter or prose tidying, without affecting prose chapters in the same book.

---

## 4. Technical Architecture & Data Strategy *(Technical Reference)*

### Architecture & Component Diagram

```text
┌────────────────────────────────────────────────────────────────────────────────┐
│                          BEUK STUDIO WRITING DESK                              │
│                                                                                │
│  ┌───────────────────────────────┐    ┌──────────────────────────────────────┐ │
│  │ Prose Behaviour Engine        │    │ Poem Mode Engine & Page Surface      │ │
│  │ • Shift+Enter -> hidden \\\n  │    │ • mode: "verse"                      │ │
│  │ • Atomic Arrow/Backspace/Del  │    │ • verseAlign: center | left | right  │ │
│  │ • Zero-width invisible mark   │    │ • stanzaGap: tight | normal | airy   │ │
│  └──────────────┬────────────────┘    │ • stanzaKeep: true | false           │ │
│                 │                     │ • poemBg: plain | parchment |        │ │
│                 │                     │   moonlight | blossom | sage |       │ │
│                 │                     │   dusk | linen (pure CSS, no images) │ │
│                 │                     │ • Tab / Shift+Tab stepped indent     │ │
│                 │                     │ • Live lines / stanzas / syllables   │ │
│                 └──────────┬──────────┴──────────────────┬───────────────────┘ │
│                            ▼                             ▼                     │
│  ┌───────────────────────────────────────────────────────────────────────────┐ │
│  │ Simplified Toolbar & Poem Strip (when poem.on = true)                     │ │
│  │ • Hides prose-only tools (Headings, Lists, Tables, Auto-format, Suggest)  │ │
│  │ • Suspends Suggest Mode plugin & guards Auto-format shortcut              │ │
│  │ • Swatch Picker (Page Theme) · Align (C/L/R) · Gap · Keep Whole · Cadence │ │
│  └───────────────────────────────────┬───────────────────────────────────────┘ │
└──────────────────────────────────────┼─────────────────────────────────────────┘
                                       │
              ┌────────────────────────┴────────────────────────┐
              ▼                                                 ▼
┌─────────────────────────────────────────┐  ┌──────────────────────────────────┐
│ IMPORT PIPELINE & IMPORT REPORT         │  │ UNIFIED BOOK RENDER & EXPORT     │
│ • Format Parsers (DOCX/EPUB/MD/TXT/RTF) │  │ • Live E-Reader & Print Preview  │
│   preserve verse cues, align & bg hints │  │   (tinted page surface + frame)  │
│ • Poem Detector scores each body chap   │  │ • EPUB (Client + Server /epub:   │
│ • Writes mode/verseAlign/poemBg on Yjs  │  │   CSS washes + safe flat fallb.) │
│ • Import Report highlights detected     │  │ • Print PDF (print-color-adjust: │
│   poems with one-click Revert-to-Prose  │  │   exact + page surface + breaks) │
└─────────────────────────────────────────┘  │ • DOCX (Verse style, w:shd tint, │
                                             │   w:pBdr frame, align, keepLines)│
                                             │ • Markdown (::: verse roundtrip) │
                                             └──────────────────────────────────┘
```

### Data Model & State

- **Section Schema (Yjs Section Map & Normalized Book JSON)**:
  - `mode`: `"verse"` when Poem Mode is active; omitted for prose.
  - `verseAlign`: `"left"` or `"right"`; omitted for `"center"` (default).
  - `stanzaGap`: `"tight"` or `"airy"`; omitted for `"normal"` (default).
  - `stanzaKeep`: `false` when stanza splitting across pages is allowed; omitted for `true` (default keep-whole).
  - `poemBg`: `"parchment" | "moonlight" | "blossom" | "sage" | "dusk" | "linen"`; omitted for `"none"` (default plain page).
- **Centralized Design Tokens**:
  - Each poem page theme's base background tint, gradient wash, calibrated dark literary ink, muted metadata ink, and hairline rule/frame colors are defined once in Beuk's central token layer and automatically extracted into the Studio token sheet—keeping zero hardcoded hex values in studio CSS/TSX.
- **Transient Editor Plugin State**:
  - Poem plugin tracks `{ on, ghost }` plus a lightweight live cadence snapshot `{ lines, stanzas, activeLine, activeSyllables }` computed from the ProseMirror document on doc/selection updates without mutating Yjs.
  - Editorial revision plugin receives `effectiveMode = poem.on ? 'write' : revUi.mode`, suspending Suggest Mode cleanly inside poems without losing the user's prose Suggest Mode preference.
- **Import Report State**:
  - Adds a structured `poems` list on the import record (`{ sectionId, title, reason, align, reverted }`) so the Import Report modal displays detected poem chapters and lets the writer toggle any chapter back to prose in one transaction.

### Interactive Component & State Mapping

- **Prose Line Break Handler**: `Shift+Enter` writes `\\\n` in prose (plain `\n` in poems); `.ms-brmark` collapses the `\` cleanly without breaking layout; custom keymap handlers for `ArrowLeft`, `ArrowRight`, `Backspace`, and `Delete` treat `\\\n` as one atomic soft break.
- **Poem Mode Toggle (`#btnPoemMode`)**: Flips `mode` on the active section in one Yjs transaction; updates toolbar visibility, mounts/unmounts `PoemStrip`, updates `#manuscript` layout and page-surface classes (`ms-poem`, `ms-poem-center|left|right`, `ms-poem-gap-tight|airy`, `ms-poem-bg-*`), and suspends Suggest Mode.
- **Poem Strip Controls**:
  - **Background Swatch Group (`#segPoemBg`)**: 7 interactive swatch buttons (`Plain` + 6 themes) with `aria-pressed` and descriptive `data-tip` tooltips; writes `poemBg` in one Yjs transaction (`none` deletes key).
  - **Alignment Group (`#segPoemAlign`)**: 3 segmented buttons (`Centered`, `Left`, `Right`) writing `verseAlign`.
  - **Stanza Gap Group (`#segPoemGap`)**: 3 segmented buttons (`Tight`, `Standard`, `Airy`) writing `stanzaGap`.
  - **Keep-Whole Toggle (`#btnPoemKeep`)**: Toggle button writing `stanzaKeep`.
  - **Live Cadence Readout (`#poemCadence`)**: Updates reactively with total lines, total stanzas, and active-line syllable count.
- **Stepped-Verse Keyboard Handler**: When `poemState(state).on` is active, `Tab` indents the caret or all selected lines by 4 spaces; `Shift+Tab` removes up to 4 leading spaces cleanly.
- **Import Detector & Report Toggle**: Runs during chapter assembly on import; attaches detected `mode`, `verseAlign`, and (from Beuk Markdown) `poemBg`; renders detected poems in the Import Report with a live toggle handler that updates the Yjs section and refreshes the report row state immediately.
- **Multi-Format Exporters & Localization**: Shared book engine updates flow automatically into the Studio bundle (via Beuk's closure extraction), server EPUB builder, and all 15 interface languages for every new Poem Mode control, background theme name, and Import Report label.

### Verification Plan

- Unit & component tests covering invisible `Shift+Enter` cursor/delete behavior, Poem Mode toolbar simplification, Suggest Mode & Auto-format guards, `Tab`/`Shift+Tab` stepped indentation, syllable/line/stanza metrics, 3-way alignment, stanza spacing/keep-whole settings, all 6 Poem Page Background Themes (desk classes, non-destructive toggle, persistence, high-contrast ink pairing), import poem detection (positive poetry fixtures and negative prose/dialogue fixtures), Import Report revert toggle, and output assertions across Live Preview CSS, EPUB XHTML/CSS, Print PDF CSS (`print-color-adjust: exact`), DOCX XML (`w:shd`, `w:pBdr`, `w:keepLines`, alignment), and Markdown round-trip—plus full Studio build, `look.test.ts` token/RTL audit, and backend lint/compile checks.
