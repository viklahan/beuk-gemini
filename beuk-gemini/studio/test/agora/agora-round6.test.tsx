// @vitest-environment jsdom
/**
 * Agora Part 1 — Round 6 Studio 2.0 verification suite.
 *
 * Covers:
 * - I-4: Follow stops immediately on follower's own keydown, wheel, touchmove, or
 *        manual scroll even while the followed peer is continuously typing/moving
 *        the caret; Follow's own programmatic scroll does NOT cancel Follow.
 * - M-4: Reconnect spine-status timeout fallback releases chapter sync if the
 *        spine `status` frame never arrives.
 * - M-7 + I-2: FeedbackPanel renders "<Name> · deactivated" for deleted member
 *        accounts (both comments and replies), hides the Edit button for non-authors
 *        (even the owner), and keeps Resolve & Delete visible for the owner.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import * as Y from 'yjs';
import { importBook, sectionByKey, sectionKeys, writeNoteField } from '@book/editor/index.js';
import { LocaleProvider } from '../../src/i18n/LocaleProvider';
import { ToastProvider } from '../../src/shell/Toasts';
import { attachFollowAutoCancelListeners } from '../../src/agora/AgoraHost';
import { FeedbackPanel } from '../../src/agora/FeedbackPanel';
import {
  AgoraSyncController,
  agoraSectionDocName,
  agoraSpineDocName,
  type AgoraSocketLike,
} from '../../src/agora/transport';
import {
  resetAgoraState,
  setActiveAgoraBook,
  setAgoraFeedbackOpen,
  type AgoraBookDetails,
} from '../../src/agora/index';

let mockSpine: Y.Doc | null = null;

vi.mock('../../src/book/BookProvider', () => ({
  useBook: () => ({
    spine: mockSpine,
    active: 0,
    sections: [],
    select: vi.fn(),
    book: null,
  }),
}));

function makeTestSpine(): { spine: Y.Doc; secKey: string } {
  const spine = new Y.Doc();
  importBook(
    {
      meta: { title: 'Round 6 Studio Test', author: 'Alice', language: 'en' },
      sections: [
        {
          id: 'ch-1',
          kind: 'body',
          type: 'chapter',
          title: 'Chapter 1',
          content: 'Opening prose paragraph.',
        },
      ],
    },
    spine,
  );
  const secKey = sectionKeys(spine)[0]!;
  return { spine, secKey };
}

function makeBookDetails(overrides: Partial<AgoraBookDetails> = {}): AgoraBookDetails {
  return {
    agoraBookId: 'book-r6-studio',
    manuscriptId: 'ms-r6-studio',
    ownerId: 'u-owner',
    title: 'Round 6 Studio Test',
    role: 'owner',
    readOnly: false,
    readOnlyReason: null,
    readOnlyMessage: null,
    paid: true,
    accessState: 'subscribed',
    members: [
      {
        userId: 'u-owner',
        email: 'owner@example.com',
        name: 'Alice Owner',
        role: 'owner',
        addedAt: '2026-12-01T00:00:00.000Z',
      },
    ],
    invites: [],
    maxMembers: 25,
    ...overrides,
  };
}

class FakeSocket implements AgoraSocketLike {
  readyState = 0; // CONNECTING
  sent: Array<Record<string, unknown>> = [];
  closedWith: { code?: number; reason?: string } | null = null;
  onopen: ((ev: unknown) => void) | null = null;
  onmessage: ((ev: { data: string }) => void) | null = null;
  onclose: ((ev: { code?: number; reason?: string }) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;

  open() {
    this.readyState = 1; // OPEN
    this.onopen?.({});
  }

  receive(msg: Record<string, unknown>) {
    this.onmessage?.({ data: JSON.stringify(msg) });
  }

  send(data: string) {
    this.sent.push(JSON.parse(data) as Record<string, unknown>);
  }

  close(code?: number, reason?: string) {
    this.readyState = 3; // CLOSED
    this.closedWith = { code, reason };
    this.onclose?.({ code, reason });
  }
}

describe('Agora Round 6 — Studio 2.0', () => {
  beforeEach(() => {
    resetAgoraState();
    mockSpine = null;
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    resetAgoraState();
    mockSpine = null;
  });

  it('R6-I4: Follow cancels immediately on follower keydown, wheel, touchmove, or manual scroll even during rapid programmatic scroll jumps', () => {
    const target = document.createElement('div');
    let programmatic = false;
    let cancels = 0;
    const detach = attachFollowAutoCancelListeners({
      target,
      isProgrammaticScroll: () => programmatic,
      onCancel: () => {
        cancels += 1;
      },
    });

    try {
      // Simulate followed peer typing continuously: rapid programmatic scroll events must NOT cancel Follow.
      for (let i = 0; i < 5; i++) {
        programmatic = true;
        target.dispatchEvent(new Event('scroll'));
        programmatic = false;
      }
      expect(cancels).toBe(0);

      // Modifier-only keydown does NOT cancel Follow.
      target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift' }));
      expect(cancels).toBe(0);

      // Follower presses a character key EVEN WHILE peer is actively moving caret (programmatic === true):
      // keydown is NEVER suppressed!
      programmatic = true;
      target.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }));
      expect(cancels).toBe(1);

      // Follower scrolls with mouse wheel even while programmatic === true -> ALWAYS cancels immediately.
      target.dispatchEvent(new Event('wheel'));
      expect(cancels).toBe(2);

      // Follower drags via touchmove even while programmatic === true -> ALWAYS cancels immediately.
      target.dispatchEvent(new Event('touchmove'));
      expect(cancels).toBe(3);

      // Follower drags scrollbar manually (scroll outside programmatic jump) -> cancels immediately.
      programmatic = false;
      target.dispatchEvent(new Event('scroll'));
      expect(cancels).toBe(4);
    } finally {
      detach();
    }
  });

  it('R6-M4: reconnect spine-status timeout fallback flushes chapter sync if spine status never arrives', async () => {
    vi.useFakeTimers();
    const { spine, secKey } = makeTestSpine();
    const bookId = 'book-r6-m4';
    const sockets: FakeSocket[] = [];
    const memoryStorage = new Map<string, string>();
    const storage = {
      getItem: (k: string) => memoryStorage.get(k) ?? null,
      setItem: (k: string, v: string) => {
        memoryStorage.set(k, v);
      },
      removeItem: (k: string) => {
        memoryStorage.delete(k);
      },
    };

    // Pre-mark book as hydrated so reconnect takes the spine-first gating path.
    storage.setItem(`beuk.agora.hydrated.${bookId}`, JSON.stringify(['ch-1', secKey]));

    const ctrl = new AgoraSyncController({
      agoraBookId: bookId,
      spine,
      selfUserId: 'u-owner',
      selfName: 'Alice',
      selfRole: 'owner',
      readOnly: false,
      persistLocal: false,
      storage,
      spineAuthTimeoutMs: 500,
      socketFactory: () => {
        const s = new FakeSocket();
        sockets.push(s);
        return s;
      },
    });

    try {
      ctrl.start();

      expect(sockets.length).toBe(1);
      const ws = sockets[0]!;
      ws.open();

      const sName = agoraSpineDocName(bookId);
      const cName = agoraSectionDocName(bookId, secKey);

      // Immediately after open: spine sync_step_1 sent, chapter sync_step_1 HELD waiting for spine status.
      expect(ws.sent.some((m) => m.type === 'sync_step_1' && m.documentName === sName)).toBe(true);
      expect(ws.sent.some((m) => m.type === 'sync_step_1' && m.documentName === cName)).toBe(false);

      // Server NEVER sends spine `status`. Advance past spineAuthTimeoutMs (500ms).
      vi.advanceTimersByTime(550);

      // Fallback must have re-sent spine sync_step_1 AND flushed chapter sync_step_1!
      const spineSyncs = ws.sent.filter((m) => m.type === 'sync_step_1' && m.documentName === sName);
      const chapterSyncs = ws.sent.filter((m) => m.type === 'sync_step_1' && m.documentName === cName);
      expect(spineSyncs.length).toBeGreaterThanOrEqual(2);
      expect(chapterSyncs.length).toBe(1);
    } finally {
      await ctrl.destroy();
    }
  });

  it('R6-M7 & R6-I2: FeedbackPanel renders "<Name> · deactivated" for deleted author and hides Edit for non-author owner', () => {
    const { spine, secKey } = makeTestSpine();
    const sec = sectionByKey(spine, secKey) as Y.Map<unknown>;
    spine.transact(() => {
      writeNoteField(spine, sec, 'comments', undefined, [
        {
          id: 'c-deleted-1',
          sectionKey: secKey,
          body: 'Tighten the opening dialogue.',
          category: 'note',
          authorId: 'u-deleted',
          authorName: 'Marcus Vance',
          createdAt: '2026-12-01T10:00:00.000Z',
          updatedAt: '2026-12-01T10:00:00.000Z',
          resolved: false,
          mentions: [],
          replies: [
            {
              id: 'r-deleted-1',
              authorId: 'u-deleted',
              authorName: 'Marcus Vance',
              body: 'Especially the second exchange.',
              mentions: [],
              createdAt: '2026-12-01T10:05:00.000Z',
            },
          ],
        },
        {
          id: 'c-owner-1',
          sectionKey: secKey,
          body: 'Owner self reminder.',
          category: 'note',
          authorId: 'u-owner',
          authorName: 'Alice Owner',
          createdAt: '2026-12-01T11:00:00.000Z',
          updatedAt: '2026-12-01T11:00:00.000Z',
          resolved: false,
          mentions: [],
          replies: [],
        },
      ]);
    });

    mockSpine = spine;
    setActiveAgoraBook(makeBookDetails({ role: 'owner' }));
    setAgoraFeedbackOpen(true, 'book');

    render(
      <LocaleProvider initial="en">
        <ToastProvider>
          <FeedbackPanel
            currentUserId="u-owner"
            initialDeactivatedAuthorIds={new Set(['u-deleted'])}
          />
        </ToastProvider>
      </LocaleProvider>,
    );

    // Deactivated author name + "· deactivated" appears on both the comment header and reply header.
    const deactivatedTags = screen.getAllByText(/^deactivated$/i);
    expect(deactivatedTags.length).toBe(2);
    const metaHeaders = Array.from(document.querySelectorAll('.agora-fb-card-meta'));
    const marcusHeaders = metaHeaders.filter((el) => /Marcus Vance\s*·\s*deactivated/i.test(el.textContent ?? ''));
    expect(marcusHeaders.length).toBe(2);

    // Owner sees Edit ONLY for their own comment (1 Edit button total, NOT 2).
    const editButtons = screen.getAllByRole('button', { name: /^Edit$/i });
    expect(editButtons.length).toBe(1);

    // Owner still sees Resolve and Delete on BOTH comments (2 of each).
    const resolveButtons = screen.getAllByRole('button', { name: /^Resolve$/i });
    const deleteButtons = screen.getAllByRole('button', { name: /^Delete$/i });
    expect(resolveButtons.length).toBe(2);
    expect(deleteButtons.length).toBe(2);
  });
});
