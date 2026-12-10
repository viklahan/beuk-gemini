import 'fake-indexeddb/auto';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { App } from '../src/App';
import { resetSidePrefsCache } from '../src/book/sidePrefs';
import { generateDeterministic } from '../src/generators/deterministic';
import { LocaleProvider } from '../src/i18n/LocaleProvider';
import { PROMPT_SUGGESTIONS, type ImagePromptItem } from '../../src/generators/types.js';
import { fixtures } from './fixtures';

type Rec = Record<string, unknown>;

beforeAll(() => {
  const rect = { x: 0, y: 0, top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0, toJSON: () => ({}) };
  Range.prototype.getClientRects = () => ({ length: 0, item: () => null, [Symbol.iterator]: [][Symbol.iterator] }) as unknown as DOMRectList;
  Range.prototype.getBoundingClientRect = () => rect as DOMRect;
  Element.prototype.scrollIntoView = () => undefined;
  document.elementFromPoint = () => null;
});
beforeEach(() => {
  localStorage.clear();
  resetSidePrefsCache();
});
afterEach(async () => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.clear();
  for (const d of await indexedDB.databases()) {
    if (!d.name) continue;
    await new Promise<void>((res) => {
      const r = indexedDB.deleteDatabase(d.name!);
      r.onsuccess = r.onerror = r.onblocked = () => res();
    });
  }
});

const backupFile = (book: unknown) =>
  new File([JSON.stringify({ format: 'beuk-backup', version: 1, exportedAt: '2026-10-31T00:00:00.000Z', book })], 'a.beuk-backup.json', { type: 'application/json' });

async function openStudio(book: Rec) {
  render(
    <LocaleProvider initial="en">
      <App />
    </LocaleProvider>,
  );
  await waitFor(() => expect(document.getElementById('btnOpenBackup')).not.toBeNull(), { timeout: 10_000 });
  await act(async () => {
    fireEvent.change(document.querySelector('#btnOpenBackup + input')!, { target: { files: [backupFile(book)] } });
  });
  await waitFor(() => expect(document.querySelector('#manuscript .ms-editor')).not.toBeNull(), { timeout: 20_000 });
}

describe('Kerning setting & writer toolbar control', () => {
  it('hides Kerning on the writer toolbar by default, shows the full Kerning & tracking popover when enabled, and drives optical kerning, chapter headings, and selected-text tracking', async () => {
    const f = fixtures('real').find((x) => x.name === 'real/salt-road-standalone')!;
    await openStudio(structuredClone(f.book));

    expect(document.getElementById('btnKerning')).toBeNull();
    expect(document.getElementById('manuscript')!.getAttribute('data-kerning')).toBeNull();

    await act(async () => {
      fireEvent.click(document.getElementById('btnSettings2')!);
    });
    const cb = await waitFor(() => {
      const el = document.getElementById('setKerningToolbar') as HTMLInputElement | null;
      expect(el).not.toBeNull();
      return el!;
    });
    expect(cb.checked).toBe(false);
    await act(async () => {
      fireEvent.click(cb);
    });
    await act(async () => {
      fireEvent.click(document.getElementById('btnSaveSettings')!);
    });

    const btn = await waitFor(() => {
      const el = document.getElementById('btnKerning');
      expect(el).not.toBeNull();
      return el!;
    });
    expect(btn.textContent).toContain('AV');
    expect(btn.textContent).toContain('Kern');

    await act(async () => {
      fireEvent.click(btn);
    });

    // Heading specimen & initial state
    expect(document.getElementById('knPop')).not.toBeNull();
    expect(document.getElementById('knSpecimenReadout')!.textContent).toBe('Kern On · 0em');
    expect(document.querySelector('#knPop .kn-specimen')!.textContent).toContain('AV · To · Wa —');

    // Optical kerning switch toggles book-wide kerning off and updates manuscript + specimen
    const optSwitch = document.getElementById('knOpticalSwitch') as HTMLButtonElement;
    expect(optSwitch.getAttribute('aria-checked')).toBe('true');
    await act(async () => {
      fireEvent.click(optSwitch);
    });
    await waitFor(() => expect(document.getElementById('manuscript')!.getAttribute('data-kerning')).toBe('off'));
    expect(optSwitch.getAttribute('aria-checked')).toBe('false');
    expect(document.getElementById('knSpecimenReadout')!.textContent).toBe('Kern Off · 0em');

    // Chapter headings tracking updates specimen, active tile, and #chTitle
    const wideHeadingBtn = document.querySelector<HTMLButtonElement>('#knPop [data-kn-heading="wide"]')!;
    await act(async () => {
      fireEvent.click(wideHeadingBtn);
    });
    await waitFor(() => expect(wideHeadingBtn.getAttribute('aria-pressed')).toBe('true'));
    expect(document.getElementById('knSpecimenReadout')!.textContent).toBe('Kern Off · +0.07em');
    const chTitle = document.getElementById('chTitle');
    if (chTitle) expect(chTitle.getAttribute('data-title-tracking')).toBe('wide');

    // Selected text tracking: disabled when nothing is highlighted, enabled when text is highlighted
    const openTrackBtn = document.querySelector<HTMLButtonElement>('#knPop [data-kn-track="open"]')!;
    const clearTrackBtn = document.querySelector<HTMLButtonElement>('#knPop [data-kn-track="clear"]')!;
    expect(openTrackBtn.disabled).toBe(true);
    expect(clearTrackBtn.disabled).toBe(true);
    expect(document.getElementById('knSelectedHint')!.textContent).toBe('Highlight text to track');

    const host = document.getElementById('manuscript') as HTMLDivElement & {
      beukText: { read: () => { text: string; start: number; end: number }; select: (s: number, e: number) => void };
    };
    const initialText = host.beukText.read().text;
    const firstWordEnd = Math.min(8, initialText.indexOf('\n') > 0 ? initialText.indexOf('\n') : initialText.length);
    await act(async () => {
      host.beukText.select(0, firstWordEnd);
    });
    await waitFor(() => expect(openTrackBtn.disabled).toBe(false));

    // Apply Open (+0.05em) inline tracking to selection
    await act(async () => {
      fireEvent.click(openTrackBtn);
    });
    await waitFor(() => expect(host.beukText.read().text).toContain('{trk:open|'));
    expect(document.querySelector('#manuscript .ms-trk-open')).not.toBeNull();
    expect(openTrackBtn.getAttribute('aria-pressed')).toBe('true');
    expect(clearTrackBtn.disabled).toBe(false);

    // Switch preset to Display (+0.20em) without nesting
    const displayBtn = document.querySelector<HTMLButtonElement>('#knPop [data-kn-track="display"]')!;
    await act(async () => {
      fireEvent.click(displayBtn);
    });
    await waitFor(() => expect(host.beukText.read().text).toContain('{trk:display|'));
    expect(host.beukText.read().text).not.toContain('{trk:open|');

    // Clear resets cleanly back to original text
    await act(async () => {
      fireEvent.click(clearTrackBtn);
    });
    await waitFor(() => expect(host.beukText.read().text).toBe(initialText));
  }, 60_000);
});

