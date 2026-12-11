# Signature Font Studio — Implementation Plan

Give writers a dedicated **Signature Font Studio** inside Beuk that turns an uploaded scan/photo or a hand-drawn signature into a crisp, standards-compliant **TrueType (`.ttf`) vector glyph font**. Each created signature font is saved to the writer's account library so it can be reused across every book they write, installed into **Your Fonts** (with one-click `.ttf` download), stamped into chapters, letters, and front/back matter, and placed directly on the **Title Page** and **Cover Maker**.

## User Review & Critical Decisions

> [!IMPORTANT]
> **Confirmed Requirements from Discovery**
> - **Font Type**: Signature glyph font — a single-glyph vector TrueType (`.ttf`) font capturing the writer's authentic handwritten signature as crisp scalable curves.
> - **Input Methods**: Both **Upload** (photo, scan, PNG, JPG, WebP, or SVG) and **Draw** (smooth ink canvas with mouse, trackpad, touch, or stylus).
> - **Where Usable**:
>   1. Inserted inside chapters, letters, dedications, epilogues, and front/back matter.
>   2. Added to **Your Fonts** inside the book, with direct **`.ttf` download** so writers can also use their signature font outside Beuk.
>   3. Available on the **Title Page** (signature beneath or alongside the author name) and inside **Cover Maker** (selectable for cover typography or as a signed edition mark).
> - **Account Scope**: Saved to an account-wide **My Signatures** library (with offline local backup on the device) so any signature created once is immediately reusable across all books in the writer's account, while also embedding the `.ttf` inside each book that uses it so exports and backups remain self-contained.

