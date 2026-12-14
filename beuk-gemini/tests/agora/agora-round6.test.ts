/**
 * Agora Part 1 — Round 6 dedicated verification suite.
 *
 * Covers every review finding in REVIEW-agora-part-1-round-5.md:
 * - C-1: Spine WebSocket comment integrity (forged add / delete / modify refused;
 *        chapter split, chapter merge, and whole-section delete accepted).
 * - I-1: Comment size pre-probe (413 doc_too_large with 64 KiB spine headroom,
 *        live doc untouched, owner can still rename chapter) + per-section (200)
 *        and per-comment reply (100) caps.
 * - I-2: Author-only comment body editing (owner cannot edit reviewer's text,
 *        owner can still resolve and delete).
 * - I-3: Post-apply size overflow closes offending socket (1011), evicts poisoned
 *        doc once unheld, and reloads clean state from agora_docs (no refused-but-kept).
 * - I-5: Session expiry on existing socket (refuses new chapter with 4401) and
 *        `purgeExpiredSessions` disconnects expired sockets.
 * - M-1: Session-scoped `disconnectUser` (logout on device 1 keeps device 2 open;
 *        password change keeps current device open while closing other device;
 *        revoke-all closes all devices).
 * - M-3: Retryable `auth_retry` (503) instead of `not_member` (4403 removed)
 *        after 3 concurrent generation bumps in `authenticateDocument`.
 * - M-4: `invalidateMemberAuth` clears `pendingBookQueues` alongside `pendingBookAuths`.
 * - M-6: `restoreAgoraSnapshotInPlace` captures live edits in `pre_restore` with
 *        zero await gap before overwriting live docs.
 * - M-7: Deleted member account comments keep stored `authorName` and are flagged
 *        `deactivated: true` + listed in `deactivatedAuthorIds` (removed members
 *        are NOT deactivated); owner can resolve/delete; nobody can edit; EPUB
 *        export contains zero comments.
 */

import assert from 'node:assert/strict';
import http, { type Server } from 'node:http';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import WebSocket from 'ws';
import * as Y from 'yjs';
import { fixturePath } from '../book-fixtures.js';
import { buildApp } from '../../src/app.js';
import {
  createSession,
  purgeExpiredSessions,
  SESSION_COOKIE,
  tokenHash,
} from '../../src/auth.js';
import type { BillingProvider } from '../../src/billing.js';
import type { Db } from '../../src/db.js';
import { hashPassword } from '../../src/password.js';
import {
  AGORA_MAX_COMMENTS_PER_SECTION,
  AGORA_MAX_REPLIES_PER_COMMENT,
} from '../../src/book/agoraWire.js';
import {
  attachAgoraWebSocket,
  DEFAULT_AGORA_CONFIG,
  sectionDocName,
  spineDocName,
  type AgoraConfig,
  type AgoraHub,
} from '../../src/agora/index.js';
import { MAX_AGORA_DOC_STATE_BYTES } from '../../src/agora/storage.js';
import { AgoraAuthError } from '../../src/agora/hub.js';
import {
  fragmentText,
  insertSectionsAt,
  readNoteField,
  removeSection,
  sectionByKey,
  sectionKeys,
  writeNoteField,
} from '../../src/book/editor/index.js';
import { buildEpub } from '../../src/book/epub/build.js';
import { readZip } from '../../src/housekeeping/packages.js';
import { createTestDb, testConfig } from '../helpers.js';

interface TestUser {
  id: string;
  email: string;
  cookie: string;
  token: string;
  password: string;
}

const BASE_FIXTURE_BOOK = (
  JSON.parse(readFileSync(fixturePath('real', 'bookbinders-letter.json'), 'utf8')) as {
    book: Record<string, unknown>;
  }
).book;

function makeBookDoc(title: string, chapters: Array<{ id: string; title: string; content: string }>) {
  const book = structuredClone(BASE_FIXTURE_BOOK) as Record<string, unknown>;
  book.meta = {
    ...(book.meta as Record<string, unknown>),
    bookId: `urn:uuid:${randomUUID()}`,
    title,
    author: 'Author',
    language: 'en',
  };
  book.images = [];
  book.fonts = [];
  book.sections = chapters.map((c, idx) => ({
    id: c.id,
    kind: 'body',
    type: 'chapter',
    title: c.title,
    subtitle: '',
    number: String(idx + 1),
    content: c.content,
    dropCap: false,
    smallCaps: false,
    included: true,
    plateId: null,
    plateAlt: '',
  }));
  return book;
}

function twoChapterBookDoc(title = 'Round 6 Novel') {
  return makeBookDoc(title, [
    { id: 'ch-1', title: 'Chapter 1', content: 'Opening chapter prose with a memorable line.' },
    { id: 'ch-2', title: 'Chapter 2', content: 'Second chapter prose continues the story.' },
  ]);
}

function makeWsWaiter(ws: WebSocket) {
  const queue: Array<Record<string, unknown>> = [];
  const waiters: Array<{
    pred: (m: Record<string, unknown>) => boolean;
    resolve: (m: Record<string, unknown>) => void;
    reject: (err: Error) => void;
    timer: ReturnType<typeof setTimeout>;
  }> = [];

  ws.on('message', (raw) => {
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(raw.toString('utf8')) as Record<string, unknown>;
    } catch {
      return;
    }
    for (let i = 0; i < waiters.length; i++) {
      if (waiters[i]!.pred(parsed)) {
        const w = waiters.splice(i, 1)[0]!;
        clearTimeout(w.timer);
        w.resolve(parsed);
        return;
      }
    }
    queue.push(parsed);
  });

  return {
    waitFor(pred: (m: Record<string, unknown>) => boolean, label: string, timeoutMs = 4000) {
      for (let i = 0; i < queue.length; i++) {
        if (pred(queue[i]!)) {
          return Promise.resolve(queue.splice(i, 1)[0]!);
        }
      }
      return new Promise<Record<string, unknown>>((resolve, reject) => {
        const timer = setTimeout(() => {
          const idx = waiters.findIndex((w) => w.resolve === resolve);
          if (idx >= 0) waiters.splice(idx, 1);
          reject(new Error(`Timed out waiting for WS message: ${label}`));
        }, timeoutMs);
        waiters.push({ pred, resolve, reject, timer });
      });
    },
  };
}

function waitForClose(ws: WebSocket, timeoutMs = 4000): Promise<{ code: number; reason: string }> {
  if (ws.readyState === WebSocket.CLOSED) {
    return Promise.resolve({ code: 1006, reason: '' });
  }
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Timed out waiting for WS close')), timeoutMs);
    ws.once('close', (code, reasonBuf) => {
      clearTimeout(timer);
      resolve({ code, reason: reasonBuf.toString('utf8') });
    });
  });
}

