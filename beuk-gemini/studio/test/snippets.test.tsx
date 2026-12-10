import { beforeAll, describe, expect, it } from 'vitest';
import { importBook, exportBook, bodyFragment, sectionByKey, sectionKeys, posToTextOffset, textOffsetToPos } from '@book/editor/index.js';
import { readBook } from '@book/read.js';
import { loadClosure, stateFromBook, type Closure, type Note } from '../src/closure/index';
import { createChapterEditor } from '../src/editor/createEditor';
import { editorText } from '../src/editor/insert';
import { toBook } from '../src/editor/bridge';
import { insertSnippetAtCursor, snippetRefusalKey } from '../src/editor/snippets';
import { fixtures } from './fixtures';

type Rec = Record<string, unknown>;

function baseBook(extra: Rec = {}): Rec {
  const f = structuredClone(fixtures('real').find((x) => x.name === 'real/salt-road-standalone')!.book) as Rec;
  return { ...f, ...extra };
}

function manuscriptSnapshot(c: Closure, book: Rec) {
  const prev = c.getState();
  try {
    c.setState(stateFromBook(c, book));
    return {
      md: c.api.buildMarkdown(),
      html: c.api.buildStandaloneHtml(),
      epub: c.api.epubFiles().map((f) => [f.path, String(f.content)]),
      docx: c.api.buildDocxFiles().map((f) => [f.path, String(f.content)]),
    };
  } finally {
    c.setState(prev);
  }
}

