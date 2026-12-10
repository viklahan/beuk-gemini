import { createRequire } from 'node:module';
import { beforeAll, describe, expect, it } from 'vitest';
import { importBook, exportBook } from '@book/editor/index.js';
import { parseBackup } from '../src/book/backup';
import { loadClosure, setClosureT, stateFromBook, type Closure } from '../src/closure/index';
import { buildOutlineDocxBlob, buildOutlineMarkdown, type JsZipCtor } from '../src/export/outlineExport';
import { buildProjectArchiveBlob, buildProjectArchiveEntries } from '../src/export/projectArchive';
import enStrings from '../src/generated/packs/en.json';
import { fixtures } from './fixtures';

const req = createRequire(import.meta.url);
req('../../client/assets/vendor/jszip.min.js');
type LoadedZip = {
  files: Record<string, { dir: boolean; async: (kind: 'string' | 'uint8array') => Promise<string | Uint8Array> }>;
};
const JSZip = (globalThis as unknown as { JSZip: JsZipCtor & { loadAsync: (b: ArrayBuffer | Uint8Array) => Promise<LoadedZip> } }).JSZip;

type Rec = Record<string, unknown>;

const t = (key: string, params?: Record<string, unknown>): string => {
  let s = (enStrings as Record<string, string>)[key] ?? key;
  if (params) {
    for (const [k, v] of Object.entries(params)) s = s.replace(new RegExp(`\\{${k}\\}`, 'g'), String(v));
  }
  return s;
};

function makeRichBook(): Rec {
  const f = structuredClone(fixtures('real').find((x) => x.name === 'real/salt-road-standalone')!.book) as Rec;
  return {
    ...f,
    meta: {
      ...(f.meta as Rec),
      id: 'bk-outline-test',
      title: 'The Salt Ledger',
      subtitle: 'A Harbour Chronicle',
      author: 'A. Mercer',
    },
    bible: {
      entries: [
        { id: 'be-1', type: 'character', name: 'Mara Vance', summary: 'Harbour clerk' },
        { id: 'be-2', type: 'place', name: 'North Breakwater', summary: 'Storm wall' },
      ],
    },
    outline: {
      tags: [
        { name: 'Harbour', colour: 0 },
        { name: 'Storm', colour: 2 },
      ],
      fields: [
        { id: 'cf-1', name: 'Location', type: 'text' },
        { id: 'cf-2', name: 'Tension', type: 'select', options: ['Low', 'High'] },
      ],
      threads: [
        {
          id: 'th-1',
          name: 'Missing Manifest',
          colour: 0,
          summary: 'Three pages were torn out of the customs ledger before the gale.',
          entries: ['be-1', 'be-2'],
        },
        {
          id: 'th-2',
          name: 'Tide Bell',
          colour: 3,
          summary: 'The bell rings without a ringer whenever a wreck drifts in.',
          entries: ['be-2'],
        },
      ],
    },
    sections: [
      {
        id: 'part-1',
        kind: 'body',
        type: 'part',
        number: 'I',
        title: 'Low Water',
        content: '',
        included: true,
        synopsis: 'The harbour before the storm hits.',
      },
      {
        id: 'ch-1',
        kind: 'body',
        type: 'chapter',
        number: '1',
        title: 'The Customs Desk',
        content: 'Mara opened the ledger.\n\n* * *\n\nThe bell rang across the quay.',
        included: true,
        status: 'draft',
        pov: 'Mara',
        tags: ['Harbour', 'Storm'],
        synopsis: 'Mara finds torn pages in the salt register.',
        custom: { 'cf-1': 'Customs House', 'cf-2': 'High' },
        threads: {
          'th-1': 'Pages 14–16 are missing from the bound book.',
          'th-2': 'First faint tolling heard through the fog.',
        },
        sceneCards: [
          { at: 0, title: 'Torn Ledger', status: 'draft', pov: 'Mara', tags: ['Harbour'], synopsis: 'Inspecting the ink stains.' },
          { at: 1, title: 'Bell in Fog', status: 'outline', pov: 'Mara', tags: ['Storm'], synopsis: 'Hearing the harbour bell.' },
        ],
      },
      {
        id: 'ch-2',
        kind: 'body',
        type: 'chapter',
        number: '2',
        title: 'Cut Alternate Opening',
        content: 'Draft notes kept out of export.',
        included: false,
        status: 'idea',
        pov: 'Harbourmaster',
        tags: ['Harbour'],
        synopsis: 'Alternate scene kept for reference.',
        threads: { 'th-1': 'Mentions the missing manifest from the dock side.' },
      },
    ],
    notebook: {
      notes: [
        { id: 'n-1', title: 'Shipping Rates 1884', folder: 'Archive', body: 'Twelve shillings per cask of coarse salt.', snippet: true },
        { id: 'n-2', title: 'Shipping Rates 1884', body: 'Duplicate title gets a unique filename.' },
      ],
    },
    research: {
      files: [
        {
          id: 'r-1',
          name: 'harbour-map.txt',
          mediaType: 'text/plain',
          data: Buffer.from('NORTH BREAKWATER\nSOUTH QUAY\n', 'utf8').toString('base64'),
          bytes: 28,
        },
      ],
    },
  };
}