describe('Outline tab upgrades', () => {
  it('filters chapters via search, exposes POV on cards, and adds a new chapter from Outline', async () => {
    const f = fixtures('real').find((x) => x.name === 'real/lantern-coast-book-one')!;
    await openStudio(structuredClone(f.book));
    await act(async () => {
      fireEvent.click(document.getElementById('tabBtnOutline')!);
    });
    await waitFor(() => expect(document.getElementById('olSearch')).not.toBeNull(), { timeout: 10_000 });

    const beforeCards = document.querySelectorAll('#olRoot .ol-card').length;
    expect(beforeCards).toBeGreaterThan(1);
    expect(document.querySelectorAll('#olRoot .ol-card [data-olf="pov"]').length).toBe(beforeCards);
    expect(document.querySelector('#olRoot .ol-stats-words')?.textContent).toBeTruthy();

    await act(async () => {
      fireEvent.click(document.getElementById('olAddChapter')!);
    });
    await waitFor(() => expect(document.querySelectorAll('#olRoot .ol-card').length).toBe(beforeCards + 1));

    const firstTitle = document.querySelector('#olRoot .ol-card .ol-open')!.textContent!.trim();
    const search = document.getElementById('olSearch') as HTMLInputElement;
    await act(async () => {
      fireEvent.change(search, { target: { value: firstTitle } });
    });
    await waitFor(() => expect(document.querySelectorAll('#olRoot .ol-card').length).toBeLessThan(beforeCards + 1));
    await act(async () => {
      fireEvent.click(document.getElementById('olClear')!);
    });
    await waitFor(() => expect(document.querySelectorAll('#olRoot .ol-card').length).toBe(beforeCards + 1));
  }, 60_000);
});

describe('Workshop writing & image prompt quality', () => {
  it('produces rich full-paragraph writing prompts (>= 90 words) without parroting long search queries as half the prompt', () => {
    const longSearch = 'two estranged harbor inspectors discovering a sealed ledger page inside a locked coastal warehouse right before a winter storm hits';
    const res = generateDeterministic({
      kind: 'prompts',
      count: 5,
      language: 'en',
      promptKind: 'scene',
      genre: 'maritime mystery',
      era: '1920s',
      premise: longSearch,
      seed: 'rich-scene-1',
    });
    expect(res.items.length).toBe(5);
    for (const item of res.items) {
      const promptText = (item as { prompt: string }).prompt;
      const words = promptText.trim().split(/\s+/).length;
      expect(words).toBeGreaterThanOrEqual(90);
      expect(promptText).not.toContain(longSearch);
    }
  });

  it('produces 5 distinct, full-paragraph image prompts without book-mockup or negative-word traps, and honors mood', () => {
    for (const s of PROMPT_SUGGESTIONS) {
      const res = generateDeterministic({
        kind: 'images',
        count: 5,
        language: 'en',
        imageUse: s.imageUse,
        imageMedium: s.imageMedium,
        imageMood: 'noir',
        genre: s.genre,
        era: s.era,
        premise: s.premise,
        seed: `quality-${s.id}`,
      });
      const items = res.items as ImagePromptItem[];
      expect(items.length).toBe(5);
      const uniqueTitles = new Set(items.map((x) => x.title));
      expect(uniqueTitles.size).toBe(5);
      for (const item of items) {
        const words = item.prompt.trim().split(/\s+/).length;
        expect(words).toBeGreaterThanOrEqual(95);
        expect(item.prompt).not.toMatch(/\bno text\b|\bno lettering\b|\bno watermarks\b|\bbook jacket\b|\bbook cover\b|\b6x9\b/i);
        expect(item.prompt).not.toMatch(/carrying .* that rings|resting alone on a small scrap of folded cloth/i);
      }
    }
  });
});
