import type { Editor } from '@tiptap/core';
import { Plugin, PluginKey, type EditorState } from '@tiptap/pm/state';
import type { Node as PMNode } from '@tiptap/pm/model';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import type * as Y from 'yjs';
import { escKey } from '@book/editor/index.js';

/* BEUK:poemmode — Poem Mode: a chapter the writer has marked as a poem.

   THE TEXT IS THE SOURCE OF TRUTH. Poem Mode is optional metadata on the
   section (docs/book-format.md):
   - mode: "verse" (absent reads as prose)
   - verseAlign: "left" | "right" (absent reads as centred)
   - stanzaGap: "tight" | "airy" (absent reads as standard)
   - stanzaKeep: false (absent reads as true — keep stanzas together in print)
   - poemBg: "parchment" | "moonlight" | "blossom" | "sage" | "dusk" | "linen"
     (absent reads as plain paper)
   - poemFont: "cormorant" | "alegreya" | "caslon" | "hand" | "script" | "typewriter"
     (absent reads as the book's body font)
   Nothing here ever mutates the chapter's text: switching Poem Mode or any
   of its controls writes only those keys in one Yjs transaction. */

export type PoemAlign = 'center' | 'left' | 'right';
export type PoemGap = 'tight' | 'normal' | 'airy';
export const POEM_BGS = ['parchment', 'moonlight', 'blossom', 'sage', 'dusk', 'linen'] as const;
export type PoemBgId = (typeof POEM_BGS)[number];
export type PoemBg = '' | PoemBgId;
export const POEM_FONTS = ['cormorant', 'alegreya', 'caslon', 'hand', 'script', 'typewriter'] as const;
export type PoemFontId = (typeof POEM_FONTS)[number];
export type PoemFont = '' | PoemFontId;
export const POEM_FONT_FAMILY: Record<PoemFontId, string> = {
  cormorant: 'Cormorant Garamond',
  alegreya: 'Alegreya',
  caslon: 'Libre Caslon Text',
  hand: 'Patrick Hand',
  script: 'Pinyon Script',
  typewriter: 'IBM Plex Mono',
};
export type PoemState = { on: boolean; ghost: string };

export type PoemCadence = {
  lines: number;
  stanzas: number;
  activeLine: number;
  activeSyllables: number;
  showSyllables: boolean;
};

/** Poem Mode belongs to a body chapter (where the chapter's own switches show: EditorMeta), never to a Part and
 *  never to front or back matter. */
export function poemCan(section: Y.Map<unknown> | null): boolean {
  if (!section) return false;
  return (section.get(escKey('kind')) || 'body') === 'body' && (section.get(escKey('type')) || 'chapter') !== 'part';
}
/** The chapter is a poem: its mode is "verse" (and it is a chapter that can be one). */
export function poemOn(section: Y.Map<unknown> | null): boolean {
  return poemCan(section) && section!.get(escKey('mode')) === 'verse';
}
/** How the poem's lines are set: "left" or "right" when stored so; anything else, or nothing, is centred. */
export function poemAlign(section: Y.Map<unknown> | null): PoemAlign {
  const v = section ? section.get(escKey('verseAlign')) : undefined;
  return v === 'left' || v === 'right' ? v : 'center';
}
/** Vertical rhythm between stanzas: "tight" or "airy" when stored so; anything else is standard ("normal"). */
export function poemGap(section: Y.Map<unknown> | null): PoemGap {
  const v = section ? section.get(escKey('stanzaGap')) : undefined;
  return v === 'tight' || v === 'airy' ? v : 'normal';
}
/** Whether print & Word keep each stanza intact across page breaks (default true; stored only when false). */
export function poemKeep(section: Y.Map<unknown> | null): boolean {
  return !(section && section.get(escKey('stanzaKeep')) === false);
}
/** Atmospheric light page background theme for the poem (absent / "" is plain paper). */
export function poemBg(section: Y.Map<unknown> | null): PoemBg {
  const v = section ? section.get(escKey('poemBg')) : undefined;
  return typeof v === 'string' && (POEM_BGS as readonly string[]).includes(v) ? (v as PoemBgId) : '';
}
/** Curated poetry typeface for the poem (absent / "" inherits the book's body font). */
export function poemFont(section: Y.Map<unknown> | null): PoemFont {
  const v = section ? section.get(escKey('poemFont')) : undefined;
  return typeof v === 'string' && (POEM_FONTS as readonly string[]).includes(v) ? (v as PoemFontId) : '';
}

