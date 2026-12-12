# Prompt for Claude Code — port the "AV" kerning & tracking control into Beuk

You are in `beuk-saas` on Legion. Follow `CLAUDE.md`. Rocket is not touched. Work on a branch; Vik pushes.

## What this is

Vik built a kerning and tracking control with Gemini on 2026-12-08. Gemini built it inside **its own reconstructed studio** (`client/studio/studio.js`, `client/studio/studio.css`, a 29 KB `client/index.html`), made from a truncated copy of this repo dated about 2026-12-02. That studio does not exist in Beuk. **Do not copy Gemini's files into the repo.** Port the feature into Beuk's real code.

You are given four reference files, cut from Gemini's build, kerning and tracking code only:

- `gemini-kerning-plan.md` — Gemini's design note (the intent).
- `gemini-kerning.js.txt` — 23 blocks from `studio.js` (maps, resolvers, the popover, inline wrap/unwrap, the print and EPUB style emitters).
- `gemini-kerning.css.txt` — 55 rules (the AV button, the popover, `.trk-*`, heading tracking).
- `gemini-kerning.html.txt` — the toolbar button and popover markup.

Treat them as a specification by example, not as code to paste. They use Gemini's names, its storage shape and its own renderers.

## What Gemini's feature does

1. An **AV** button in the editor's formatting group, opening an anchored popover with a live specimen line.
2. **Optical kerning on or off, book-wide** (`design.kerning`, default on): `font-kerning: normal` + `font-feature-settings: "kern" 1` (it also turns on `liga` and `clig`), or `font-kerning: none` + `"kern" 0`.
3. **Heading tracking**, book-wide with a per-chapter override: `tight −0.02em`, `standard 0`, `open 0.06em`, `wide 0.12em`.
4. **Inline tracking on selected text**, stored in the manuscript as `[track:open]{the phrase}`, rendered as `<span class="trk-open">`: `tight −0.02em`, `snug −0.01em`, `open 0.05em`, `wide 0.12em`, `display 0.2em`.
5. The same output in the live preview, the print page and the EPUB.

## What Beuk already has — read before you write (found on main at `2639f9c1`)

- **Chapter-title tracking exists.** `theme.titleTracking` with steps `standard | open | wide` (BEUK:finetune, `src/book/schema.ts` and `fineTuneRules` in `src/book/css/bookCss.ts`). Item 3 overlaps it. Do not add a second control for the same thing. Extend Fine-tune or leave it; report what Fine-tune's steps resolve to in em beside Gemini's values.
- **No book-level kerning switch exists.** The book stylesheet sets no `font-kerning` or `font-feature-settings` for the prose.
- **No inline tracking mark exists** in the book format.
- The editor toolbar for the 2.0 studio is `studio/src/editor/EditorToolbar.tsx`. The 1.0 page is closed to new features; the book stylesheet and the EPUB closure are shared sources, so respect how `scripts/extract-closure.mjs` and the generated files are built.

Verify each of these yourself before relying on it.

## The work

**Stop after step 1 and report. Do not start step 2 until Vik has ruled on §Rulings.**

1. **Map it.** For each of the five items, name the exact place in Beuk it would live (schema field, stylesheet function, editor mark, toolbar, EPUB and print and Word paths) and what it would touch that Gemini's build never had to consider: `src/book/schema.ts` and `read.ts`, the format check, Insights and word counts, find and replace, import and the import tally, the Word export, PDF and print, shares and beta-reader pages, ARC, the MCP `get_chapter` / `update_chapter` tools and the plugin's SKILL.md, the story bible, the 15 language packs.
2. **Build what Vik approves**, smallest first: (a) the book-wide optical kerning switch, (b) the AV button and popover in the 2.0 toolbar, (c) inline tracking, (d) any change to heading tracking.
3. **Tests, failing first.** At least: a book with no kerning field renders exactly as today in the studio, EPUB and print (recorded stylesheets unchanged); kerning off emits the two declarations in all three outputs; an inline tracked run round-trips through save, reload, EPUB, print and Word; the mark never appears in word counts, plain-text export or Insights; EPUBCheck is clean; the popover is keyboard-operable with `aria-expanded` and closes on Escape.
4. **Strings** through `src/i18n/strings/*.json` and `npm run strings`; sign-off list updated. No hand edits to generated blocks.

## Rulings needed from Vik (do not guess)

1. **Inline tracking in the book format: yes or no.** It is a new mark in every manuscript. If yes: the stored form. Gemini's `[track:open]{…}` is its own invention; Beuk's format has its own conventions for inline marks, so propose the form that fits them.
2. **Heading tracking:** keep Fine-tune as it is, add a `tight` step, or add the per-chapter override.
3. **Ligatures:** Gemini's switch also forces `liga` and `clig` on. Kerning only, or both.
4. **Kerning off in EPUB:** many reading systems ignore `font-kerning`. Ship it for print and studio only, or emit it everywhere and say so in the help text.
5. **Which presets:** all five inline steps, or fewer.

## Never bring in from Gemini's archive

Its rewritten `src/` files (about 70 server files are cut-down rewrites: `src/oauth/bearer.ts` is 260 bytes against 6,617 in the repo), its `client/index.html`, `data/pglite/` (a database folder), `.aistudio/`, `language-pack/work/`, `public/assets/aistudio/`.

## Report back

Per step: what changed, the test that proves it, measured before and after, and what you did not verify.
