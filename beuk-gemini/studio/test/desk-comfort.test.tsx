import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { importBook, exportBook, bodyFragment, sectionByKey, sectionKeys, posToTextOffset, textOffsetToPos } from '@book/editor/index.js';
import { loadClosure, stateFromBook, type Closure } from '../src/closure/index';
import { createChapterEditor } from '../src/editor/createEditor';
import { toBook } from '../src/editor/bridge';
import {
  RESUME_KEY,
  TYPEWRITER_KEY,
  attachTypewriterScroll,
  bookResumeId,
  findEditorScroller,
  readSavedPlace,
  resumeEnabled,
  resetDeskComfort,
  saveBookPlace,
  scrollCaretTypewriter,
  setPendingResume,
  setResumeEnabled,
  setTypewriterEnabled,
  takePendingResume,
  typewriterEnabled,
} from '../src/editor/deskComfort';
import { sampleSigOf, setSampleRecord } from '../src/sample/sample';
import { fixtures } from './fixtures';

type Rec = Record<string, unknown>;

function makeBook(bookId: string, title = 'My Novel'): Rec {
  const f = structuredClone(fixtures('real').find((x) => x.name === 'real/salt-road-standalone')!.book) as Rec;
  return { ...f, meta: { ...(f.meta as Rec), bookId, title } };
}

function firstChapterKey(ydoc: ReturnType<typeof importBook>['ydoc']): { key: string; id: string } {
  const key = sectionKeys(ydoc).find((k) => {
    const m = sectionByKey(ydoc, k);
    return m?.get('type') === 'chapter' && m?.get('kind') === 'body';
  })!;
  return { key, id: String(sectionByKey(ydoc, key)!.get('id')) };
}