/** Switch Poem Mode on or off: the section's `mode` key, in one transaction. Off removes the key; the writer's
 *  alignment, spacing, keep-together and background choices stay remembered. The text is never touched. */
export function setPoemOn(ydoc: Y.Doc, section: Y.Map<unknown>, on: boolean): void {
  if (!poemCan(section)) return;
  ydoc.transact(() => {
    if (on) section.set(escKey('mode'), 'verse');
    else section.delete(escKey('mode'));
  });
}
/** Choose how the lines are set: "left" or "right" is stored, centred is the absence of the key. One transaction. */
export function setPoemAlign(ydoc: Y.Doc, section: Y.Map<unknown>, align: PoemAlign): void {
  if (!poemCan(section)) return;
  ydoc.transact(() => {
    if (align === 'left' || align === 'right') section.set(escKey('verseAlign'), align);
    else section.delete(escKey('verseAlign'));
  });
}
/** Choose stanza spacing: "tight" or "airy" is stored, "normal" removes the key. One transaction. */
export function setPoemGap(ydoc: Y.Doc, section: Y.Map<unknown>, gap: PoemGap): void {
  if (!poemCan(section)) return;
  ydoc.transact(() => {
    if (gap === 'tight' || gap === 'airy') section.set(escKey('stanzaGap'), gap);
    else section.delete(escKey('stanzaGap'));
  });
}
/** Choose whether print/Word keeps stanzas together: false is stored, true removes the key. One transaction. */
export function setPoemKeep(ydoc: Y.Doc, section: Y.Map<unknown>, keep: boolean): void {
  if (!poemCan(section)) return;
  ydoc.transact(() => {
    if (keep) section.delete(escKey('stanzaKeep'));
    else section.set(escKey('stanzaKeep'), false);
  });
}
/** Choose the poem's archival light page background theme ("" removes the key for plain paper). One transaction. */
export function setPoemBg(ydoc: Y.Doc, section: Y.Map<unknown>, bg: PoemBg): void {
  if (!poemCan(section)) return;
  ydoc.transact(() => {
    if (bg && (POEM_BGS as readonly string[]).includes(bg)) section.set(escKey('poemBg'), bg);
    else section.delete(escKey('poemBg'));
  });
}
/** Choose a curated self-hosted poetry typeface ("" removes the key to inherit the book's body font). One transaction. */
export function setPoemFont(ydoc: Y.Doc, section: Y.Map<unknown>, font: PoemFont): void {
  if (!poemCan(section)) return;
  ydoc.transact(() => {
    if (font && (POEM_FONTS as readonly string[]).includes(font)) section.set(escKey('poemFont'), font);
    else section.delete(escKey('poemFont'));
  });
}

/* ---- live line, stanza & syllable cadence ---- */

const LATIN_RE = /[A-Za-z\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u00FF]/;
const VOWEL_GROUP_RE = /[aeiouyàáâãäåæèéêëìíîïòóôõöøùúûüýÿ]+/gi;

