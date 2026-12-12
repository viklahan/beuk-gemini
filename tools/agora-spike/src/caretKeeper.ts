// Agora spike — THROWAWAY. Keeps MY caret where I put it when ANOTHER writer's edit rebuilds my block.
//
// Why it is needed: y-tiptap >= 3.1 persists no position migrations, so when a remote edit deletes the
// characters my caret is anchored to (paragraph -> heading, Enter before me, join with the block above)
// and re-inserts the same text as new Yjs items, my caret falls back to a heuristic and moves.
//
// The idea: nothing is stored or sent. Every client sees the whole change. Just before a remote
// transaction it notes its caret as a Yjs position plus the words on either side of it. Just after, if
// the character the caret was anchored to died, it looks only in the text this transaction wrote for the
// same words around the same spot, and puts the caret back between them. Covers remote edits, undo by
// others, offline catch-up and server-side writes alike, because it reads the change, not a hint.
// v2: the cost follows the change, not the chapter (v1 re-read the whole chapter on every remote keystroke).
import { Extension } from '@tiptap/core';
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state';
import type { EditorView } from '@tiptap/pm/view';
import { ySyncPluginKey, absolutePositionToRelativePosition, relativePositionToAbsolutePosition } from '@tiptap/y-tiptap';
import * as Y from 'yjs';

const CTX = 24; // letters of context kept on each side of the caret
const OBJ = '￼'; // an inline non-text node, so offsets match Yjs text indexes

type End = { abs: number; rel: Y.RelativePosition; left: string; right: string } | null;

export const keeperStats = { fixes: 0, kept: 0, unmapped: 0, lastMs: 0, maxMs: 0, calls: 0, totalMs: 0, searched: 0 };

const textOf = (t: Y.XmlText) => t.toDelta().map((o: { insert: unknown }) => (typeof o.insert === 'string' ? o.insert : OBJ)).join('');

// Is the Yjs character (or block) this position hangs on gone?
function dead(doc: Y.Doc, rel: Y.RelativePosition) {
  const id = rel.item ?? rel.type;
  if (!id) return false;
  try { return Y.getItem(doc.store, id).deleted; } catch { return true; }
}

// The text this transaction wrote: changed texts, plus every text inside blocks it created.
function writtenTexts(tr: Y.Transaction, frag: Y.XmlFragment): Y.XmlText[] {
  const out = new Set<Y.XmlText>();
  const isNew = (it: Y.Item) => it.id.clock >= (tr.beforeState.get(it.id.client) ?? 0);
  const inFrag = (t: Y.AbstractType<unknown>) => t === frag || (t._item !== null && Y.isParentOf(frag, t._item));
  const all = (t: Y.XmlFragment | Y.XmlElement) => {
    for (let it = t._start; it; it = it.right) {
      if (it.deleted || !(it.content instanceof Y.ContentType)) continue;
      const c = it.content.type;
      if (c instanceof Y.XmlText) out.add(c); else if (c instanceof Y.XmlElement) all(c);
    }
  };
  tr.changed.forEach((_k, t) => {
    if (!inFrag(t) || t._item?.deleted) return;
    if (t instanceof Y.XmlText) { out.add(t); return; }
    if (!(t instanceof Y.XmlFragment || t instanceof Y.XmlElement)) return;
    for (let it = t._start; it; it = it.right) {
      if (it.deleted || !isNew(it) || !(it.content instanceof Y.ContentType)) continue;
      const c = it.content.type;
      if (c instanceof Y.XmlText) out.add(c); else if (c instanceof Y.XmlElement) all(c);
    }
  });
  return [...out];
}

const commonSuffix = (a: string, b: string) => { let n = 0; while (n < a.length && n < b.length && a[a.length - 1 - n] === b[b.length - 1 - n]) n++; return n; };
const commonPrefix = (a: string, b: string) => { let n = 0; while (n < a.length && n < b.length && a[n] === b[n]) n++; return n; };