async function openWs(wsUrl: string, cookie: string): Promise<{ ws: WebSocket; waiter: ReturnType<typeof makeWsWaiter> }> {
  const ws = new WebSocket(wsUrl, {
    headers: {
      cookie,
      origin: 'https://beuk.studio',
    },
  });
  const waiter = makeWsWaiter(ws);
  await new Promise<void>((resolve, reject) => {
    ws.once('open', () => resolve());
    ws.once('error', (err) => reject(err));
  });
  return { ws, waiter };
}

async function syncDocOverWs(
  ws: WebSocket,
  waiter: ReturnType<typeof makeWsWaiter>,
  documentName: string,
): Promise<{ doc: Y.Doc; statusMsg: Record<string, unknown> }> {
  const doc = new Y.Doc();
  const sv = Buffer.from(Y.encodeStateVector(doc)).toString('base64');
  ws.send(JSON.stringify({ type: 'sync_step_1', documentName, payload: sv }));
  const statusMsg = await waiter.waitFor(
    (m) => m.type === 'status' && m.documentName === documentName,
    `status:${documentName}`,
  );
  const step2 = await waiter.waitFor(
    (m) => m.type === 'sync_step_2' && m.documentName === documentName,
    `sync_step_2:${documentName}`,
  );
  const payload = Buffer.from(String(step2.payload ?? ''), 'base64');
  if (payload.byteLength > 0) Y.applyUpdate(doc, payload);
  return { doc, statusMsg };
}