/** Deterministic syllable estimate for a single Latin-script word. */
function wordSyllables(raw: string): number {
  const w = raw.toLowerCase().replace(/[^a-z\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u00FF']/g, '').replace(/'/g, '');
  if (!w) return 0;
  if (w.length <= 3) return 1;
  let s = w;
  const endsWithLe = /[^aeiouy]le$/.test(s);
  if (/(?:[^laeiouy]es|[^td]ed|[^laeiouy]e)$/.test(s) && !endsWithLe) {
    s = s.replace(/(?:es|ed|e)$/, '');
  }
  s = s.replace(/^y/, '');
  const groups = s.match(VOWEL_GROUP_RE);
  return Math.max(1, groups ? groups.length : 1);
}

/** Estimate total syllables on one verse line (ignoring inline markdown marks and footnote markers). */
export function countLineSyllables(line: string): number {
  const clean = line
    .replace(/\[\^[^\]\s]+\]/g, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[*_`~|]/g, '');
  const words = clean.split(/[\s—–-]+/).filter(Boolean);
  let total = 0;
  for (const w of words) total += wordSyllables(w);
  return total;
}

const NON_VERSE_LINE_RE = /^(?:\[\^[^\]\s]+\]:|!\[[^\]]*\]\(img:|:::(?:\s|$)|\*\*\*$)/;

/** Measure live line count, stanza count, and the active line's number & syllable count from chapter text + caret offset. */
export function measurePoemCadence(text: string, caretOffset: number): PoemCadence {
  const raw = String(text || '').replace(/\r\n?/g, '\n');
  if (!raw.trim()) return { lines: 0, stanzas: 0, activeLine: 0, activeSyllables: 0, showSyllables: false };
  const rawLines = raw.split('\n');
  const clampedCaret = Math.max(0, Math.min(caretOffset, raw.length));
  let offset = 0;
  let lines = 0;
  let stanzas = 0;
  let inStanza = false;
  let activeLine = 0;
  let activeText = '';
  for (let i = 0; i < rawLines.length; i++) {
    const l = rawLines[i]!;
    const lineEnd = offset + l.length;
    const isCaretHere = clampedCaret >= offset && clampedCaret <= lineEnd;
    const trimmed = l.trim();
    if (!trimmed) {
      inStanza = false;
    } else if (!NON_VERSE_LINE_RE.test(trimmed)) {
      if (!inStanza) {
        stanzas++;
        inStanza = true;
      }
      lines++;
      if (isCaretHere) {
        activeLine = lines;
        activeText = l;
      }
    }
    offset = lineEnd + 1;
  }
  const showSyllables = activeLine > 0 && LATIN_RE.test(activeText);
  return {
    lines,
    stanzas,
    activeLine,
    activeSyllables: showSyllables ? countLineSyllables(activeText) : 0,
    showSyllables,
  };
}

/* ---- the editor's side ---- */

export const poemKey = new PluginKey<PoemState>('beukPoem');
const OFF: PoemState = { on: false, ghost: '' };

/** A chapter with no text at all: one empty paragraph (what an empty section opens as). */
export function emptyDoc(doc: PMNode): boolean {
  const first = doc.firstChild;
  return doc.childCount === 1 && !!first && first.type.name === 'paragraph' && first.content.size === 0;
}

/** Whether the editor holds a poem (the plugin's state; false for an editor without the plugin). */
export function poemState(state: EditorState): PoemState {
  return poemKey.getState(state) ?? OFF;
}

/** Whether the starter lines are showing: Poem Mode on, words to show, and no text at all. */
export function ghostShown(state: EditorState): boolean {
  const p = poemState(state);
  return p.on && !!p.ghost && emptyDoc(state.doc);
}

export function poemPlugin(): Plugin {
  return new Plugin<PoemState>({
    key: poemKey,
    state: {
      init: () => OFF,
      apply(tr, value) {
        const meta = tr.getMeta(poemKey) as PoemState | undefined;
        return meta ? { on: !!meta.on, ghost: String(meta.ghost || '') } : value;
      },
    },
    props: {
      decorations(state) {
        if (!ghostShown(state)) return null;
        const ghost = poemState(state).ghost;
        return DecorationSet.create(state.doc, [Decoration.node(0, state.doc.firstChild!.nodeSize, { class: 'ms-poem-ghost', 'data-ghost': ghost })]);
      },
      // what a screen reader is told an empty field is for (the lines are drawn by the stylesheet, which it may not read)
      attributes(state): Record<string, string> {
        return ghostShown(state) ? { 'aria-placeholder': poemState(state).ghost.replace(/\n/g, ' ') } : {};
      },
    },
  });
}

/** Tell the editor whether its chapter is a poem, and the starter lines to show while it is empty. A view-only
 *  transaction: the document is not changed, so nothing is written to the book. */
export function setEditorPoem(editor: Editor, next: PoemState): void {
  if (editor.isDestroyed) return;
  const cur = poemState(editor.state);
  if (cur.on === next.on && cur.ghost === next.ghost) return;
  editor.view.dispatch(editor.state.tr.setMeta(poemKey, next).setMeta('addToHistory', false));
}