// Where in the written text do the caret's words sit again? Both sides must match in full, unless the
// new block begins (or ends) right at the caret: that is a split or a join, not a change of words.
function find(texts: Y.XmlText[], e: NonNullable<End>) {
  const hits: { t: Y.XmlText; i: number }[] = [];
  for (const t of texts) {
    const s = textOf(t);
    keeperStats.searched += s.length;
    for (let i = 0; i <= s.length; i++) {
      const l = commonSuffix(e.left, s.slice(Math.max(0, i - CTX), i));
      if (l < e.left.length && l < i) continue;
      const r = commonPrefix(e.right, s.slice(i, i + CTX));
      if (r < e.right.length && r < s.length - i) continue;
      if (l + r === 0) continue;
      hits.push({ t, i });
    }
  }
  return hits;
}

export const CaretKeeper = Extension.create<{ fragment: Y.XmlFragment }>({
  name: 'caretKeeper',
  addOptions: () => ({ fragment: null as unknown as Y.XmlFragment }),
  addProseMirrorPlugins() {
    const frag = this.options.fragment;
    const doc = frag.doc!;
    return [new Plugin({
      key: new PluginKey('caretKeeper'),
      view: (view: EditorView) => {
        const binding = () => (ySyncPluginKey.getState(view.state) as any)?.binding;
        let before: { anchor: End; head: End } | null = null;
        const remote = (tr: Y.Transaction) => tr.origin !== ySyncPluginKey && !(tr.origin instanceof Y.UndoManager && tr.local);
        const note = (pos: number): End => {
          const b = binding();
          const $p = view.state.doc.resolve(pos);
          if (!b || !$p.parent.isTextblock) return null;
          const txt = $p.parent.textBetween(0, $p.parent.content.size, undefined, OBJ);
          const off = $p.parentOffset;
          return { abs: pos, rel: absolutePositionToRelativePosition(pos, frag, b.mapping), left: txt.slice(Math.max(0, off - CTX), off), right: txt.slice(off, off + CTX) };
        };
        const onBefore = (tr: Y.Transaction) => {
          if (!remote(tr) || before) return;
          const t0 = performance.now();
          const sel = view.state.selection;
          before = { anchor: note(sel.anchor), head: sel.head === sel.anchor ? null : note(sel.head) };
          keeperStats.lastMs = performance.now() - t0;
        };
        const onAfter = (tr: Y.Transaction) => {
          if (!remote(tr) || !before) return;
          const was = before; before = null;
          const t0 = performance.now();
          const b = binding();
          let written: Y.XmlText[] | null = null;
          const place = (e: End): number | null => {
            if (!e || !b) return null;
            if (!dead(doc, e.rel)) return relativePositionToAbsolutePosition(doc, frag, e.rel, b.mapping); // Yjs's own answer
            written ??= writtenTexts(tr, frag);
            const hits = find(written, e);
            if (hits.length === 0) { keeperStats.unmapped++; return null; }
            let best: number | null = null;
            for (const h of hits) { // several equal matches: the one nearest where the caret was
              const p = relativePositionToAbsolutePosition(doc, frag, Y.createRelativePositionFromTypeIndex(h.t, h.i, -1), b.mapping);
              if (p !== null && (best === null || Math.abs(p - e.abs) < Math.abs(best - e.abs))) best = p;
            }
            return best;
          };
          const a = place(was.anchor);
          const h = was.head ? place(was.head) : a;
          keeperStats.lastMs += performance.now() - t0;
          keeperStats.maxMs = Math.max(keeperStats.maxMs, keeperStats.lastMs);
          keeperStats.calls++; keeperStats.totalMs += keeperStats.lastMs;
          if (a === null) return;
          const sel = view.state.selection;
          const na = a, nh = h ?? a;
          if (na === sel.anchor && nh === sel.head) { keeperStats.kept++; return; }
          const max = view.state.doc.content.size;
          if (na < 0 || nh < 0 || na > max || nh > max) return;
          view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, na, nh)).setMeta('addToHistory', false));
          keeperStats.fixes++;
        };
        doc.on('beforeTransaction', onBefore);
        doc.on('afterTransaction', onAfter);
        return { destroy: () => { doc.off('beforeTransaction', onBefore); doc.off('afterTransaction', onAfter); } };
      },
    })];
  },
});