**Key Defaults Proposed for Your Review**
- **Glyph Mapping**: The generated `.ttf` maps the vector signature to a dedicated Private Use Area glyph (`U+E090`, used automatically by Beuk's signature placements) **and** also maps it to the letter `S` (and an author-name ligature preview) so if a writer downloads the `.ttf` and tests it in another app or Cover Maker, typing `S` immediately stamps their signature.
- **Word (`.docx`) Compatibility**: Because Microsoft Word does not reliably embed arbitrary custom `.ttf` files across platforms, EPUB, Print/PDF, standalone HTML, Preview, and Cover Maker render the embedded `.ttf` vector glyph directly (inheriting book ink colour and dark/light reading mode), while `.docx` exports render a high-resolution crisp signature graphic with matching sizing and alignment so the manuscript still looks right in Word.
- **100% On-Device Font Forging**: Image cleanup, vector tracing, curve smoothing, and `.ttf` binary assembly run entirely in the browser with zero external API dependencies — keeping handwriting private and working even offline.

---

## 1. Overview & Core Concept

Handwritten signatures give books a rare, tactile permanence — signing a dedication, closing an in-world letter, authenticating a limited-edition title page, or embossing an author's mark on a cover. Today, writers have to rely on blurry bitmap PNGs that pixelate at print resolution, clash in dark reading mode, or break across books.

The **Signature Font Studio** solves this by treating a signature as real book typography:
1. **Capture** — Upload a phone photo/scan of ink on paper, import an SVG, or sign directly on a responsive, pressure- and velocity-aware ink pad.
2. **Refine** — Clean away paper grain and shadows with live ink-threshold, speck-removal, straightening (deskew), crop, and stroke-smoothing controls, previewed instantaneously on both warm book paper and dark reading mode.
3. **Forge `.ttf`** — Trace the ink silhouette into smooth quadratic Bézier outlines (TrueType's native curve format), preserve interior loops in cursive strokes, normalize baseline and metrics, and assemble a valid `.ttf` font file verified live via the browser's `FontFace` engine.
4. **Reuse Everywhere** — Save to the writer's **My Signatures** account library, install into the current book's **Your Fonts** (with `.ttf` download), stamp into any manuscript section via a clean editor block, toggle onto the **Title Page**, and apply inside **Cover Maker**.

---

## 2. User Experience & Visual Design

The interface stays native to Beuk's warm **Paper** and **Candlelight** editorial aesthetic — uncluttered neutral surfaces, sharp structural hairlines, generous breathing room, and a single warm focal accent — avoiding badge clutter or jarring utility styling.

### Entry Points
- **Style Tab — My Signatures & Your Fonts**: Directly beside **Your Fonts** in the Style tab, a new **Signature Fonts** section lists the writer's saved account signatures (each rendered live in its own forged `.ttf` glyph on a crisp paper card) alongside a primary **Create signature font** button. Each signature card offers direct actions: **Add to this book / Installed**, **Use on Title Page**, **Download `.ttf`**, **Edit / Retrace**, and **Delete**.
- **Editor Toolbar — Insert Signature**: Inside the editor's Blocks group (next to Letter and Attribution), a **Signature** tool opens a compact picker showing the writer's available signature fonts (with a quick link to open the Signature Font Studio if none exist yet), alignment (**Left**, **Centre**, **Right**), size (**Small**, **Medium**, **Large**), and an optional printed caption/date line underneath (e.g., *"April Carooke — Gullwick, 1924"*).
- **Title Page Settings**: A clean **Author signature** selector lets the writer pick any installed signature font to appear on the Title Page (with size and placement choice: above author name, below author name, or replacing the plain author line while keeping accessible screen-reader text).
- **Cover Maker**: Any signature font installed in the book automatically appears in Cover Maker's font selector, plus a one-click **Stamp signature** option in Cover Maker so authors can place their signature cleanly on the front cover, spine, or back flap without hunting for characters.

### The Signature Font Studio Modal
A calm, two-column editorial workshop modal (stacking cleanly on narrow screens, full keyboard navigation, `Esc` to close):
- **Header**: Concise title (*Signature Font Studio*), editable **Signature Name** field (auto-filled from the book's author name on first launch, e.g., *"April Carooke Signature"*), and high-contrast close button.
- **Left Column — Capture & Refine**:
  - **Segmented Mode Switch**: **Draw** | **Upload Photo / Scan**.
  - **Draw Mode**: Expansive warm-paper drawing canvas with subtle baseline rule, smooth velocity-weighted fountain-pen strokes (thicker on slower turns, tapered on quick flicks), **Pen Weight** slider (Fine / Medium / Broad), **Undo Stroke**, and **Clear**.
  - **Upload Mode**: Drag-and-drop / file picker dropzone accepting PNG, JPG, WebP, or SVG. Once loaded, reveals precision cleanup controls: **Ink Contrast / Threshold** slider (with automatic Otsu initial threshold so phone photos on cream paper separate cleanly on first load), **Despeckle** toggle (removes stray dust/paper dots), **Straighten** slider (`-15°` to `+15°`), and **Curve Smoothness** slider (Crisp ink vs. Flowing calligraphy).
- **Right Column — Live Typeset Specimen**:
  - **Real `.ttf` Verification Preview**: Renders the *actual compiled `.ttf` font* (not just the source canvas) in real time as controls change, with a surface toggle (**Book Paper** / **Dark Candlelight**) so the writer immediately verifies that the vector glyph adapts cleanly to both light and dark reading modes.
  - **In-Context Specimen Strip**: Switches cleanly between three authentic book previews — **Letter sign-off**, **Title Page**, and **Dedication** — showing realistic scale alongside the book's actual body and heading fonts.
  - **Technical Summary Line** (clean unboxed typographic text, no pills): Glyph vector contour count, file size in KB, and `.ttf` validity status.
- **Footer Actions**: **Download `.ttf`** (secondary) and **Save to My Signatures & Add to Book** (primary).

---

## 3. Key Product Decisions & Trade-Offs

| Decision | Chosen Approach | Trade-Off & Rationale |
| :--- | :--- | :--- |
| **Vector `.ttf` Generation** | Pure client-side TypeScript vectorizer (marching-squares contour extraction with loop/hole preservation + Douglas–Peucker simplification + quadratic Bézier fitting + binary TrueType table writer). | Zero server CPU load, zero external API cost, complete handwriting privacy, instant live preview, and works offline. Curves use TrueType's native quadratic splines directly, avoiding cubic-to-quadratic loss. |
| **Account Reusability vs. Portable Books** | Dual storage: account-wide **My Signatures** library synced via Beuk's existing content-addressed asset store + per-book embedding in `book.fonts` whenever a signature is used. | Writers create their signature once and reuse it across a whole series, yet every book's EPUB, Print/PDF, standalone HTML, and `.beuk-backup.json` stays 100% self-contained even if the signature is later edited or deleted from the account library. |
| **Manuscript Syntax** | Dedicated container block `::: signature <family> [align] [size]` with optional printed caption/name line inside the block, rendering via `font-family` on the dedicated glyph `U+E090` with `aria-label` carrying the writer's name. | Fits Beuk's existing `::: letter`, `::: verse`, and `::: attribution` model seamlessly; degrades gracefully in plain-text view, stays fully undoable in one transaction, works inside letters/chapters/front-back matter, and excludes the glyph from word count while keeping caption text accessible. |
| **Your Fonts & Cover Maker Compatibility** | Map the forged signature glyph to both `U+E090` (for structured signature blocks and Title Page) and ASCII `S` (plus display a signature swatch inside Your Fonts instead of gibberish letters). | In Your Fonts, standard font rows show the family name typed in that font; for signature fonts, showing the actual rendered signature glyph beside the readable family label avoids unreadable boxes while keeping `.ttf` download and Cover Maker selection effortless. |
| **Word (`.docx`) Export** | Render a crisp high-DPI PNG/SVG image of the signature glyph into the `.docx` run (preserving alignment, scale, and caption) rather than relying on `.docx` font embedding. | Word across macOS, Windows, Google Docs, and Pages ignores or strips embedded custom `.ttf` files; emitting a crisp vector-derived graphic guarantees the signature always appears accurately in Word manuscripts. |

---

## 4. Technical Architecture & Data Strategy

### High-Level System Architecture

```
+-----------------------------------------------------------------------------+
|                       Studio 2.0 (Browser — Client)                         |
|                                                                             |
|  +---------------------------+        +----------------------------------+  |
|  |  Signature Font Studio    |        |      Client Vectorizer &         |  |
|  |  - Draw Pad (stylus/mouse)|------->|      TrueType (.ttf) Forge       |  |
|  |  - Photo/Scan/SVG Cleanup |        |  - Otsu threshold & despeckle    |  |
|  |  - Live FontFace Specimen |<-------|  - Contour trace (with holes)    |  |
|  +-------------+-------------+        |  - Quadratic Bézier fitting      |  |
|                |                      |  - Binary TTF table assembler    |  |
|                v                      +----------------------------------+  |
|  +---------------------------+                                              |
|  |  My Signatures Store      |---- Offline IndexedDB cache (per user/device)|
|  |  (Account-Synced Library) |                                              |
|  +------+-------------+------+                                              |
|         |             |                                                     |
|         | Install     | Sync (when signed in)                               |
|         v             v                                                     |
|  +-------------+   +-----------------------------------------------------+  |
|  | Active Book |   |  Express Server & PostgreSQL (Account Persistence)  |  |
|  | book.fonts  |   |  - /api/signatures (GET, PUT, DELETE, optimistic    |  |
|  | book.theme  |   |    concurrency via revision/ETag)                   |  |
|  | chapters    |   |  - /api/pictures/:sha256 (existing content-addressed|  |
|  | coverRecipe |   |    font/ttf byte store + reference GC protection)   |  |
|  +------+------+   +-----------------------------------------------------+  |
|         |                                                                   |
|         +--> Live Preview / Print PDF / EPUB 3 / Standalone HTML / Cover    |
|         +--> Word (.docx) Exporter (renders high-DPI signature graphic)     |
+-----------------------------------------------------------------------------+
```

### Data Model & State
- **Account Signature Record (`user_signatures` table + IndexedDB mirror)**:
  - Stores `signature_key` (stable ID), `user_id` (session owner), `name` (display label), `family` (sanitized CSS font family name), `sha256` (content hash pointing to the `.ttf` bytes stored in the account's existing `pictures` store with `media_type = 'font/ttf'`), `aspect_ratio` (width-to-height ratio so preview & Word sizing stay proportional), `glyph_code` (`0xE090`), `revision` (for optimistic concurrency), and `updated_at`.
  - A join table (`user_signature_pictures`) references the `.ttf` SHA-256 so background garbage collection never deletes an active signature font while referenced by a writer's account.
- **Book Font Entry (`book.fonts`)**:
  - Uses Beuk's existing custom font schema (`{ id, name, family, ext: 'ttf', mediaType: 'font/ttf', data: <base64> }`) extended with optional metadata (`kind: 'signature'`, `signatureKey`, `aspectRatio`) that older readers and exporters safely ignore.
  - Because it lives in `book.fonts`, Beuk's existing `registerUploadedFont`, `usedUploadedFonts`, `fontFaceCss`, EPUB `OEBPS/Fonts/` packager, Print/PDF builder, and backup serializer embed it automatically (extending `usedUploadedFonts` to detect families referenced by `::: signature` blocks and Title Page settings).
- **Title Page & Cover State**:
  - `book.theme.titlePageSignature`: optional `{ family, placement: 'below-author' | 'above-author' | 'replace-author', size: 'sm' | 'md' | 'lg' }`.
  - Cover Maker uses the installed signature font directly through its existing uploaded-font picker and optional quick-insert signature element (storing `U+E090` or `S` with the signature family).

### Interactive Component & State Mapping
- **Signature Font Forge Engine**: Pure deterministic module handling bitmap preprocessing (grayscale, Otsu/manual thresholding, morphological speck removal, rotation), contour extraction with hole winding rules (clockwise outer paths, counter-clockwise inner loops per TrueType winding rules), quadratic curve fitting, binary `.ttf` emission (`head`, `hhea`, `maxp`, `OS/2`, `hmtx`, `cmap` Format 4, `loca`, `glyf`, `name`, `post`, valid table checksums and `checkSumAdjustment`), and `FontFace` verification.
- **Account Signature Library Client**: Follows the same offline-first architecture as Beuk's **My Themes** library — owner-partitioned IndexedDB (`u:<userId>` when signed in, `device` when signed out), background retry sync on reconnect, SHA-256 upload via `/api/pictures`, and seamless book installation (deduplicating or refreshing by family/signature key).
- **Signature Font Studio Modal**: React workshop component with Draw Canvas (pointer events with smooth quadratic stroke interpolation and pressure/velocity width modulation), Upload/Cleanup Panel, Live `.ttf` Specimen Preview, and Save/Download actions.
- **Style Tab Integration**: Adds the **Signature Fonts** gallery and **Title Page Signature** controls inside the Style tab, upgrades **Your Fonts** rows so signature fonts preview their actual signature glyph and include a **Download `.ttf`** button alongside Remove.
- **Editor & Export Pipeline**: Adds the **Signature** toolbar button and insertion dialog in Studio 2.0, extends the book renderer (`contentBlocksToHtml`, `frontBackHtml`, `usedUploadedFonts`, EPUB/Print CSS, and word-count exclusion) for `::: signature` blocks and Title Page signatures, adds the `.docx` signature graphic renderer, and wires Cover Maker's font list and quick signature stamp. All new UI strings will be localized across Beuk's supported language bundles.

### Security & Input Safety Safeguards
- **Owner-Scoped API & Parameterized Queries**: All `/api/signatures` endpoints require an authenticated session and scope every query to the authenticated user ID using parameterized SQL, returning `404` for unknown or other users' keys so account data cannot be enumerated or modified across users.
- **Safe File & Font Handling**: Uploaded images and SVGs are bounded in file size and rasterized onto an offscreen canvas with capped dimensions (stripping any scripts or external references from SVGs before tracing). Generated and uploaded `.ttf` payloads are verified for valid TrueType magic headers, bounded byte size, and content SHA-256 hashes before saving to the account store.
- **Safe Family Names & Markup Escaping**: Signature font family names are strictly sanitized against Beuk's safe font-family allowlist before entering CSS `@font-face` rules, and all signature labels, captions, and `aria-label` attributes are HTML-escaped across Preview, EPUB, Print, standalone HTML, and Cover Maker.