describe('BEUK:snippets — persistence, verbatim cursor insertion, undo, refusals, export invariance', () => {
  let c: Closure;

  beforeAll(async () => {
    const rect = { x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0, toJSON: () => ({}) };
    Range.prototype.getClientRects = () => ({ length: 0, item: () => null, [Symbol.iterator]: [][Symbol.iterator] }) as unknown as DOMRectList;
    Range.prototype.getBoundingClientRect = () => rect as DOMRect;
    Element.prototype.scrollIntoView = () => undefined;
    document.elementFromPoint = () => null;
    c = await loadClosure();
  });

  it('nbNormalize keeps snippet: true only when true and leaves normal notes byte-identical without the key', () => {
    const sections = [{ id: 'ch1', kind: 'body', type: 'chapter', title: 'One', content: 'Hello' }];
    const out = c.api.nbNormalize(
      {
        notes: [
          { id: 'n1', title: 'Standard note', body: 'Keep quiet', snippet: false },
          { id: 'n2', title: 'Standard absent', body: 'Also quiet' },
          { id: 'n3', title: 'Callout', body: '::: letter\nDear Alice,\n:::', snippet: true },
          { id: 'n4', title: 'Truthy string', body: 'Not boolean true', snippet: 'yes' },
        ],
      },
      sections,
    );
    expect(out.notes).toHaveLength(4);
    expect('snippet' in out.notes[0]!).toBe(false);
    expect('snippet' in out.notes[1]!).toBe(false);
    expect(out.notes[2]!.snippet).toBe(true);
    expect('snippet' in out.notes[3]!).toBe(false);

    // Round-trip through Yjs importBook / exportBook preserves snippet flag and omits it when absent
    const { ydoc } = importBook(baseBook({ notebook: out }));
    const exported = exportBook(ydoc) as unknown as { notebook?: { notes: Note[] } };
    expect(exported.notebook?.notes.find((n) => n.id === 'n3')?.snippet).toBe(true);
    expect('snippet' in (exported.notebook?.notes.find((n) => n.id === 'n1') ?? {})).toBe(false);
    expect(readBook(exported).status).toBe('ok');
  });

  it('inserts snippet body verbatim at start, middle, and end of chapter, and undoes in a single step', () => {
    const book = baseBook();
    const { ydoc } = importBook(book);
    const chKey = sectionKeys(ydoc).find((k) => {
      const m = sectionByKey(ydoc, k);
      return m?.get('type') === 'chapter' && m?.get('kind') === 'body';
    })!;

    const host = document.createElement('div');
    document.body.appendChild(host);
    const frag = bodyFragment(ydoc, chKey)!;
    const ed = createChapterEditor({ element: host, fragment: frag, dir: 'ltr', lang: 'en', label: 'Chapter 1', onRefuse: () => {} });
    try {
      // Seed clean chapter text
      ed.commands.setContent('<p>Alpha Beta Gamma</p>');
      expect(editorText(ed).text).toBe('Alpha Beta Gamma');

      // 1. Insert at start (offset 0)
      ed.commands.setTextSelection(textOffsetToPos(toBook(ed.state.doc), 0));
      const rStart = insertSnippetAtCursor('::: letter\nDear friend,\n:::', { editor: ed, sectionType: () => 'chapter' });
      expect(rStart).toEqual({ ok: true });
      expect(editorText(ed).text).toBe('::: letter\nDear friend,\n:::Alpha Beta Gamma');

      // Single undo restores exact pre-insert text
      ed.commands.undo();
      expect(editorText(ed).text).toBe('Alpha Beta Gamma');

      // 2. Insert in the middle (after "Alpha ")
      ed.commands.setTextSelection(textOffsetToPos(toBook(ed.state.doc), 6));
      const rMid = insertSnippetAtCursor('«exact — text» ', { editor: ed, sectionType: () => 'chapter' });
      expect(rMid).toEqual({ ok: true });
      expect(editorText(ed).text).toBe('Alpha «exact — text» Beta Gamma');
      expect(posToTextOffset(toBook(ed.state.doc), ed.state.selection.from)).toBe(6 + '«exact — text» '.length);

      ed.commands.undo();
      expect(editorText(ed).text).toBe('Alpha Beta Gamma');

      // 3. Insert at end
      ed.commands.setTextSelection(textOffsetToPos(toBook(ed.state.doc), editorText(ed).text.length));
      const rEnd = insertSnippetAtCursor('\n\n— Fin.', { editor: ed, sectionType: () => 'chapter' });
      expect(rEnd).toEqual({ ok: true });
      expect(editorText(ed).text).toBe('Alpha Beta Gamma\n\n— Fin.');

      ed.commands.undo();
      expect(editorText(ed).text).toBe('Alpha Beta Gamma');
    } finally {
      ed.destroy();
      host.remove();
    }
  });

  it('refuses cleanly with distinct reasons for empty body, no open chapter, or generated auto section', () => {
    const book = baseBook();
    const { ydoc } = importBook(book);
    const chKey = sectionKeys(ydoc).find((k) => {
      const m = sectionByKey(ydoc, k);
      return m?.get('type') === 'chapter' && m?.get('kind') === 'body';
    })!;
    const host = document.createElement('div');
    document.body.appendChild(host);
    const ed = createChapterEditor({
      element: host,
      fragment: bodyFragment(ydoc, chKey)!,
      dir: 'ltr',
      lang: 'en',
      label: 'Chapter 1',
      onRefuse: () => {},
    });
    try {
      ed.commands.setContent('<p>Untouched prose.</p>');

      const rNoEd = insertSnippetAtCursor('Hello', { editor: null, sectionType: () => 'chapter' });
      expect(rNoEd).toEqual({ ok: false, reason: 'no-chapter' });
      expect(snippetRefusalKey('no-chapter')).toBe('sn.refusedNoChapter');

      const rAuto = insertSnippetAtCursor('Hello', { editor: ed, sectionType: () => 'toc' });
      expect(rAuto).toEqual({ ok: false, reason: 'auto' });
      expect(snippetRefusalKey('auto')).toBe('sn.refusedAuto');

      const rEmpty = insertSnippetAtCursor('', { editor: ed, sectionType: () => 'chapter' });
      expect(rEmpty).toEqual({ ok: false, reason: 'empty' });
      expect(snippetRefusalKey('empty')).toBe('sn.emptyBody');

      // Refusals never mutate editor content
      expect(editorText(ed).text).toBe('Untouched prose.');
    } finally {
      ed.destroy();
      host.remove();
    }
    expect(sectionByKey(ydoc, chKey)).toBeTruthy();
  });

  it('adding snippet flags in Notebook never alters manuscript exports (Markdown, HTML, EPUB, DOCX)', () => {
    const plain = baseBook({
      notebook: { notes: [{ id: 'n1', title: 'Note', body: 'Some research text' }] },
    });
    const withSnippets = baseBook({
      notebook: {
        notes: [
          { id: 'n1', title: 'Note', body: 'Some research text', snippet: true },
          { id: 'n2', title: 'Callout', body: '::: note\nRemember me\n:::', snippet: true },
        ],
      },
    });
    expect(manuscriptSnapshot(c, withSnippets)).toEqual(manuscriptSnapshot(c, plain));
  });
});