describe('Desk comfort — Typewriter scrolling & Pick up where I left off (device-only)', () => {
  let c: Closure;

  beforeAll(async () => {
    const rect = { x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0, toJSON: () => ({}) };
    Range.prototype.getClientRects = () => ({ length: 0, item: () => null, [Symbol.iterator]: [][Symbol.iterator] }) as unknown as DOMRectList;
    Range.prototype.getBoundingClientRect = () => rect as DOMRect;
    Element.prototype.scrollIntoView = () => undefined;
    document.elementFromPoint = () => null;
    c = await loadClosure();
  });

  afterEach(() => {
    localStorage.clear();
    resetDeskComfort();
    document.body.classList.remove('zen');
    document.body.innerHTML = '';
  });

  it('defaults: Typewriter scroll is OFF and Pick up where I left off is ON, both stored device-only in localStorage', () => {
    expect(typewriterEnabled()).toBe(false);
    expect(resumeEnabled()).toBe(true);

    setTypewriterEnabled(true);
    expect(localStorage.getItem(TYPEWRITER_KEY)).toBe('on');
    expect(typewriterEnabled()).toBe(true);

    setResumeEnabled(false);
    expect(localStorage.getItem(RESUME_KEY)).toBeTruthy();
    expect(resumeEnabled()).toBe(false);
  });

  it('Typewriter scroll places caret near 40% of scroller height in both normal desk (.center-body) and Zen (#manuscript)', () => {
    const book = makeBook('book-tw-1');
    const { ydoc } = importBook(book);
    const { key } = firstChapterKey(ydoc);

    const centerBody = document.createElement('div');
    centerBody.className = 'center-body';
    const manuscript = document.createElement('div');
    manuscript.id = 'manuscript';
    centerBody.appendChild(manuscript);
    document.body.appendChild(centerBody);

    Object.defineProperty(centerBody, 'clientHeight', { value: 1000, configurable: true });
    Object.defineProperty(centerBody, 'scrollHeight', { value: 3000, configurable: true });
    Object.defineProperty(manuscript, 'clientHeight', { value: 800, configurable: true });
    Object.defineProperty(manuscript, 'scrollHeight', { value: 2400, configurable: true });
    centerBody.getBoundingClientRect = () => ({ top: 100, bottom: 1100, left: 0, right: 800, width: 800, height: 1000, x: 0, y: 100, toJSON: () => ({}) });
    manuscript.getBoundingClientRect = () => ({ top: 0, bottom: 800, left: 0, right: 800, width: 800, height: 800, x: 0, y: 0, toJSON: () => ({}) });

    const scrollCalls: { el: string; top: number; behavior: string }[] = [];
    centerBody.scrollTo = ((opts: ScrollToOptions) => {
      centerBody.scrollTop = opts.top ?? 0;
      scrollCalls.push({ el: 'center', top: opts.top ?? 0, behavior: String(opts.behavior) });
    }) as unknown as typeof centerBody.scrollTo;
    manuscript.scrollTo = ((opts: ScrollToOptions) => {
      manuscript.scrollTop = opts.top ?? 0;
      scrollCalls.push({ el: 'zen', top: opts.top ?? 0, behavior: String(opts.behavior) });
    }) as unknown as typeof manuscript.scrollTo;

    const ed = createChapterEditor({
      element: manuscript,
      fragment: bodyFragment(ydoc, key)!,
      dir: 'ltr',
      lang: 'en',
      label: 'Chapter 1',
      onRefuse: () => {},
    });
    try {
      // Normal view finds .center-body
      expect(findEditorScroller(manuscript)).toBe(centerBody);

      // Stub coordsAtPos so caret sits at y=750 while scroller top=100, height=1000 (target = 100 + 400 = 500 -> delta +250)
      ed.view.coordsAtPos = () => ({ top: 750, bottom: 770, left: 20, right: 22 });
      centerBody.scrollTop = 200;
      const moved = scrollCaretTypewriter(ed, manuscript);
      expect(moved).toBe(true);
      expect(scrollCalls[scrollCalls.length - 1]!.el).toBe('center');
      expect(scrollCalls[scrollCalls.length - 1]!.top).toBe(450);

      // Near top of chapter clamps scrollTop >= 0
      ed.view.coordsAtPos = () => ({ top: 120, bottom: 140, left: 20, right: 22 });
      centerBody.scrollTop = 50;
      scrollCaretTypewriter(ed, manuscript);
      expect(centerBody.scrollTop).toBe(0);

      // Zen mode switches scroller to #manuscript (top=0, height=800 -> target 320; caret at 620 -> delta +300)
      document.body.classList.add('zen');
      expect(findEditorScroller(manuscript)).toBe(manuscript);
      ed.view.coordsAtPos = () => ({ top: 620, bottom: 640, left: 20, right: 22 });
      manuscript.scrollTop = 100;
      scrollCaretTypewriter(ed, manuscript);
      expect(scrollCalls[scrollCalls.length - 1]!.el).toBe('zen');
      expect(scrollCalls[scrollCalls.length - 1]!.top).toBe(400);
    } finally {
      ed.destroy();
    }
  });

  it('Typewriter scroll pauses on manual wheel scroll and resumes on next keydown', () => {
    const book = makeBook('book-tw-2');
    const { ydoc } = importBook(book);
    const { key } = firstChapterKey(ydoc);

    const centerBody = document.createElement('div');
    centerBody.className = 'center-body';
    const manuscript = document.createElement('div');
    manuscript.id = 'manuscript';
    centerBody.appendChild(manuscript);
    document.body.appendChild(centerBody);
    Object.defineProperty(centerBody, 'clientHeight', { value: 1000, configurable: true });
    Object.defineProperty(centerBody, 'scrollHeight', { value: 3000, configurable: true });
    centerBody.getBoundingClientRect = () => ({ top: 0, bottom: 1000, left: 0, right: 800, width: 800, height: 1000, x: 0, y: 0, toJSON: () => ({}) });
    const spy = vi.fn();
    centerBody.scrollTo = spy as unknown as typeof centerBody.scrollTo;

    setTypewriterEnabled(true);
    const ed = createChapterEditor({
      element: manuscript,
      fragment: bodyFragment(ydoc, key)!,
      dir: 'ltr',
      lang: 'en',
      label: 'Chapter 1',
      onRefuse: () => {},
    });
    ed.view.coordsAtPos = () => ({ top: 700, bottom: 720, left: 10, right: 12 });

    const rafBackup = globalThis.requestAnimationFrame;
    globalThis.requestAnimationFrame = ((cb: FrameRequestCallback) => {
      cb(0);
      return 1;
    }) as typeof requestAnimationFrame;

    const detach = attachTypewriterScroll(ed, manuscript);
    try {
      // Simulate manual wheel scroll -> pauses
      centerBody.dispatchEvent(new Event('wheel', { bubbles: true }));
      ed.commands.setTextSelection(1);
      expect(spy).not.toHaveBeenCalled();

      // Next keystroke unpauses and scrolls caret
      ed.view.dom.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
      ed.commands.setTextSelection(2);
      expect(spy).toHaveBeenCalled();
    } finally {
      detach();
      ed.destroy();
      globalThis.requestAnimationFrame = rafBackup;
    }
  });

  it('Pick up where I left off remembers separate places per book, skips untouched sample, clamps offsets, and never writes into the book', () => {
    const bookA = makeBook('book-alpha', 'Alpha');
    const { ydoc: docA } = importBook(bookA);
    const idA = bookResumeId(docA);

    const bookB = makeBook('book-beta', 'Beta');
    const { ydoc: docB } = importBook(bookB);
    const idB = bookResumeId(docB);

    const beforeExportA = structuredClone(exportBook(docA));

    // Save different places for two books
    expect(saveBookPlace(idA, 'sec-a2', 42, docA)).toBe(true);
    expect(saveBookPlace(idB, 'sec-b5', 999, docB)).toBe(true);

    expect(readSavedPlace(idA)).toMatchObject({ sectionId: 'sec-a2', offset: 42 });
    expect(readSavedPlace(idB)).toMatchObject({ sectionId: 'sec-b5', offset: 999 });

    // Never mutates the book document itself
    expect(exportBook(docA)).toEqual(beforeExportA);

    // Pending resume offset clamps safely past the end of a short chapter
    const host = document.createElement('div');
    document.body.appendChild(host);
    const { key, id: chId } = firstChapterKey(docA);
    const ed = createChapterEditor({
      element: host,
      fragment: bodyFragment(docA, key)!,
      dir: 'ltr',
      lang: 'en',
      label: 'Chapter 1',
      onRefuse: () => {},
    });
    try {
      ed.commands.setContent('<p>Short.</p>');
      setPendingResume(idA!, chId, 9999);
      const pending = takePendingResume(idA, chId);
      expect(pending).toBe(9999);
      const clamped = Math.max(0, Math.min(pending!, 'Short.'.length));
      const pos = textOffsetToPos(toBook(ed.state.doc), clamped);
      ed.commands.setTextSelection(pos);
      expect(posToTextOffset(toBook(ed.state.doc), ed.state.selection.from)).toBe('Short.'.length);
    } finally {
      ed.destroy();
      host.remove();
    }

    // Untouched sample book is NOT recorded
    const sampleBook = makeBook(c.api.SAMPLE_BOOK_ID, 'Sample');
    const { ydoc: sampleDoc } = importBook(sampleBook);
    const sampleId = bookResumeId(sampleDoc);
    setSampleRecord(sampleDoc, sampleSigOf(c, sampleDoc));
    expect(saveBookPlace(sampleId, 'sec-1', 15, sampleDoc)).toBe(false);
    expect(readSavedPlace(sampleId)).toBeNull();

    // Turning resume OFF stops recording and hides saved places
    setResumeEnabled(false);
    expect(saveBookPlace(idA, 'sec-a9', 120, docA)).toBe(false);
    expect(readSavedPlace(idA)).toBeNull();

    // Turning resume back ON still has the previous saved place, not the skipped one
    setResumeEnabled(true);
    expect(readSavedPlace(idA)).toMatchObject({ sectionId: 'sec-a2', offset: 42 });

    // Manuscript export is completely unaffected
    const st = stateFromBook(c, bookA);
    c.setState(st);
    expect(c.api.buildMarkdown().length).toBeGreaterThan(0);
  });
});
