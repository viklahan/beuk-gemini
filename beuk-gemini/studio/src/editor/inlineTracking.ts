import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import type { TextEdit } from './insert';

/* Inline & heading tracking helpers for the expanded Kerning & tracking popover.
   Inline tracked spans are stored in chapter text as `{trk:<step>|<text>}` so they
   survive Yjs sync, backups, Undo/Redo, and exports without altering bookSchema.
   Books that never use inline tracking stay byte-for-byte unchanged everywhere. */

export type BookKerning = 'on' | 'off';
export type TitleTrackKey = 'tight' | 'standard' | 'open' | 'wide';
export type InlineTrackKey = 'tight' | 'snug' | 'open' | 'wide' | 'display';

export type TitleTrackStep = {
  key: TitleTrackKey;
  em: number;
  emLabel: string;
};

export type InlineTrackStep = {
  key: InlineTrackKey;
  em: number;
  emLabel: string;
  css: string;
};

/** Chapter heading tracking steps — matches BEUK:finetune TITLE_TRACKINGS in client/index.html. */
export const TITLE_TRACKING_STEPS: readonly TitleTrackStep[] = [
  { key: 'tight', em: -0.02, emLabel: '-0.02em' },
  { key: 'standard', em: 0, emLabel: '0em' },
  { key: 'open', em: 0.03, emLabel: '+0.03em' },
  { key: 'wide', em: 0.07, emLabel: '+0.07em' },
] as const;

export const TITLE_TRACKING_BY_KEY: Readonly<Record<TitleTrackKey, TitleTrackStep>> = {
  tight: TITLE_TRACKING_STEPS[0]!,
  standard: TITLE_TRACKING_STEPS[1]!,
  open: TITLE_TRACKING_STEPS[2]!,
  wide: TITLE_TRACKING_STEPS[3]!,
};

/** Selected-text inline tracking steps shown in the Kerning & tracking popover. */
export const INLINE_TRACKING_STEPS: readonly InlineTrackStep[] = [
  { key: 'tight', em: -0.02, emLabel: '-0.02em', css: '-0.02em' },
  { key: 'snug', em: -0.01, emLabel: '-0.01em', css: '-0.01em' },
  { key: 'open', em: 0.05, emLabel: '+0.05em', css: '0.05em' },
  { key: 'wide', em: 0.12, emLabel: '+0.12em', css: '0.12em' },
  { key: 'display', em: 0.2, emLabel: '+0.20em', css: '0.20em' },
] as const;

export const INLINE_TRACKING_BY_KEY: Readonly<Record<InlineTrackKey, InlineTrackStep>> = {
  tight: INLINE_TRACKING_STEPS[0]!,
  snug: INLINE_TRACKING_STEPS[1]!,
  open: INLINE_TRACKING_STEPS[2]!,
  wide: INLINE_TRACKING_STEPS[3]!,
  display: INLINE_TRACKING_STEPS[4]!,
};

const INLINE_TRACK_RE = /\{trk:(tight|snug|open|wide|display)\|([^{}\n]+)\}/g;

export type TrackTokenMatch = {
  start: number;
  end: number;
  innerStart: number;
  innerEnd: number;
  step: InlineTrackKey;
  inner: string;
};

export function findInlineTrackTokens(text: string): TrackTokenMatch[] {
  if (text.indexOf('{trk:') === -1) return [];
  const out: TrackTokenMatch[] = [];
  INLINE_TRACK_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = INLINE_TRACK_RE.exec(text)) !== null) {
    const step = m[1] as InlineTrackKey;
    const inner = m[2]!;
    const start = m.index;
    const end = start + m[0].length;
    const prefixLen = `{trk:${step}|`.length;
    out.push({
      start,
      end,
      innerStart: start + prefixLen,
      innerEnd: end - 1,
      step,
      inner,
    });
  }
  return out;
}

export function stripInlineTracking(text: string): string {
  if (text.indexOf('{trk:') === -1) return text;
  return text.replace(INLINE_TRACK_RE, '$2');
}

export type SelectionTrackInfo = {
  hasSelection: boolean;
  selectedChars: number;
  enclosing: TrackTokenMatch | null;
  activeStep: InlineTrackKey | null;
  hasTrackedInside: boolean;
  canApply: boolean;
  canClear: boolean;
};

/** Inspect the editor's current text + selection to drive the Selected text controls. */
export function inspectSelectionTracking(snap: TextEdit): SelectionTrackInfo {
  const from = Math.min(snap.start, snap.end);
  const to = Math.max(snap.start, snap.end);
  const tokens = findInlineTrackTokens(snap.text);

  // Check if selection/caret lies completely inside (or matches) a single tracked token
  let enclosing: TrackTokenMatch | null = null;
  for (const tok of tokens) {
    if (from >= tok.start && to <= tok.end) {
      enclosing = tok;
      break;
    }
  }

  if (enclosing) {
    const selLen = to > from ? stripInlineTracking(snap.text.slice(from, to)).trim().length : enclosing.inner.length;
    return {
      hasSelection: to > from,
      selectedChars: selLen,
      enclosing,
      activeStep: enclosing.step,
      hasTrackedInside: true,
      canApply: true,
      canClear: true,
    };
  }

  if (to <= from) {
    return {
      hasSelection: false,
      selectedChars: 0,
      enclosing: null,
      activeStep: null,
      hasTrackedInside: false,
      canApply: false,
      canClear: false,
    };
  }

  const slice = snap.text.slice(from, to);
  const cleaned = stripInlineTracking(slice);
  const hasTrackedInside = cleaned !== slice;
  const trimmedChars = cleaned.replace(/\s+/g, ' ').trim().length;

  return {
    hasSelection: true,
    selectedChars: trimmedChars,
    enclosing: null,
    activeStep: null,
    hasTrackedInside,
    canApply: trimmedChars > 0,
    canClear: hasTrackedInside,
  };
}