function makeMinimalBook(): Rec {
  const f = structuredClone(fixtures('real').find((x) => x.name === 'real/salt-road-standalone')!.book) as Rec;
  return {
    ...f,
    meta: { ...(f.meta as Rec), id: 'bk-empty-arch', title: 'Bare Book' },
    bible: { entries: [] },
    notebook: { notes: [] },
    research: { files: [] },
    outline: { tags: [], fields: [], threads: [], saved: [] },
    sections: [
      { id: 'ch-1', kind: 'body', type: 'chapter', number: '1', title: 'Only Chapter', content: 'Simple prose.', included: true },
    ],
  };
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

describe('Job B — Outline Export (Markdown & Word .docx) and Project Archive (.zip)', () => {
  let c: Closure;

  beforeAll(async () => {
    setClosureT(t);
    c = await loadClosure();
  });

  it('produces readable Markdown outline with parts, excluded marker, metadata, custom fields, scene cards, and plot threads overview', () => {
    const book = makeRichBook();
    const md = buildOutlineMarkdown(c, book, t);

    expect(md).toContain('# The Salt Ledger');
    expect(md).toContain('*A Harbour Chronicle*');
    expect(md).toContain('A. Mercer');
    expect(md).toContain('## Part I — Low Water');
    expect(md).toContain('### Chapter 1 — The Customs Desk');
    expect(md).toContain('**Status:** Draft | **POV:** Mara | **Tags:** Harbour, Storm | **Words:** 13');
    expect(md).toContain('Mara finds torn pages in the salt register.');
    expect(md).toContain('- **Location:** Customs House');
    expect(md).toContain('- **Tension:** High');
    expect(md).toContain('- **Missing Manifest:** Pages 14–16 are missing from the bound book.');
    expect(md).toContain('- **Tide Bell:** First faint tolling heard through the fog.');
    expect(md).toContain('#### Scene cards');
    expect(md).toContain('- **Scene 1 — Torn Ledger** (Status: Draft · POV: Mara · Tags: Harbour): Inspecting the ink stains.');
    expect(md).toContain('- **Scene 2 — Bell in Fog** (POV: Mara · Tags: Storm): Hearing the harbour bell.');
    expect(md).toContain('### Chapter 2 — Cut Alternate Opening [Excluded from export]');
    expect(md).toContain('## Plot threads overview');
    expect(md).toContain('### Missing Manifest');
    expect(md).toContain('Three pages were torn out of the customs ledger before the gale.');
    expect(md).toContain('**Covenant entries:** Mara Vance, North Breakwater');
    expect(md).toContain('### Tide Bell');

    // Verify ordering: Part I -> Chapter 1 -> Chapter 2 -> Plot threads overview -> Missing Manifest -> Tide Bell
    const iPart = md.indexOf('## Part I — Low Water');
    const iCh1 = md.indexOf('### Chapter 1 — The Customs Desk');
    const iCh2 = md.indexOf('### Chapter 2 — Cut Alternate Opening');
    const iThreads = md.indexOf('## Plot threads overview');
    const iTh1 = md.indexOf('### Missing Manifest');
    const iTh2 = md.indexOf('### Tide Bell');
    expect(iPart).toBeGreaterThan(-1);
    expect(iCh1).toBeGreaterThan(iPart);
    expect(iCh2).toBeGreaterThan(iCh1);
    expect(iThreads).toBeGreaterThan(iCh2);
    expect(iTh1).toBeGreaterThan(iThreads);
    expect(iTh2).toBeGreaterThan(iTh1);
  });

  it('produces a valid Word (.docx) outline via Beuk’s existing Word writer with matching content and order', async () => {
    const book = makeRichBook();
    const blob = await buildOutlineDocxBlob(c, book, t, JSZip);
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());

    expect(Object.keys(zip.files)).toEqual(
      expect.arrayContaining(['[Content_Types].xml', '_rels/.rels', 'word/document.xml', 'word/styles.xml', 'word/numbering.xml']),
    );
    const docXml = (await zip.files['word/document.xml']!.async('string')) as string;
    const plainText = docXml.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

    const expectedInOrder = [
      'The Salt Ledger',
      'Part I — Low Water',
      'Chapter 1 — The Customs Desk',
      'Mara finds torn pages in the salt register.',
      'Customs House',
      'Scene 1 — Torn Ledger',
      'Inspecting the ink stains.',
      'Chapter 2 — Cut Alternate Opening [Excluded from export]',
      'Plot threads overview',
      'Missing Manifest',
      'Mara Vance, North Breakwater',
      'Tide Bell',
    ];
    let cursor = -1;
    for (const needle of expectedInOrder) {
      const idx = plainText.indexOf(needle, cursor + 1);
      expect(idx, `expected "${needle}" after offset ${cursor}`).toBeGreaterThan(cursor);
      cursor = idx;
    }
  });

  it('builds a Project Archive (.zip) where the book backup round-trips through parseBackup, and notes & research bytes match verbatim', async () => {
    const rich = makeRichBook();
    const { ydoc: doc } = importBook(rich);
    const exportedBook = exportBook(doc) as unknown as Rec;

    const fixedDate = new Date(Date.UTC(2026, 11, 9, 12, 0, 0));
    const blob = await buildProjectArchiveBlob(c, doc, t, { now: fixedDate, JSZipCtor: JSZip });
    const zip = await JSZip.loadAsync(await blob.arrayBuffer());
    const filePaths = Object.keys(zip.files).filter((p) => !zip.files[p]!.dir).sort();

    expect(filePaths).toEqual([
      'README.txt',
      'notes/Shipping-Rates-1884-2.md',
      'notes/Shipping-Rates-1884.md',
      'outline.md',
      'research/harbour-map.txt',
      'story-bible.json',
      'the-salt-ledger-2026-12-09.beuk-backup.json',
    ]);

    // Book backup round-trips identically through Beuk's parseBackup
    const backupText = (await zip.files['the-salt-ledger-2026-12-09.beuk-backup.json']!.async('string')) as string;
    const parsed = parseBackup(backupText);
    expect(parsed).toEqual(exportedBook);

    // Outline matches buildOutlineMarkdown
    const outlineText = (await zip.files['outline.md']!.async('string')) as string;
    expect(outlineText).toBe(buildOutlineMarkdown(c, exportedBook, t));

    // Story Bible JSON holds entries
    const bibleJson = JSON.parse((await zip.files['story-bible.json']!.async('string')) as string) as { format: string; entries: { name: string }[] };
    expect(bibleJson.format).toBe('beuk-story-bible');
    expect(bibleJson.entries.map((e) => e.name)).toEqual(['Mara Vance', 'North Breakwater']);

    // Notes preserve title, metadata, and body
    const note1 = (await zip.files['notes/Shipping-Rates-1884.md']!.async('string')) as string;
    expect(note1).toContain('# Shipping Rates 1884');
    expect(note1).toContain('Folder: Archive');
    expect(note1).toContain('Snippet: yes');
    expect(note1).toContain('Twelve shillings per cask of coarse salt.');

    // Research bytes match verbatim
    const rawBytes = (await zip.files['research/harbour-map.txt']!.async('uint8array')) as Uint8Array;
    expect(Buffer.from(rawBytes).toString('utf8')).toBe('NORTH BREAKWATER\nSOUTH QUAY\n');

    // README lists every included file
    const readme = (await zip.files['README.txt']!.async('string')) as string;
    for (const p of filePaths) expect(readme).toContain(p);
  });

  it('omits empty notes/, research/, and story-bible.json when a book has none, and never mutates manuscript exports', () => {
    const empty = makeMinimalBook();
    const snapBefore = manuscriptSnapshot(c, empty);

    const entries = buildProjectArchiveEntries(c, empty, t, new Date(Date.UTC(2026, 11, 9, 12, 0, 0)));
    const paths = entries.map((e) => e.path).sort();
    expect(paths).toEqual(['README.txt', 'bare-book-2026-12-09.beuk-backup.json', 'outline.md']);

    // Pure read: manuscript export stays byte-identical
    expect(manuscriptSnapshot(c, empty)).toEqual(snapBefore);
  });
});