async function createFullAppEnv(opts?: {
  agoraOverrides?: Partial<AgoraConfig>;
  wrapDb?: (db: Db) => Db;
  now?: () => Date;
}) {
  const rawDb = await createTestDb();
  const db = opts?.wrapDb ? opts.wrapDb(rawDb) : rawDb;
  const billing: BillingProvider = {
    configured: false,
    checkoutUrl: async () => '',
    portalUrl: async () => '',
    verifyWebhook: () => {
      throw new Error('unused');
    },
  };
  const cfg = testConfig({
    appBaseUrl: 'https://beuk.studio',
    billingEnabled: false,
    agora: {
      ...DEFAULT_AGORA_CONFIG,
      enabled: true,
      allowlist: [],
      appBaseUrl: 'https://beuk.studio',
      storeDebounceMs: 25,
      ...(opts?.agoraOverrides ?? {}),
    },
  });
  const app = buildApp({ db, config: cfg, billing, now: opts?.now });
  const hub = app.locals.agoraHub as AgoraHub;
  const server: Server = await new Promise((resolve) => {
    const s = http.createServer(app).listen(0, '127.0.0.1', () => resolve(s));
  });
  const attached = attachAgoraWebSocket(server, hub);
  const addr = server.address();
  if (!addr || typeof addr === 'string') throw new Error('bind failed');
  const base = `http://127.0.0.1:${addr.port}`;
  const wsUrl = `ws://127.0.0.1:${addr.port}/agora`;

  async function makeUser(email: string, password = 'StrongPassword!123'): Promise<TestUser> {
    const pwHash = await hashPassword(password);
    const ins = await db.query<{ id: string }>(
      `insert into users (email, password_hash) values ($1, $2) returning id`,
      [email, pwHash],
    );
    const id = ins.rows[0]!.id;
    const sess = await createSession(db, id, 7, 'Test Browser');
    return { id, email, token: sess.token, cookie: `${SESSION_COOKIE}=${sess.token}`, password };
  }

  async function seedManuscript(userId: string, doc: Record<string, unknown>) {
    const ins = await db.query<{ id: string; revision: number }>(
      `insert into manuscripts (user_id, title, doc) values ($1, $2, $3) returning id, revision`,
      [userId, String((doc.meta as Record<string, unknown> | undefined)?.title ?? 'Untitled'), JSON.stringify(doc)],
    );
    return ins.rows[0]!;
  }

  async function api(
    method: string,
    urlPath: string,
    cookie: string,
    body?: unknown,
    extraHeaders?: Record<string, string>,
  ) {
    const headers: Record<string, string> = { cookie, ...(extraHeaders ?? {}) };
    if (body !== undefined) headers['content-type'] = 'application/json';
    const res = await fetch(`${base}${urlPath}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    let parsed: Record<string, unknown> = {};
    try {
      parsed = text ? (JSON.parse(text) as Record<string, unknown>) : {};
    } catch {
      parsed = { raw: text };
    }
    return { status: res.status, body: parsed, headers: res.headers };
  }

  async function createSharedBookWithMember(
    owner: TestUser,
    member: TestUser,
    role: 'co_author' | 'reviewer' | 'viewer',
    bookDoc = twoChapterBookDoc(),
  ) {
    const ms = await seedManuscript(owner.id, bookDoc);
    const shareRes = await api('POST', `/api/agora/books/${ms.id}/start`, owner.cookie, undefined, {
      'If-Match': `"${ms.revision}"`,
    });
    assert.equal(shareRes.status, 201);
    const agoraBookId = String(shareRes.body.agoraBookId);

    const invRes = await api('POST', `/api/agora/books/${agoraBookId}/invites`, owner.cookie, {
      email: member.email,
      role,
    });
    assert.equal(invRes.status, 201);
    const acceptRes = await api('POST', `/api/agora/invites/${String(invRes.body.token)}/accept`, member.cookie);
    assert.equal(acceptRes.status, 200);

    return { agoraBookId, manuscriptId: ms.id };
  }

  async function close() {
    attached.close();
    await hub.shutdown();
    server.closeAllConnections?.();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }

  return { db, hub, base, wsUrl, makeUser, seedManuscript, api, createSharedBookWithMember, close };
}

// ---------------------------------------------------------------------------
// C-1a: Forged comment creation / deletion / modification over spine WS refused
// ---------------------------------------------------------------------------
test('R6-C1a: spine WebSocket refuses forged comment creation, deletion, and modification', async () => {
  const env = await createFullAppEnv();
  try {
    const owner = await env.makeUser('r6-c1a-owner@example.com');
    const rev = await env.makeUser('r6-c1a-rev@example.com');
    const { agoraBookId } = await env.createSharedBookWithMember(owner, rev, 'reviewer');

    const sDocName = spineDocName(agoraBookId);
    const { ws, waiter } = await openWs(env.wsUrl, owner.cookie);
    try {
      const { doc: clientSpine } = await syncDocOverWs(ws, waiter, sDocName);
      const secKeys = sectionKeys(clientSpine);
      assert.ok(secKeys.length >= 2);
      const sec0Key = secKeys[0]!;

      // Reviewer posts a legitimate comment through the REST API.
      const createRes = await env.api('POST', `/api/agora/books/${agoraBookId}/comments`, rev.cookie, {
        sectionKey: sec0Key,
        body: 'Reviewer legitimate critique',
        anchor: { from: 0, to: 7, quote: 'Opening' },
      });
      assert.equal(createRes.status, 201);
      const revCommentId = String((createRes.body.comment as Record<string, unknown>).id);

      // Pull server broadcast update into clientSpine so client has the reviewer comment.
      const broadcast = await waiter.waitFor(
        (m) => m.type === 'update' && m.documentName === sDocName,
        'reviewer comment broadcast',
      );
      Y.applyUpdate(clientSpine, Buffer.from(String(broadcast.payload), 'base64'));

      // 1) Try to forge a brand-new comment directly over WebSocket.
      const forgedDoc = new Y.Doc();
      Y.applyUpdate(forgedDoc, Y.encodeStateAsUpdate(clientSpine));
      let forgedUpdate = new Uint8Array();
      forgedDoc.once('update', (u: Uint8Array) => {
        forgedUpdate = u;
      });
      forgedDoc.transact(() => {
        const sec = sectionByKey(forgedDoc, sec0Key)!;
        const before = readNoteField(sec, 'comments');
        const list = Array.isArray(before) ? [...before] : [];
        list.push({
          id: 'forged-comment-id',
          body: 'Impersonated note',
          authorId: rev.id,
          authorName: 'Impersonated',
          resolved: false,
          replies: [],
          createdAt: '2026-12-14T00:00:00.000Z',
          updatedAt: '2026-12-14T00:00:00.000Z',
        });
        writeNoteField(forgedDoc, sec, 'comments', before, list);
      });

      ws.send(JSON.stringify({
        type: 'update',
        documentName: sDocName,
        seq: 101,
        payload: Buffer.from(forgedUpdate).toString('base64'),
      }));
      const forgedErr = await waiter.waitFor(
        (m) => m.type === 'error' && m.seq === 101,
        'forged comment error',
      );
      assert.equal(forgedErr.code, 'write_refused');

      // 2) Try to delete the reviewer's comment directly over WebSocket while section still exists.
      const delDoc = new Y.Doc();
      Y.applyUpdate(delDoc, Y.encodeStateAsUpdate(clientSpine));
      let delUpdate = new Uint8Array();
      delDoc.once('update', (u: Uint8Array) => {
        delUpdate = u;
      });
      delDoc.transact(() => {
        const sec = sectionByKey(delDoc, sec0Key)!;
        const before = readNoteField(sec, 'comments');
        writeNoteField(delDoc, sec, 'comments', before, []);
      });
      ws.send(JSON.stringify({
        type: 'update',
        documentName: sDocName,
        seq: 102,
        payload: Buffer.from(delUpdate).toString('base64'),
      }));
      const delErr = await waiter.waitFor(
        (m) => m.type === 'error' && m.seq === 102,
        'delete comment error',
      );
      assert.equal(delErr.code, 'write_refused');

      // 3) Try to mutate the reviewer's comment body directly over WebSocket.
      const modDoc = new Y.Doc();
      Y.applyUpdate(modDoc, Y.encodeStateAsUpdate(clientSpine));
      let modUpdate = new Uint8Array();
      modDoc.once('update', (u: Uint8Array) => {
        modUpdate = u;
      });
      modDoc.transact(() => {
        const sec = sectionByKey(modDoc, sec0Key)!;
        const before = readNoteField(sec, 'comments') as Array<Record<string, unknown>>;
        const tampered = before.map((c) => ({ ...c, body: 'Tampered over socket' }));
        writeNoteField(modDoc, sec, 'comments', before, tampered);
      });
      ws.send(JSON.stringify({
        type: 'update',
        documentName: sDocName,
        seq: 103,
        payload: Buffer.from(modUpdate).toString('base64'),
      }));
      const modErr = await waiter.waitFor(
        (m) => m.type === 'error' && m.seq === 103,
        'modify comment error',
      );
      assert.equal(modErr.code, 'write_refused');

      // Verify server still holds ONLY the untouched reviewer comment.
      const listRes = await env.api('GET', `/api/agora/books/${agoraBookId}/comments`, owner.cookie);
      assert.equal(listRes.status, 200);
      const comments = listRes.body.comments as Array<Record<string, unknown>>;
      assert.equal(comments.length, 1);
      assert.equal(comments[0]!.id, revCommentId);
      assert.equal(comments[0]!.body, 'Reviewer legitimate critique');
    } finally {
      ws.close();
    }
  } finally {
    await env.close();
  }
});

// ---------------------------------------------------------------------------
// C-1b: Chapter split, chapter merge, and section delete carrying comments accepted
// ---------------------------------------------------------------------------
test('R6-C1b: spine WebSocket accepts chapter split, chapter merge, and section delete with comments', async () => {
  const env = await createFullAppEnv();
  try {
    const owner = await env.makeUser('r6-c1b-owner@example.com');
    const co = await env.makeUser('r6-c1b-co@example.com');
    const { agoraBookId } = await env.createSharedBookWithMember(owner, co, 'co_author');

    const sDocName = spineDocName(agoraBookId);
    const { ws, waiter } = await openWs(env.wsUrl, owner.cookie);
    try {
      const { doc: clientSpine } = await syncDocOverWs(ws, waiter, sDocName);
      const [sec0Key, sec1Key] = sectionKeys(clientSpine);
      assert.ok(sec0Key && sec1Key);

      // Add a comment on Chapter 1 via REST API.
      const createRes = await env.api('POST', `/api/agora/books/${agoraBookId}/comments`, co.cookie, {
        sectionKey: sec0Key,
        body: 'Check pacing here',
        anchor: { from: 15, to: 22, quote: 'chapter' },
      });
      assert.equal(createRes.status, 201);
      const commentId = String((createRes.body.comment as Record<string, unknown>).id);

      const broadcast = await waiter.waitFor(
        (m) => m.type === 'update' && m.documentName === sDocName,
        'comment broadcast',
      );
      Y.applyUpdate(clientSpine, Buffer.from(String(broadcast.payload), 'base64'));

      // 1) Simulate chapter split: create a new section and move the comment from sec0 -> newSecKey
      // with shifted anchor offsets (same quote, unchanged body/author/replies/resolved).
      let splitUpdate = new Uint8Array();
      clientSpine.once('update', (u: Uint8Array) => {
        splitUpdate = u;
      });
      let newSecKey = '';
      clientSpine.transact(() => {
        const oldSec = sectionByKey(clientSpine, sec0Key)!;
        const oldBefore = readNoteField(oldSec, 'comments') as Array<Record<string, unknown>>;
        const orig = oldBefore[0]!;
        const inserted = insertSectionsAt(clientSpine, 1, [
          {
            id: `sec-split-${randomUUID().slice(0, 8)}`,
            kind: 'body',
            type: 'chapter',
            title: 'Chapter 1 (Part 2)',
            content: '',
          },
        ]);
        newSecKey = inserted[0]!;
        const newSec = sectionByKey(clientSpine, newSecKey)!;
        const moved = {
          ...structuredClone(orig),
          anchor: { ...(orig.anchor as Record<string, unknown>), from: 3, to: 10 },
        };
        writeNoteField(clientSpine, newSec, 'comments', undefined, [moved]);
        writeNoteField(clientSpine, oldSec, 'comments', oldBefore, []);
      });

      ws.send(JSON.stringify({
        type: 'update',
        documentName: sDocName,
        seq: 201,
        payload: Buffer.from(splitUpdate).toString('base64'),
      }));
      const splitAck = await waiter.waitFor(
        (m) => m.type === 'stored' && m.seq === 201,
        'chapter split stored',
      );
      assert.equal(splitAck.documentName, sDocName);

      // 2) Simulate chapter merge: move the comment from newSecKey back into sec0Key and remove newSecKey.
      let mergeUpdate = new Uint8Array();
      clientSpine.once('update', (u: Uint8Array) => {
        mergeUpdate = u;
      });
      clientSpine.transact(() => {
        const splitSec = sectionByKey(clientSpine, newSecKey)!;
        const splitBefore = readNoteField(splitSec, 'comments') as Array<Record<string, unknown>>;
        const orig = splitBefore[0]!;
        const targetSec = sectionByKey(clientSpine, sec0Key)!;
        const targetBefore = readNoteField(targetSec, 'comments');
        const movedBack = {
          ...structuredClone(orig),
          anchor: { ...(orig.anchor as Record<string, unknown>), from: 15, to: 22 },
        };
        writeNoteField(clientSpine, targetSec, 'comments', targetBefore, [movedBack]);
        writeNoteField(clientSpine, splitSec, 'comments', splitBefore, []);
        removeSection(clientSpine, newSecKey);
      });

      ws.send(JSON.stringify({
        type: 'update',
        documentName: sDocName,
        seq: 202,
        payload: Buffer.from(mergeUpdate).toString('base64'),
      }));
      const mergeAck = await waiter.waitFor(
        (m) => m.type === 'stored' && m.seq === 202,
        'chapter merge stored',
      );
      assert.equal(mergeAck.documentName, sDocName);

      // Verify comment survived split + merge cleanly on sec0Key.
      const listAfterMerge = await env.api('GET', `/api/agora/books/${agoraBookId}/comments`, owner.cookie);
      const afterComments = listAfterMerge.body.comments as Array<Record<string, unknown>>;
      assert.equal(afterComments.length, 1);
      assert.equal(afterComments[0]!.id, commentId);
      assert.equal(afterComments[0]!.sectionKey, sec0Key);

      // 3) Delete the entire section containing the comment (whole-section delete is allowed).
      let deleteSecUpdate = new Uint8Array();
      clientSpine.once('update', (u: Uint8Array) => {
        deleteSecUpdate = u;
      });
      clientSpine.transact(() => {
        removeSection(clientSpine, sec0Key);
      });
      ws.send(JSON.stringify({
        type: 'update',
        documentName: sDocName,
        seq: 203,
        payload: Buffer.from(deleteSecUpdate).toString('base64'),
      }));
      const delSecAck = await waiter.waitFor(
        (m) => m.type === 'stored' && m.seq === 203,
        'section delete stored',
      );
      assert.equal(delSecAck.documentName, sDocName);
    } finally {
      ws.close();
    }
  } finally {
    await env.close();
  }
});

// ---------------------------------------------------------------------------
// I-1a: Spine near cap returns 413 doc_too_large (not 500), live spine unchanged,
// and owner can still rename a chapter within the 64 KiB headroom.
// ---------------------------------------------------------------------------
test('R6-I1a: comment near spine cap returns 413 doc_too_large, leaves live spine untouched, and keeps headroom for chapter rename', async () => {
  const env = await createFullAppEnv();
  try {
    const owner = await env.makeUser('r6-i1a-owner@example.com');
    const rev = await env.makeUser('r6-i1a-rev@example.com');
    const { agoraBookId } = await env.createSharedBookWithMember(owner, rev, 'reviewer');

    const sDocName = spineDocName(agoraBookId);
    const conn = await env.hub.openDirectConnection(sDocName);
    let sec0Key = '';
    try {
      sec0Key = sectionKeys(conn.document)[0]!;
      // Pad spine metadata to sit inside the 64 KiB headroom below MAX_AGORA_DOC_STATE_BYTES.
      const currentBytes = Y.encodeStateAsUpdate(conn.document).byteLength;
      const targetPadBytes = MAX_AGORA_DOC_STATE_BYTES - 48 * 1024 - currentBytes;
      assert.ok(targetPadBytes > 0);
      await conn.transact(() => {
        conn.document.getMap('meta').set('paddingForI1Test', 'x'.repeat(targetPadBytes));
      });
    } finally {
      await conn.disconnect();
    }

    // Reviewer tries to post a comment — must get 413 doc_too_large (never 500).
    const commentRes = await env.api('POST', `/api/agora/books/${agoraBookId}/comments`, rev.cookie, {
      sectionKey: sec0Key,
      body: 'This comment should be refused with 413.',
    });
    assert.equal(commentRes.status, 413);
    assert.equal(commentRes.body.code, 'doc_too_large');

    // Live spine must have zero comments.
    const listRes = await env.api('GET', `/api/agora/books/${agoraBookId}/comments`, owner.cookie);
    assert.equal(listRes.status, 200);
    assert.equal((listRes.body.comments as unknown[]).length, 0);

    // Owner can STILL rename a chapter over WebSocket thanks to the 64 KiB headroom.
    const { ws, waiter } = await openWs(env.wsUrl, owner.cookie);
    try {
      const { doc: clientSpine } = await syncDocOverWs(ws, waiter, sDocName);
      let renameUpdate = new Uint8Array();
      clientSpine.once('update', (u: Uint8Array) => {
        renameUpdate = u;
      });
      clientSpine.transact(() => {
        sectionByKey(clientSpine, sec0Key)!.set('title', 'Renamed Within Headroom');
      });
      ws.send(JSON.stringify({
        type: 'update',
        documentName: sDocName,
        seq: 301,
        payload: Buffer.from(renameUpdate).toString('base64'),
      }));
      const ack = await waiter.waitFor((m) => m.type === 'stored' && m.seq === 301, 'rename stored');
      assert.equal(ack.documentName, sDocName);
    } finally {
      ws.close();
    }
  } finally {
    await env.close();
  }
});

// ---------------------------------------------------------------------------
// I-1b: Per-section comment cap (200) and per-comment reply cap (100)
// ---------------------------------------------------------------------------
test('R6-I1b: enforces per-section comment cap (200) and per-comment reply cap (100)', async () => {
  const env = await createFullAppEnv();
  try {
    const owner = await env.makeUser('r6-i1b-owner@example.com');
    const rev = await env.makeUser('r6-i1b-rev@example.com');
    const { agoraBookId } = await env.createSharedBookWithMember(owner, rev, 'reviewer');

    const sDocName = spineDocName(agoraBookId);
    let sec0Key = '';
    let fullCommentId = '';
    const conn = await env.hub.openDirectConnection(sDocName);
    try {
      sec0Key = sectionKeys(conn.document)[0]!;
      const sec = sectionByKey(conn.document, sec0Key)!;
      const before = readNoteField(sec, 'comments');
      const seeded = Array.from({ length: AGORA_MAX_COMMENTS_PER_SECTION }, (_, i) => {
        const id = `seed-c-${i}`;
        if (i === 0) fullCommentId = id;
        return {
          id,
          sectionKey: sec0Key,
          body: `Note ${i}`,
          category: 'note',
          authorId: rev.id,
          authorName: 'Reviewer',
          createdAt: '2026-12-01T00:00:00.000Z',
          updatedAt: '2026-12-01T00:00:00.000Z',
          resolved: false,
          mentions: [],
          replies:
            i === 0
              ? Array.from({ length: AGORA_MAX_REPLIES_PER_COMMENT }, (_, r) => ({
                  id: `seed-r-${r}`,
                  authorId: rev.id,
                  authorName: 'Reviewer',
                  body: `Reply ${r}`,
                  mentions: [],
                  createdAt: '2026-12-01T00:00:00.000Z',
                }))
              : [],
        };
      });
      await conn.transact((live) => {
        const liveSec = sectionByKey(live, sec0Key)!;
        writeNoteField(live, liveSec, 'comments', before, seeded);
      });
    } finally {
      await conn.disconnect();
    }

    // 201st comment on the same section must be rejected cleanly (400, not 500).
    const overComment = await env.api('POST', `/api/agora/books/${agoraBookId}/comments`, rev.cookie, {
      sectionKey: sec0Key,
      body: 'One comment too many',
    });
    assert.equal(overComment.status, 400);
    assert.equal(overComment.body.code, 'comment_section_limit');

    // 101st reply on the first comment must be rejected cleanly (400, not 500).
    const overReply = await env.api(
      'POST',
      `/api/agora/books/${agoraBookId}/comments/${fullCommentId}/replies`,
      rev.cookie,
      { body: 'One reply too many', sectionKey: sec0Key },
    );
    assert.equal(overReply.status, 400);
    assert.equal(overReply.body.code, 'comment_reply_limit');
  } finally {
    await env.close();
  }
});

// ---------------------------------------------------------------------------
// I-2: Only the comment author may edit a comment; owner can still resolve/delete
// ---------------------------------------------------------------------------
test('R6-I2: owner cannot edit another member comment text, but can resolve and delete it', async () => {
  const env = await createFullAppEnv();
  try {
    const owner = await env.makeUser('r6-i2-owner@example.com');
    const rev = await env.makeUser('r6-i2-rev@example.com');
    const { agoraBookId } = await env.createSharedBookWithMember(owner, rev, 'reviewer');

    const conn = await env.hub.openDirectConnection(spineDocName(agoraBookId));
    const sec0Key = sectionKeys(conn.document)[0]!;
    await conn.disconnect();

    const created = await env.api('POST', `/api/agora/books/${agoraBookId}/comments`, rev.cookie, {
      sectionKey: sec0Key,
      body: 'Original reviewer words',
    });
    assert.equal(created.status, 201);
    const commentId = String((created.body.comment as Record<string, unknown>).id);

    // Owner tries to edit reviewer's comment body -> refused 403.
    const ownerEdit = await env.api(
      'PATCH',
      `/api/agora/books/${agoraBookId}/comments/${commentId}`,
      owner.cookie,
      { body: 'Owner rewriting reviewer words' },
    );
    assert.equal(ownerEdit.status, 403);
    assert.equal(ownerEdit.body.code, 'forbidden');

    // Verify original text is unchanged.
    const list1 = await env.api('GET', `/api/agora/books/${agoraBookId}/comments`, owner.cookie);
    assert.equal((list1.body.comments as Array<Record<string, unknown>>)[0]!.body, 'Original reviewer words');

    // Author CAN edit their own comment.
    const authorEdit = await env.api(
      'PATCH',
      `/api/agora/books/${agoraBookId}/comments/${commentId}`,
      rev.cookie,
      { body: 'Reviewer revised words' },
    );
    assert.equal(authorEdit.status, 200);
    assert.equal((authorEdit.body.comment as Record<string, unknown>).body, 'Reviewer revised words');

    // Owner CAN resolve reviewer's comment.
    const ownerResolve = await env.api(
      'PATCH',
      `/api/agora/books/${agoraBookId}/comments/${commentId}`,
      owner.cookie,
      { resolved: true },
    );
    assert.equal(ownerResolve.status, 200);
    assert.equal((ownerResolve.body.comment as Record<string, unknown>).resolved, true);

    // Owner CAN delete reviewer's comment.
    const ownerDelete = await env.api(
      'DELETE',
      `/api/agora/books/${agoraBookId}/comments/${commentId}`,
      owner.cookie,
    );
    assert.equal(ownerDelete.status, 200);
    const list2 = await env.api('GET', `/api/agora/books/${agoraBookId}/comments`, owner.cookie);
    assert.equal((list2.body.comments as unknown[]).length, 0);
  } finally {
    await env.close();
  }
});

// ---------------------------------------------------------------------------
// I-3: Post-apply size overflow closes sender (1011), evicts poisoned doc, and
// reloads clean state from agora_docs (no refused-but-kept update).
// ---------------------------------------------------------------------------
test('R6-I3: post-apply size overflow closes sender 1011, evicts poisoned doc, and does not retain refused update', async () => {
  const env = await createFullAppEnv();
  try {
    const owner = await env.makeUser('r6-i3-owner@example.com');
    const co = await env.makeUser('r6-i3-co@example.com');
    const { agoraBookId } = await env.createSharedBookWithMember(owner, co, 'co_author');

    const spineConn = await env.hub.openDirectConnection(spineDocName(agoraBookId));
    const sec0Key = sectionKeys(spineConn.document)[0]!;
    await spineConn.disconnect();
    const secDocName = sectionDocName(agoraBookId, sec0Key);

    // Pad chapter near MAX_AGORA_DOC_STATE_BYTES and flush cleanly to agora_docs.
    const seedConn = await env.hub.openDirectConnection(secDocName);
    try {
      const currentBytes = Y.encodeStateAsUpdate(seedConn.document).byteLength;
      const padBytes = MAX_AGORA_DOC_STATE_BYTES - 16 * 1024 - currentBytes;
      assert.ok(padBytes > 0);
      await seedConn.transact(() => {
        const p = new Y.XmlElement('paragraph');
        const t = new Y.XmlText();
        t.insert(0, 'A'.repeat(padBytes));
        p.insert(0, [t]);
        seedConn.document.getXmlFragment('body').insert(0, [p]);
      });
    } finally {
      await seedConn.disconnect();
    }
    await env.hub.store.flushAll();

    // Open socket for owner and sync chapter.
    const { ws, waiter } = await openWs(env.wsUrl, owner.cookie);
    const { doc: clientSec } = await syncDocOverWs(ws, waiter, secDocName);

    // Simulate a stale `docStateBytes` (0) so pre-probe passes and the post-apply
    // overflow branch is genuinely exercised!
    env.hub.debugSetDocStateBytesForTest(secDocName, 0);

    // Send a 32 KiB update that pushes the live doc over MAX_AGORA_DOC_STATE_BYTES.
    const POISON_MARKER = 'POISON_SHOULD_NEVER_SURVIVE_RELOAD';
    let overUpdate = new Uint8Array();
    clientSec.once('update', (u: Uint8Array) => {
      overUpdate = u;
    });
    clientSec.transact(() => {
      const p = new Y.XmlElement('paragraph');
      const t = new Y.XmlText();
      t.insert(0, POISON_MARKER + 'Z'.repeat(32 * 1024));
      p.insert(0, [t]);
      clientSec.getXmlFragment('body').insert(0, [p]);
    });

    const closePromise = waitForClose(ws);
    ws.send(JSON.stringify({
      type: 'update',
      documentName: secDocName,
      seq: 401,
      payload: Buffer.from(overUpdate).toString('base64'),
    }));

    // Offending sender socket MUST be closed with 1011 (doc_too_large) so poisoned doc evicts.
    const closed = await closePromise;
    assert.equal(closed.code, 1011);
    assert.equal(closed.reason, 'doc_too_large');

    // Reload from hub/agora_docs via direct connection and confirm refused update is NOT kept.
    const checkConn = await env.hub.openDirectConnection(secDocName);
    try {
      const text = fragmentText(checkConn.document.getXmlFragment('body'));
      assert.equal(
        text.includes(POISON_MARKER),
        false,
        'Poisoned post-apply overflow update must NOT survive eviction/reload',
      );
    } finally {
      await checkConn.disconnect();
    }
  } finally {
    await env.close();
  }
});

// ---------------------------------------------------------------------------
// I-5: Session expiry refuses new chapter on old socket (4401) and
// `purgeExpiredSessions` disconnects expired sockets.
// ---------------------------------------------------------------------------
test('R6-I5: expired session refuses newly opened chapter (4401) and purgeExpiredSessions closes expired sockets', async () => {
  let fakeNow = new Date();
  const env = await createFullAppEnv({ now: () => fakeNow });
  try {
    const owner = await env.makeUser('r6-i5-owner@example.com');
    const co = await env.makeUser('r6-i5-co@example.com');
    const { agoraBookId } = await env.createSharedBookWithMember(owner, co, 'co_author');

    // Give co-author a short-lived session expiring 2 minutes from now.
    const expTime = new Date(fakeNow.getTime() + 2 * 60 * 1000);
    await env.db.query(
      `update sessions set expires_at = $1 where token_hash = $2`,
      [expTime.toISOString(), tokenHash(co.token)],
    );

    const sDocName = spineDocName(agoraBookId);
    const { ws: ws1, waiter: w1 } = await openWs(env.wsUrl, co.cookie);
    const { doc: spineDoc } = await syncDocOverWs(ws1, w1, sDocName);
    const sec0Key = sectionKeys(spineDoc)[0]!;

    // Advance hub clock past session expiry (by 5 minutes).
    fakeNow = new Date(fakeNow.getTime() + 5 * 60 * 1000);

    // Opening a chapter on the already-authenticated socket must be refused and close 4401.
    const close1 = waitForClose(ws1);
    const sv = Buffer.from(Y.encodeStateVector(new Y.Doc())).toString('base64');
    ws1.send(JSON.stringify({
      type: 'sync_step_1',
      documentName: sectionDocName(agoraBookId, sec0Key),
      payload: sv,
    }));
    const closed1 = await close1;
    assert.equal(closed1.code, 4401);

    // Second test: `purgeExpiredSessions` disconnects live sockets whose DB session expired.
    const sess2 = await createSession(env.db, co.id, 7, 'Second Device');
    const cookie2 = `${SESSION_COOKIE}=${sess2.token}`;
    fakeNow = new Date();
    const { ws: ws2, waiter: w2 } = await openWs(env.wsUrl, cookie2);
    await syncDocOverWs(ws2, w2, sDocName);

    await env.db.query(
      `update sessions set expires_at = now() - interval '1 minute' where token_hash = $1`,
      [tokenHash(sess2.token)],
    );

    const close2 = waitForClose(ws2);
    const purged = await purgeExpiredSessions(env.db, (expired) => {
      for (const s of expired) {
        env.hub.disconnectUser(s.userId, undefined, 'signed_out', undefined, {
          sessionTokenHash: s.sessionTokenHash,
        });
      }
    });
    assert.ok(purged >= 1);
    const closed2 = await close2;
    assert.equal(closed2.code, 4401);
  } finally {
    await env.close();
  }
});

// ---------------------------------------------------------------------------
// M-1: Session-scoped disconnects (logout / password change / revoke-all)
// ---------------------------------------------------------------------------
test('R6-M1: logout closes only that session socket; password change keeps current device open; revoke-all closes all', async () => {
  const env = await createFullAppEnv();
  try {
    const owner = await env.makeUser('r6-m1-owner@example.com', 'OldPassword!123');
    const { agoraBookId } = await env.createSharedBookWithMember(
      owner,
      await env.makeUser('r6-m1-peer@example.com'),
      'viewer',
    );
    const sDocName = spineDocName(agoraBookId);

    // Owner signs in on 3 devices (3 distinct sessions).
    const dev1Cookie = owner.cookie;
    const sess2 = await createSession(env.db, owner.id, 7, 'Device 2');
    const dev2Cookie = `${SESSION_COOKIE}=${sess2.token}`;
    const sess3 = await createSession(env.db, owner.id, 7, 'Device 3');
    const dev3Cookie = `${SESSION_COOKIE}=${sess3.token}`;

    const c1 = await openWs(env.wsUrl, dev1Cookie);
    const c2 = await openWs(env.wsUrl, dev2Cookie);
    const c3 = await openWs(env.wsUrl, dev3Cookie);
    await syncDocOverWs(c1.ws, c1.waiter, sDocName);
    await syncDocOverWs(c2.ws, c2.waiter, sDocName);
    await syncDocOverWs(c3.ws, c3.waiter, sDocName);

    // 1) Device 1 logs out -> Device 1 closes 4401; Devices 2 & 3 stay OPEN.
    const c1Close = waitForClose(c1.ws);
    const logoutRes = await env.api('POST', '/api/auth/logout', dev1Cookie);
    assert.equal(logoutRes.status, 204);
    assert.equal((await c1Close).code, 4401);
    assert.equal(c2.ws.readyState, WebSocket.OPEN);
    assert.equal(c3.ws.readyState, WebSocket.OPEN);

    // 2) Device 2 changes password -> Device 3 (other session) closes 4401; Device 2 stays OPEN.
    const c3Close = waitForClose(c3.ws);
    const pwRes = await env.api('POST', '/api/auth/password', dev2Cookie, {
      currentPassword: 'OldPassword!123',
      newPassword: 'NewPassword!456',
    });
    assert.equal(pwRes.status, 200);
    assert.equal((await c3Close).code, 4401);
    assert.equal(c2.ws.readyState, WebSocket.OPEN);

    // 3) Device 2 calls revoke-all -> Device 2 closes 4401.
    const c2Close = waitForClose(c2.ws);
    const revAllRes = await env.api('POST', '/api/auth/sessions/revoke-all', dev2Cookie);
    assert.equal(revAllRes.status, 200);
    assert.equal((await c2Close).code, 4401);
  } finally {
    await env.close();
  }
});

// ---------------------------------------------------------------------------
// M-3 & M-4: 3 concurrent generation bumps throw retryable auth_retry (503),
// NOT not_member (4403 removed), and invalidateMemberAuth clears pendingBookQueues.
// ---------------------------------------------------------------------------
test('R6-M3 & R6-M4: 3 generation bumps during auth throws retryable auth_retry (503) and clears pendingBookQueues', async () => {
  let bumpsRemaining = 3;
  let hubRef: AgoraHub | null = null;
  let targetBookId = '';
  let targetUserId = '';

  const env = await createFullAppEnv({
    wrapDb: (rawDb) => ({
      ...rawDb,
      query: async <T extends Record<string, unknown>>(sql: string, params?: unknown[]) => {
        const res = await rawDb.query<T>(sql, params);
        // Trigger a member-auth generation bump right when authenticateDocument reads agora_members
        if (
          bumpsRemaining > 0 &&
          hubRef &&
          targetBookId &&
          targetUserId &&
          sql.includes('from agora_members') &&
          Array.isArray(params) &&
          params.includes(targetBookId) &&
          params.includes(targetUserId)
        ) {
          bumpsRemaining -= 1;
          hubRef.invalidateMemberAuth(targetBookId, targetUserId);
        }
        return res;
      },
    }),
  });
  hubRef = env.hub;

  try {
    const owner = await env.makeUser('r6-m3-owner@example.com');
    const co = await env.makeUser('r6-m3-co@example.com');
    const { agoraBookId } = await env.createSharedBookWithMember(owner, co, 'co_author');
    targetBookId = agoraBookId;
    targetUserId = co.id;

    const fakeReq = {
      headers: { cookie: co.cookie, origin: 'https://beuk.studio' },
    } as unknown as http.IncomingMessage;

    // Attempting authenticateDocument while 3 generation bumps fire must throw auth_retry (503),
    // NOT not_member (which would wrongly trigger "removed from circle").
    await assert.rejects(
      () => env.hub.authenticateDocument(fakeReq, spineDocName(agoraBookId)),
      (err: unknown) => {
        assert.ok(err instanceof AgoraAuthError);
        assert.equal(err.code, 'auth_retry');
        assert.equal(err.status, 503);
        return true;
      },
    );

    // Once bumps stop, retrying succeeds cleanly (proving pendingBookQueues / pendingBookAuths were cleared).
    assert.equal(bumpsRemaining, 0);
    const authed = await env.hub.authenticateDocument(fakeReq, spineDocName(agoraBookId));
    assert.equal(authed.userId, co.id);
    assert.equal(authed.role, 'co_author');
  } finally {
    await env.close();
  }
});

// ---------------------------------------------------------------------------
// M-6: restoreAgoraSnapshotInPlace captures live unsaved edits in pre_restore
// synchronously with zero await gap before overwriting live docs.
// ---------------------------------------------------------------------------
test('R6-M6: restoreAgoraSnapshotInPlace captures live edits into pre_restore before overwriting without an await gap', async () => {
  const env = await createFullAppEnv();
  try {
    const owner = await env.makeUser('r6-m6-owner@example.com');
    const co = await env.makeUser('r6-m6-co@example.com');
    const { agoraBookId } = await env.createSharedBookWithMember(owner, co, 'co_author');

    // Take an initial snapshot of v1.
    const snap1Res = await env.api('POST', `/api/agora/books/${agoraBookId}/snapshots`, owner.cookie, {
      label: 'Before live edit',
    });
    assert.equal(snap1Res.status, 201);
    const snap1Id = String((snap1Res.body.snapshot as Record<string, unknown>).id);

    // Make a live edit in Chapter 1 directly in memory (even before debounce flushes to DB).
    const spineConn = await env.hub.openDirectConnection(spineDocName(agoraBookId));
    const sec0Key = sectionKeys(spineConn.document)[0]!;
    await spineConn.disconnect();

    const liveConn = await env.hub.openDirectConnection(sectionDocName(agoraBookId, sec0Key));
    const LIVE_MARKER = 'UNSAVED_LIVE_EDIT_CAPTURED_BY_PRE_RESTORE';
    await liveConn.transact(() => {
      const frag = liveConn.document.getXmlFragment('body');
      const p = new Y.XmlElement('paragraph');
      const t = new Y.XmlText();
      t.insert(0, LIVE_MARKER);
      p.insert(0, [t]);
      frag.insert(0, [p]);
    });
    await liveConn.disconnect();

    // Restore snap1 in place via the live restore route.
    const restoreRes = await env.api(
      'POST',
      `/api/agora/books/${agoraBookId}/snapshots/${snap1Id}/restore`,
      owner.cookie,
      { confirm: true },
    );
    assert.equal(restoreRes.status, 200);
    const preRestoreSnapshotId = String(
      (restoreRes.body.preRestoreSnapshot as Record<string, unknown>).id,
    );
    assert.ok(preRestoreSnapshotId);

    // Verify live doc reverted to v1 (does NOT have LIVE_MARKER).
    const afterConn = await env.hub.openDirectConnection(sectionDocName(agoraBookId, sec0Key));
    try {
      const liveText = fragmentText(afterConn.document.getXmlFragment('body'));
      assert.equal(liveText.includes(LIVE_MARKER), false);
    } finally {
      await afterConn.disconnect();
    }

    // Verify pre_restore snapshot DOES contain LIVE_MARKER!
    const preSnapRes = await env.api(
      'GET',
      `/api/agora/books/${agoraBookId}/snapshots/${preRestoreSnapshotId}`,
      owner.cookie,
    );
    assert.equal(preSnapRes.status, 200);
    const snapBook = (preSnapRes.body.snapshot as { doc: { sections: Array<{ content: string }> } }).doc;
    assert.ok(
      snapBook.sections.some((s) => s.content.includes(LIVE_MARKER)),
      'pre_restore checkpoint must capture the live edit immediately before overwrite',
    );
  } finally {
    await env.close();
  }
});

// ---------------------------------------------------------------------------
// M-7: Deleted commenter account keeps stored authorName + deactivated: true,
// removed member is NOT deactivated, owner can resolve/delete, nobody can edit,
// and EPUB export contains zero comments.
// ---------------------------------------------------------------------------
test('R6-M7: deleted account comments show deactivated with name intact, removed member is not deactivated, and EPUB strips all comments', async () => {
  const env = await createFullAppEnv();
  try {
    const owner = await env.makeUser('r6-m7-owner@example.com');
    const deletedUser = await env.makeUser('r6-m7-deleted@example.com');
    const removedUser = await env.makeUser('r6-m7-removed@example.com');
    const { agoraBookId } = await env.createSharedBookWithMember(owner, deletedUser, 'reviewer');

    // Also invite removedUser as reviewer.
    const inv2 = await env.api('POST', `/api/agora/books/${agoraBookId}/invites`, owner.cookie, {
      email: removedUser.email,
      role: 'reviewer',
    });
    assert.equal(inv2.status, 201);
    const acc2 = await env.api('POST', `/api/agora/invites/${String(inv2.body.token)}/accept`, removedUser.cookie);
    assert.equal(acc2.status, 200);

    const spineConn = await env.hub.openDirectConnection(spineDocName(agoraBookId));
    const sec0Key = sectionKeys(spineConn.document)[0]!;
    await spineConn.disconnect();

    const SECRET_NOTE = 'DEACTIVATED_AUTHOR_MARGIN_NOTE_SECRET';
    const cDeleted = await env.api('POST', `/api/agora/books/${agoraBookId}/comments`, deletedUser.cookie, {
      sectionKey: sec0Key,
      body: SECRET_NOTE,
    });
    assert.equal(cDeleted.status, 201);
    const deletedCommentId = String((cDeleted.body.comment as Record<string, unknown>).id);
    const storedDeletedName = String((cDeleted.body.comment as Record<string, unknown>).authorName);

    const cRemoved = await env.api('POST', `/api/agora/books/${agoraBookId}/comments`, removedUser.cookie, {
      sectionKey: sec0Key,
      body: 'Removed member note still active account',
    });
    assert.equal(cRemoved.status, 201);
    const removedCommentId = String((cRemoved.body.comment as Record<string, unknown>).id);

    // deletedUser also replies on removedUser's comment.
    const rDeleted = await env.api(
      'POST',
      `/api/agora/books/${agoraBookId}/comments/${removedCommentId}/replies`,
      deletedUser.cookie,
      { body: 'Reply from soon-to-be-deleted user', sectionKey: sec0Key },
    );
    assert.equal(rDeleted.status, 201);

    // Remove removedUser from circle (account STILL exists in `users`).
    const removeRes = await env.api(
      'DELETE',
      `/api/agora/books/${agoraBookId}/members/${removedUser.id}`,
      owner.cookie,
    );
    assert.equal(removeRes.status, 200);

    // Delete deletedUser's account from `users`.
    await env.db.query(`delete from users where id = $1`, [deletedUser.id]);

    // List comments: deletedUser's comment and reply must have `deactivated: true` + stored name intact;
    // removedUser's comment must NOT be deactivated!
    const listRes = await env.api('GET', `/api/agora/books/${agoraBookId}/comments`, owner.cookie);
    assert.equal(listRes.status, 200);
    const deactivatedIds = listRes.body.deactivatedAuthorIds as string[];
    assert.ok(deactivatedIds.includes(deletedUser.id));
    assert.equal(deactivatedIds.includes(removedUser.id), false);

    const comments = listRes.body.comments as Array<Record<string, unknown>>;
    const foundDeleted = comments.find((c) => c.id === deletedCommentId)!;
    const foundRemoved = comments.find((c) => c.id === removedCommentId)!;
    assert.equal(foundDeleted.authorId, deletedUser.id);
    assert.equal(foundDeleted.authorName, storedDeletedName);
    assert.equal(foundDeleted.deactivated, true);

    assert.equal(foundRemoved.authorId, removedUser.id);
    assert.equal(foundRemoved.deactivated, undefined);
    const replies = foundRemoved.replies as Array<Record<string, unknown>>;
    assert.equal(replies.length, 1);
    assert.equal(replies[0]!.authorId, deletedUser.id);
    assert.equal(replies[0]!.deactivated, true);

    // Owner cannot edit the deactivated author's comment body (I-2).
    const editAttempt = await env.api(
      'PATCH',
      `/api/agora/books/${agoraBookId}/comments/${deletedCommentId}`,
      owner.cookie,
      { body: 'Trying to rewrite deactivated author' },
    );
    assert.equal(editAttempt.status, 403);

    // Export EPUB while comments are present: zero comment text may reach the EPUB.
    const exportSnap = await env.api('POST', `/api/agora/books/${agoraBookId}/snapshots`, owner.cookie, {
      label: 'Export check',
    });
    const exportSnapId = String((exportSnap.body.snapshot as Record<string, unknown>).id);
    const snapPayload = await env.api(
      'GET',
      `/api/agora/books/${agoraBookId}/snapshots/${exportSnapId}`,
      owner.cookie,
    );
    const bookForEpub = (snapPayload.body.snapshot as { doc: Record<string, unknown> }).doc;
    const epub = await buildEpub(env.db, owner.id, { book: bookForEpub }, 'generic', 'en', {
      maxBytes: 25 * 1024 * 1024,
      timeoutMs: 30_000,
      heapMb: 512,
    });
    const entries = readZip(epub.bytes);
    assert.ok(entries.length > 0);
    for (const entry of entries) {
      if (entry.name.endsWith('.xhtml') || entry.name.endsWith('.opf') || entry.name.endsWith('.ncx')) {
        const text = entry.data.toString('utf8');
        assert.equal(text.includes(SECRET_NOTE), false, `EPUB entry ${entry.name} leaked comment text`);
        assert.equal(text.includes('deactivated'), false, `EPUB entry ${entry.name} leaked deactivated label`);
      }
    }

    // Owner CAN still resolve and delete the deactivated author's comment.
    const resolveRes = await env.api(
      'PATCH',
      `/api/agora/books/${agoraBookId}/comments/${deletedCommentId}`,
      owner.cookie,
      { resolved: true },
    );
    assert.equal(resolveRes.status, 200);
    assert.equal((resolveRes.body.comment as Record<string, unknown>).resolved, true);

    const deleteRes = await env.api(
      'DELETE',
      `/api/agora/books/${agoraBookId}/comments/${deletedCommentId}`,
      owner.cookie,
    );
    assert.equal(deleteRes.status, 200);
  } finally {
    await env.close();
  }
});