/** Apply or clear inline tracking on `snap` (pure text transform for single-step applyTextEdit). */
export function applyInlineTracking(snap: TextEdit, action: InlineTrackKey | 'clear'): TextEdit | null {
  const info = inspectSelectionTracking(snap);
  const from = Math.min(snap.start, snap.end);
  const to = Math.max(snap.start, snap.end);

  if (info.enclosing) {
    const tok = info.enclosing;
    if (action === 'clear') {
      const nextText = snap.text.slice(0, tok.start) + tok.inner + snap.text.slice(tok.end);
      return { text: nextText, start: tok.start, end: tok.start + tok.inner.length };
    }
    const prefix = `{trk:${action}|`;
    const replacement = `${prefix}${tok.inner}}`;
    const nextText = snap.text.slice(0, tok.start) + replacement + snap.text.slice(tok.end);
    const innerStart = tok.start + prefix.length;
    return { text: nextText, start: innerStart, end: innerStart + tok.inner.length };
  }

  if (to <= from) return null;

  const rawSlice = snap.text.slice(from, to);
  if (action === 'clear') {
    const stripped = stripInlineTracking(rawSlice);
    if (stripped === rawSlice) return null;
    const nextText = snap.text.slice(0, from) + stripped + snap.text.slice(to);
    return { text: nextText, start: from, end: from + stripped.length };
  }

  // Keep leading/trailing whitespace outside the tracked token
  const leadMatch = rawSlice.match(/^[\t ]*/);
  const trailMatch = rawSlice.match(/[\t ]*$/);
  const leadLen = leadMatch ? leadMatch[0].length : 0;
  const trailLen = trailMatch ? trailMatch[0].length : 0;
  const coreStart = from + leadLen;
  const coreEnd = to - trailLen;
  if (coreEnd <= coreStart) return null;

  const core = stripInlineTracking(snap.text.slice(coreStart, coreEnd));
  if (!core.trim()) return null;

  const prefix = `{trk:${action}|`;
  const lines = core.split('\n');
  if (lines.length === 1) {
    const safeInner = core.replace(/[{}]/g, '');
    if (!safeInner.trim()) return null;
    const replacement = `${prefix}${safeInner}}`;
    const nextText = snap.text.slice(0, coreStart) + replacement + snap.text.slice(coreEnd);
    const innerStart = coreStart + prefix.length;
    return { text: nextText, start: innerStart, end: innerStart + safeInner.length };
  }

  const wrappedLines = lines.map((line) => {
    const mLead = line.match(/^[\t ]*/)?.[0] ?? '';
    const mTrail = line.match(/[\t ]*$/)?.[0] ?? '';
    const body = line.slice(mLead.length, line.length - mTrail.length).replace(/[{}]/g, '');
    if (!body) return line;
    return `${mLead}${prefix}${body}}${mTrail}`;
  });
  const replacement = wrappedLines.join('\n');
  const nextText = snap.text.slice(0, coreStart) + replacement + snap.text.slice(coreEnd);
  return { text: nextText, start: coreStart, end: coreStart + replacement.length };
}

/* ---- ProseMirror decoration plugin: renders `{trk:<step>|...}` with live letter-spacing on the page ---- */

const trackingKey = new PluginKey('beukInlineTracking');

export function inlineTrackingPlugin(): Plugin {
  return new Plugin({
    key: trackingKey,
    props: {
      decorations(state) {
        const decos: Decoration[] = [];
        const selFrom = state.selection.from;
        const selTo = state.selection.to;

        state.doc.descendants((node, pos) => {
          if (!node.isTextblock || node.type.name === 'rawBlock') return node.type.name !== 'rawBlock';
          const blockText = node.textContent;
          if (blockText.indexOf('{trk:') === -1) return false;

          // Build offset -> ProseMirror position lookup across inline children (handles marks cleanly)
          const segs: { textOff: number; len: number; pmPos: number }[] = [];
          let off = 0;
          node.descendants((child, childPos) => {
            if (child.isText && child.text) {
              segs.push({ textOff: off, len: child.text.length, pmPos: pos + 1 + childPos });
              off += child.text.length;
            }
          });
          const toPm = (idx: number): number | null => {
            for (const s of segs) {
              if (idx >= s.textOff && idx <= s.textOff + s.len) return s.pmPos + (idx - s.textOff);
            }
            return null;
          };

          const matches = findInlineTrackTokens(blockText);
          for (const m of matches) {
            const openFrom = toPm(m.start);
            const innerFrom = toPm(m.innerStart);
            const innerTo = toPm(m.innerEnd);
            const closeTo = toPm(m.end);
            if (openFrom === null || innerFrom === null || innerTo === null || closeTo === null) continue;

            const step = INLINE_TRACKING_BY_KEY[m.step];
            decos.push(
              Decoration.inline(innerFrom, innerTo, {
                class: `ms-trk ms-trk-${step.key}`,
                style: `letter-spacing: ${step.css}`,
                'data-trk': step.key,
              }),
            );

            // Reveal subtle monospace syntax markers only when the caret sits directly on the delimiters
            const onOpen = selFrom >= openFrom && selFrom < innerFrom;
            const onClose = selTo > innerTo && selTo <= closeTo;
            const mkCls = onOpen || onClose ? 'ms-trk-mk is-vis' : 'ms-trk-mk';
            decos.push(Decoration.inline(openFrom, innerFrom, { class: mkCls }));
            decos.push(Decoration.inline(innerTo, closeTo, { class: mkCls }));
          }
          return false;
        });

        return decos.length ? DecorationSet.create(state.doc, decos) : null;
      },
    },
  });
}
