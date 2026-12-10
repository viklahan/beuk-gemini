import { beforeAll, describe, expect, it } from 'vitest';
import { importBook, exportBook } from '@book/editor/index.js';
import { readBook } from '@book/read.js';
import { loadClosure, stateFromBook, type Closure, type OlThread } from '../src/closure/index';
import { fixtures } from './fixtures';

type Rec = Record<string, unknown>;

function makeBook(extra: Rec = {}): Rec {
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

describe('BEUK:threaddetail — plot thread summary & Covenant entries, normalization, delete sync, export invariance', () => {
  let c: Closure;

  beforeAll(async () => {
    c = await loadClosure();
  });

  it('olNormalize caps summary at 400 chars, caps entries at 30, deduplicates, drops stale Covenant IDs, and omits empty fields', () => {
    const bibleEntries = Array.from({ length: 35 }, (_, i) => ({
      id: `be-${i + 1}`,
      type: 'character',
      name: `Character ${i + 1}`,
    }));
    const book = makeBook({
      bible: { entries: bibleEntries },
      outline: {
        threads: [
          { id: 't-plain', name: 'Plain Thread', colour: 0, summary: '   ', entries: [] },
          {
            id: 't-rich',
            name: 'Smuggling Ring',
            colour: 3,
            summary: '  ' + 'S'.repeat(500) + '  ',
            entries: [
              'be-1',
              'be-1', // dup
              'be-ghost', // stale ID not in Covenant
              ...bibleEntries.map((e) => e.id),
            ],
          },
        ],
      },
    });

    const st = stateFromBook(c, book);
    c.setState(st);
    st.bible = c.api.bibleNormalize(book.bible);
    const ol = c.api.olNormalize(book.outline, st.sections);

    expect(ol.threads).toHaveLength(2);
    const plain = ol.threads[0]!;
    expect('summary' in plain).toBe(false);
    expect('entries' in plain).toBe(false);

    const rich = ol.threads[1]!;
    expect(rich.summary?.length).toBe(c.api.OL_THREAD_SUMMARY_MAX);
    expect(rich.summary?.length).toBe(400);
    expect(rich.entries).toBeDefined();
    expect(rich.entries!.length).toBe(c.api.OL_THREAD_ENTRIES_MAX);
    expect(rich.entries!.length).toBe(30);
    expect(rich.entries).not.toContain('be-ghost');
    expect(new Set(rich.entries).size).toBe(rich.entries!.length);
  });

  it('olUpdateThread edits name, colour, summary, and entries cleanly, omitting empty summary/entries', () => {
    const book = makeBook({
      bible: {
        entries: [
          { id: 'e1', type: 'character', name: 'Mara' },
          { id: 'e2', type: 'place', name: 'Salt Quay' },
        ],
      },
      outline: {
        threads: [{ id: 'th1', name: 'Harbour', colour: 1 }],
      },
    });

    const st = stateFromBook(c, book);
    c.setState(st);
    st.bible = c.api.bibleNormalize(book.bible);
    st.outline = c.api.olNormalize(book.outline, st.sections);

    const ok = c.api.olUpdateThread('th1', {
      name: 'Harbour Debt',
      colour: 5,
      summary: 'Mara owes the salt broker three cargoes.',
      entries: ['e1', 'e2', 'missing-id'],
    });
    expect(ok).toBe(true);

    const updated = c.api.olBook().threads[0]!;
    expect(updated.name).toBe('Harbour Debt');
    expect(updated.colour).toBe(5);
    expect(updated.summary).toBe('Mara owes the salt broker three cargoes.');
    expect(updated.entries).toEqual(['e1', 'e2']);

    // Clearing summary & entries omits the optional keys cleanly
    expect(c.api.olUpdateThread('th1', { summary: '   ', entries: [] })).toBe(true);
    const cleared = c.api.olBook().threads[0]!;
    expect('summary' in cleared).toBe(false);
    expect('entries' in cleared).toBe(false);

    // Blank name or no-op patch returns false and leaves name untouched
    expect(c.api.olUpdateThread('th1', { name: '   ' })).toBe(false);
    expect(c.api.olBook().threads[0]!.name).toBe('Harbour Debt');
    expect(c.api.olUpdateThread('th1', { name: 'Harbour Debt' })).toBe(false);
  });

  it('deleting a Covenant entry strips its ID from outline threads and omits empty entries arrays, and round-trips via Yjs', () => {
    const book = makeBook({
      bible: {
        entries: [
          { id: 'e1', type: 'character', name: 'Mara' },
          { id: 'e2', type: 'character', name: 'Tomas' },
        ],
      },
      outline: {
        threads: [
          { id: 'th1', name: 'Solo Arc', colour: 0, entries: ['e1'] },
          { id: 'th2', name: 'Shared Arc', colour: 2, entries: ['e1', 'e2'] },
        ],
      },
    });

    const st = stateFromBook(c, book);
    c.setState(st);
    st.bible = c.api.bibleNormalize(book.bible);
    c.api.bibleBookArrived();
    st.outline = c.api.olNormalize(book.outline, st.sections);

    // Delete e1 through 1.0's bibleDelete
    c.api.bibleDelete('e1');

    const th1 = c.api.olBook().threads.find((t: OlThread) => t.id === 'th1')!;
    const th2 = c.api.olBook().threads.find((t: OlThread) => t.id === 'th2')!;
    expect('entries' in th1).toBe(false);
    expect(th2.entries).toEqual(['e2']);

    // Verify book schema stays valid on round-trip
    const { ydoc } = importBook({ ...book, bible: st.bible, outline: st.outline });
    const exported = exportBook(ydoc) as unknown as Rec;
    expect(readBook(exported).status).toBe('ok');
  });

  it('adding thread summaries and linked Covenant entries never alters manuscript exports (Markdown, HTML, EPUB, DOCX)', () => {
    const plain = makeBook({
      bible: { entries: [{ id: 'e1', type: 'character', name: 'Mara' }] },
      outline: { threads: [{ id: 'th1', name: 'Arc', colour: 0 }] },
    });
    const detailed = makeBook({
      bible: { entries: [{ id: 'e1', type: 'character', name: 'Mara' }] },
      outline: {
        threads: [
          {
            id: 'th1',
            name: 'Arc',
            colour: 4,
            summary: 'A complete subplot summary that lives only in the outline.',
            entries: ['e1'],
          },
        ],
      },
    });
    expect(manuscriptSnapshot(c, detailed)).toEqual(manuscriptSnapshot(c, plain));
  });
});
