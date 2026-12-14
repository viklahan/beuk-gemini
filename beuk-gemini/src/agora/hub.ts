/**
 * Agora Part 1 — WebSocket upgrade guard, per-document multiplexed
 * authorization, server keystroke rescue integration, live lifecycle signals,
 * and direct-connection hub (`src/agora/hub.ts`).
 *
 * Security & operational invariants (2026-11-25-agora-design.md + Round 2):
 *  1. Twice-checked upgrade:
 *     - Upgrade checks exact `Origin` header against Beuk's `appBaseUrl` origin
 *       (plus rate limiter & per-user connection cap).
 *     - Document authentication resolves the `beuk_session` cookie through
 *       `resolveSession` (the cookie is the ONLY credential), validates
 *       allowlist + paid plan + membership, and sets `readOnly` per document on
 *       the shared multiplexed socket.
 *  2. Limits:
 *     - `maxPayloadBytes` (default 5 MiB)
 *     - `unauthQueueLimit` (default 32 messages queued prior to auth)
 *     - `maxConnectionsPerUser` (default 12 concurrent sockets per user)
 *  3. Per-document rights on ONE shared socket:
 *     - A single socket may multiplex documents across different books or roles
 *       (e.g., co-author in Book A, viewer in Book B). Every document join &
 *       incoming update checks THAT document's `readOnly` flag independently.
 *  4. Server half of Keystroke Rescue:
 *     - In `handleClientUpdate`, section document updates run through
 *       `applyUpdateWithServerRescue` so unseen cascade-deleted letters are
 *       rescued once on the server and broadcast in the same window.
 *  5. Live lifecycle signals:
 *     - `disconnectUser(userId, bookId?, reason?, notice?)` and
 *       `disconnectBook(bookId, reason?, noticesByUser?)` push any removal notice
 *       and close open sockets immediately on removal / leave / circle close /
 *       book delete / owner account delete, and refuse the next upgrade.
 *     - `updateUserPlanState(userId, plan)` and `refreshConnectedPlanStates()`
 *       flip `readOnly` immediately on open connections when a member lapses
 *       (`paused`), expires trial, or renews (`subscribed`/`grace`).
 *  6. Direct connections (`openDirectConnection`):
 *     - Allows three-way outside writes (MCP / Aris) and owner-only in-place
 *       snapshot restores to mutate live Y.Docs, persist to `agora_docs`, mirror
 *       to `manuscripts.doc`, and broadcast to connected editors.
 */

import type { IncomingMessage } from 'node:http';
import * as Y from 'yjs';
import {
  deepEqual,
  readNoteField,
  sectionByKey,
  sectionKeys,
} from '../book/editor/index.js';
import type { Db } from '../db.js';
import {
  evaluateAgoraPlan,
  isAccountAllowedForAgora,
  resolveAgoraMembership,
  type AccessResolver,
  type MembershipCheck,
} from './access.js';
import { applyUpdateWithServerRescue, type ServerRescueReport } from './rescue.js';
import {
  AgoraDocTooLargeError,
  DebouncedAgoraStore,
  loadAgoraDocState,
  MAX_AGORA_DOC_STATE_BYTES,
  mirrorAgoraToManuscript,
  storeAgoraDocState,
} from './storage.js';
import { agoraT, pickAgoraLang } from './strings.js';
import type { DirectConnectionHandle } from './threeWay.js';
import {
  parseAgoraDocName,
  type AgoraConfig,
  type AgoraPlanStatus,
  type AgoraReadOnlyReason,
  type AgoraRemovalNotice,
} from './types.js';

export interface SessionIdentity {
  id: string;
  email: string;
  /** SHA-256 hash of the session cookie token (for per-session socket disconnect). */
  sessionTokenHash?: string;
  /** Session expiration timestamp; cached book auths never outlive this. */
  expiresAt?: Date | number | string | null;
}

export type CookieSessionResolver = (req: IncomingMessage) => Promise<SessionIdentity | null>;

function toEpochMs(v: Date | number | string | null | undefined): number | null {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const ms = v instanceof Date ? v.getTime() : Date.parse(v);
  return Number.isFinite(ms) ? ms : null;
}

interface SpineCommentEntry {
  sectionKey: string;
  sectionId: string | null;
  value: Record<string, unknown>;
}

interface SpineCommentSnapshot {
  sectionKeys: Set<string>;
  sectionIds: Set<string>;
  comments: Map<string, SpineCommentEntry>;
  malformed: boolean;
}

function snapshotSpineComments(spine: Y.Doc): SpineCommentSnapshot {
  const keys = sectionKeys(spine);
  const sectionKeySet = new Set(keys);
  const sectionIdSet = new Set<string>();
  const comments = new Map<string, SpineCommentEntry>();
  let malformed = false;

  for (const key of keys) {
    const map = sectionByKey(spine, key);
    if (!(map instanceof Y.Map)) continue;
    const rawId = map.get('id');
    const secId = typeof rawId === 'string' && rawId ? rawId : null;
    if (secId) sectionIdSet.add(secId);

    const rawComments = readNoteField(map, 'comments');
    if (rawComments === undefined) continue;
    if (!Array.isArray(rawComments)) {
      malformed = true;
      continue;
    }
    for (const item of rawComments) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) {
        malformed = true;
        continue;
      }
      const rec = item as Record<string, unknown>;
      const id = typeof rec.id === 'string' && rec.id ? rec.id : null;
      if (!id || comments.has(id)) {
        malformed = true;
        continue;
      }
      comments.set(id, { sectionKey: key, sectionId: secId, value: rec });
    }
  }

  return { sectionKeys: sectionKeySet, sectionIds: sectionIdSet, comments, malformed };
}

function rawUpdateMayTouchComments(rawUpdate: Uint8Array): boolean {
  try {
    const decoded = Y.decodeUpdate(rawUpdate);
    for (const s of decoded.structs) {
      const sub = (s as { parentSub?: unknown }).parentSub;
      if (
        typeof sub === 'string' &&
        (sub === 'comments' || sub.startsWith('~c:') || sub.startsWith('c:'))
      ) {
        return true;
      }
    }
    return false;
  } catch {
    return true;
  }
}

function stripAnchor(rec: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(rec)) {
    if (k !== 'anchor') out[k] = v;
  }
  return out;
}

function anchorQuoteOf(rec: Record<string, unknown>): string | null {
  const a = rec.anchor;
  if (!a || typeof a !== 'object' || Array.isArray(a)) return null;
  const q = (a as Record<string, unknown>).quote;
  return typeof q === 'string' ? q : null;
}

/**
 * C-1 gate: every comment mutation must flow through the server REST endpoints.
 * Refuses any WebSocket spine update that adds a comment id, removes a comment
 * whose section still exists, duplicates a comment id, or modifies any field of
 * an existing comment. Allows comments moving unchanged across sections on a
 * chapter split/merge (including chop.ts anchor offset re-anchoring while
 * keeping quote & all other fields identical) or disappearing with a deleted
 * section.
 */
function validateSpineCommentIntegrity(
  before: SpineCommentSnapshot,
  after: SpineCommentSnapshot,
): boolean {
  if (after.malformed) return false;

  const sectionsChanged =
    before.sectionKeys.size !== after.sectionKeys.size ||
    [...before.sectionKeys].some((k) => !after.sectionKeys.has(k));

  // 1. No added ids, and no mutated fields on existing comments.
  for (const [id, afterEntry] of after.comments) {
    const beforeEntry = before.comments.get(id);
    if (!beforeEntry) return false;

    if (!sectionsChanged && beforeEntry.sectionKey === afterEntry.sectionKey) {
      if (!deepEqual(beforeEntry.value, afterEntry.value)) return false;
    } else {
      if (!deepEqual(stripAnchor(beforeEntry.value), stripAnchor(afterEntry.value))) {
        return false;
      }
      const beforeQuote = anchorQuoteOf(beforeEntry.value);
      const afterQuote = anchorQuoteOf(afterEntry.value);
      if (beforeQuote !== null && afterQuote !== beforeQuote) {
        return false;
      }
    }
  }

  // 2. No removed ids while their original section still exists.
  for (const [id, beforeEntry] of before.comments) {
    if (after.comments.has(id)) continue;
    const sectionStillExists =
      after.sectionKeys.has(beforeEntry.sectionKey) ||
      (beforeEntry.sectionId !== null && after.sectionIds.has(beforeEntry.sectionId));
    if (sectionStillExists) return false;
  }

  return true;
}

/**
 * Exact Origin validation for WebSocket upgrade requests.
 * Rejects missing Origin, malformed Origin, or any origin whose protocol + host + port
 * differs from Beuk's configured `appBaseUrl` (unless an explicit preview-only
 * `allowOrigin` callback approves it).
 */
export function verifyUpgradeOrigin(
  req: Pick<IncomingMessage, 'headers'>,
  appBaseUrl: string,
  allowOrigin?: (origin: string, req: Pick<IncomingMessage, 'headers'>) => boolean,
  lang = 'en',
): { ok: true; origin: string } | { ok: false; reason: string } {
  const rawOrigin = req.headers.origin;
  if (typeof rawOrigin !== 'string' || !rawOrigin.trim()) {
    return { ok: false, reason: agoraT('agora.error.originMissing', undefined, lang) };
  }
  let expectedOrigin: string;
  let actualOrigin: string;
  try {
    expectedOrigin = new URL(appBaseUrl).origin;
  } catch {
    return { ok: false, reason: agoraT('agora.error.originConfig', undefined, lang) };
  }
  try {
    actualOrigin = new URL(rawOrigin).origin;
  } catch {
    return { ok: false, reason: agoraT('agora.error.originMalformed', undefined, lang) };
  }
  if (actualOrigin !== expectedOrigin) {
    if (allowOrigin && allowOrigin(actualOrigin, req)) {
      return { ok: true, origin: actualOrigin };
    }
    return {
      ok: false,
      reason: agoraT(
        'agora.error.originMismatch',
        { actual: actualOrigin, expected: expectedOrigin },
        lang,
      ),
    };
  }
  return { ok: true, origin: actualOrigin };
}

export interface CachedBookAuth {
  userId: string;
  email: string;
  bookId: string;
  manuscriptId: string;
  role: MembershipCheck['role'];
  readOnly: boolean;
  readOnlyReason: AgoraReadOnlyReason;
  readOnlyMessage: string | null;
  plan: AgoraPlanStatus;
  /** Membership generation observed when this auth check started. */
  membershipGen: number;
  /** Session expiration epoch ms (null if resolver did not provide one). */
  expiresAt: number | null;
}

export interface DocumentAuthContext {
  userId: string;
  email: string;
  bookId: string;
  manuscriptId: string;
  docName: string;
  docKind: 'spine' | 'section';
  role: MembershipCheck['role'];
  readOnly: boolean;
  readOnlyReason: AgoraReadOnlyReason;
  readOnlyMessage: string | null;
  plan: AgoraPlanStatus;
}

export type AuthFailureCode =
  | 'flag_off'
  | 'invalid_origin'
  | 'unauthenticated'
  | 'not_allowed'
  | 'invalid_doc_name'
  | 'not_found'
  | 'not_member'
  | 'removed'
  | 'not_paid'
  | 'connection_cap'
  | 'auth_retry';

export class AgoraAuthError extends Error {
  readonly code: AuthFailureCode;
  readonly status: number;
  readonly removal?: AgoraRemovalNotice;
  constructor(code: AuthFailureCode, status: number, message: string, removal?: AgoraRemovalNotice) {
    super(message);
    this.name = 'AgoraAuthError';
    this.code = code;
    this.status = status;
    this.removal = removal;
  }
}

export interface ManagedConnection {
  id: string;
  userId: string;
  email: string;
  /** SHA-256 hash of the session cookie token that authenticated this socket. */
  sessionTokenHash: string | null;
  /** Session expiry timestamp in epoch ms (null if unknown). */
  sessionExpiresAt: number | null;
  /** Per-document auth contexts multiplexed on this single socket. */
  documents: Map<string, DocumentAuthContext>;
  /** Per-book cached auth contexts shared across all chapters of that book on this socket. */
  bookAuths: Map<string, CachedBookAuth>;
  /** In-flight per-book auth promises so concurrent chapters share ONE DB auth check per book. */
  pendingBookAuths: Map<string, Promise<CachedBookAuth>>;
  /** Number of messages queued per pending book before that book's auth finishes. */
  pendingBookQueues: Map<string, number>;
  /** Total number of messages currently queued prior to book authentication finishing. */
  unauthQueued: number;
  closed: boolean;
  closeReason?: string;
  /** Transport hook invoked to close the underlying socket (code 4401/4403/4408/etc.). */
  close: (code?: number, reason?: string) => void;
  /** Transport hook invoked when a server-side update should be pushed. */
  sendUpdate?: (docName: string, update: Uint8Array) => void;
  /** Transport hook invoked when a plan/role readOnly change should be pushed. */
  sendStatus?: (
    docName: string,
    payload: { readOnly: boolean; readOnlyReason: AgoraReadOnlyReason; reason: string | null },
  ) => void;
  /** Transport hook invoked right before closing a socket on removal / circle close / deletion. */
  sendRemoved?: (
    docName: string,
    payload: { code: string; message: string; removal?: AgoraRemovalNotice },
  ) => void;
}

export interface DisconnectSessionFilter {
  /** Close only connections authenticated with this session token hash. */
  sessionTokenHash?: string;
  /** Close all connections for the user EXCEPT those matching this session token hash. */
  excludeSessionTokenHash?: string;
}

export interface AgoraServerDeps {
  db: Db;
  config: AgoraConfig;
  resolveSession: CookieSessionResolver;
  resolveAccess: AccessResolver;
  /** Optional injectable clock (defaults to `() => new Date()`). */
  now?: () => Date;
  /** Optional rate-limiter check run on WebSocket upgrade before accepting. */
  checkUpgradeRateLimit?: (req: IncomingMessage) => Promise<boolean> | boolean;
  /** Optional preview-only Origin override (never set in production). */
  allowOrigin?: (origin: string, req: Pick<IncomingMessage, 'headers'>) => boolean;
}

export interface AgoraHub {
  readonly config: AgoraConfig;
  readonly store: DebouncedAgoraStore;
  /** Clock used for session expiry checks. */
  readonly now: () => Date;
  /** Live Y.Docs currently held in memory, keyed by `docName`. */
  readonly docs: ReadonlyMap<string, Y.Doc>;
  /** Active connections by connection ID. */
  readonly connections: ReadonlyMap<string, ManagedConnection>;

  /** Check HTTP upgrade headers (flag, Origin, rate limit, cookie presence). */
  checkUpgrade(req: IncomingMessage): Promise<
    | { ok: true; user: SessionIdentity }
    | { ok: false; status: number; code: AuthFailureCode; reason: string }
  >;

  /** Register a newly upgraded multiplexed socket (enforces per-user connection cap). */
  registerConnection(
    user: SessionIdentity,
    hooks: {
      close: (code?: number, reason?: string) => void;
      sendUpdate?: (docName: string, update: Uint8Array) => void;
      sendStatus?: (
        docName: string,
        payload: { readOnly: boolean; readOnlyReason: AgoraReadOnlyReason; reason: string | null },
      ) => void;
      sendRemoved?: (
        docName: string,
        payload: { code: string; message: string; removal?: AgoraRemovalNotice },
      ) => void;
    },
  ): ManagedConnection;

  /** Unregister a closed socket. */
  unregisterConnection(connId: string): void;

  /** Authenticate one document on a (possibly multiplexed) connection. */
  authenticateDocument(
    req: IncomingMessage,
    docName: string,
    conn?: ManagedConnection,
  ): Promise<DocumentAuthContext>;

  /** Enforce per-book unauth queue limit and pending-book cap on a connection. */
  recordUnauthMessage(conn: ManagedConnection, bookId?: string): void;

  /** Load (or return live) Y.Doc for `docName` from `agora_docs`. */
  loadDocument(docName: string): Promise<Y.Doc>;

  /**
   * Apply a raw client Yjs update for `docName` on `conn`:
   *  - enforces `maxPayloadBytes`,
   *  - enforces THAT document's `readOnly` right on the shared socket,
   *  - runs `applyUpdateWithServerRescue` for section bodies,
   *  - broadcasts the resulting update to other connected clients,
   *  - persists immediately (when `flushImmediately` is true) or schedules debounced persistence + JSON mirror.
   */
  handleClientUpdate(
    conn: ManagedConnection,
    docName: string,
    rawUpdate: Uint8Array,
    opts?: { flushImmediately?: boolean },
  ): Promise<
    | { accepted: true; rescue: ServerRescueReport | null }
    | { accepted: false; reason: string; code?: string }
  >;

  /** Persist a document immediately and refresh the JSON mirror in `manuscripts.doc`. */
  storeDocumentNow(docName: string): Promise<void>;

  /** Return all currently loaded live Y.Docs for a given Agora book ID. */
  getLiveDocsForBook(bookId: string): ReadonlyMap<string, Y.Doc>;

  /**
   * Bump the membership generation for `bookId` (and optionally `userId`) and evict
   * cached & in-flight per-book auth entries on open connections so role changes and
   * removals immediately take effect and never get poisoned by stale in-flight checks.
   */
  invalidateMemberAuth(bookId: string, userId?: string): void;

  /**
   * Close open connections for `userId` immediately (optionally scoped to one `bookId`
   * and/or filtered by session token hash).
   * Used when a member is removed, leaves, signs out, or their account is deleted.
   */
  disconnectUser(
    userId: string,
    bookId?: string,
    reason?: string,
    notice?: AgoraRemovalNotice,
    sessionFilter?: DisconnectSessionFilter,
  ): number;

  /**
   * Close EVERY open connection touching `bookId` and evict its live Y.Docs from memory.
   * Used when a circle is closed, a book is deleted, or the owner deletes their account.
   */
  disconnectBook(
    bookId: string,
    reason?: string,
    noticesByUser?: ReadonlyMap<string, AgoraRemovalNotice>,
  ): number;

  /**
   * Update `readOnly` immediately across every open connection for `userId`
   * when their subscription lapses (`paused`) or renews (`subscribed`/`grace`).
   */
  updateUserPlanState(userId: string, plan: AgoraPlanStatus): number;

  /**
   * Re-check `resolveAccess` for every currently connected user and push any
   * plan-state transition (e.g. trial expiry or subscription pause) live.
   */
  refreshConnectedPlanStates(): Promise<number>;

  /**
   * Open a direct server-side handle to a live Y.Doc for three-way outside writes
   * (MCP / Aris) and owner-only in-place snapshot restores.
   */
  openDirectConnection(
    docName: string,
    context?: Record<string, unknown>,
  ): Promise<DirectConnectionHandle>;

  /** Test-only helper to simulate a stale `docStateBytes` entry for I-3 verification. */
  debugSetDocStateBytesForTest(docName: string, bytes: number): void;

  /** Flush all debounced writes and tear down live state cleanly. */
  shutdown(): Promise<void>;
}

let nextConnSeq = 1;

export function createAgoraHub(deps: AgoraServerDeps): AgoraHub {
  const { db, config, resolveSession, resolveAccess, checkUpgradeRateLimit, allowOrigin } = deps;
  const now = deps.now ?? (() => new Date());
  const liveDocs = new Map<string, Y.Doc>();
  const docStateBytes = new Map<string, number>();
  const poisonedDocs = new Set<string>();
  const connections = new Map<string, ManagedConnection>();
  let membershipGenSeq = 0;
  const bookMembershipGen = new Map<string, number>();
  const memberBookMembershipGen = new Map<string, number>();

  const currentMembershipGen = (bookId: string, userId: string): number =>
    Math.max(bookMembershipGen.get(bookId) ?? 0, memberBookMembershipGen.get(`${bookId}:${userId}`) ?? 0);

  const evictPoisonedDocIfUnheld = (docName: string): void => {
    if (!poisonedDocs.has(docName)) return;
    for (const c of connections.values()) {
      if (!c.closed && c.documents.has(docName)) return;
    }
    const parsed = parseAgoraDocName(docName);
    if (parsed) store.cancelDoc(parsed.bookId, docName);
    const stale = liveDocs.get(docName);
    liveDocs.delete(docName);
    docStateBytes.delete(docName);
    poisonedDocs.delete(docName);
    stale?.destroy();
  };

  const invalidateMemberAuth: AgoraHub['invalidateMemberAuth'] = (bookId, userId) => {
    const nextGen = ++membershipGenSeq;
    if (userId) {
      memberBookMembershipGen.set(`${bookId}:${userId}`, nextGen);
    } else {
      bookMembershipGen.set(bookId, nextGen);
    }
    for (const c of connections.values()) {
      if (c.closed) continue;
      if (userId && c.userId !== userId) continue;
      c.bookAuths.delete(bookId);
      c.pendingBookAuths.delete(bookId);
      const queuedForBook = c.pendingBookQueues.get(bookId) ?? 0;
      if (queuedForBook > 0) {
        c.pendingBookQueues.delete(bookId);
        c.unauthQueued = Math.max(0, c.unauthQueued - queuedForBook);
      }
    }
  };

  const getLiveDocsForBook = (bookId: string): ReadonlyMap<string, Y.Doc> => {
    const prefix = `book/${bookId}/`;
    const subset = new Map<string, Y.Doc>();
    for (const [name, doc] of liveDocs) {
      if (name.startsWith(prefix)) subset.set(name, doc);
    }
    return subset;
  };

  const store = new DebouncedAgoraStore(db, config.storeDebounceMs, getLiveDocsForBook);

  const countUserConnections = (userId: string): number => {
    let n = 0;
    for (const c of connections.values()) {
      if (!c.closed && c.userId === userId) n++;
    }
    return n;
  };

  const checkUpgrade: AgoraHub['checkUpgrade'] = async (req) => {
    const lang = pickAgoraLang(req.headers['accept-language']);
    if (!config.enabled) {
      return { ok: false, status: 404, code: 'flag_off', reason: agoraT('agora.error.notEnabled', undefined, lang) };
    }
    const originCheck = verifyUpgradeOrigin(req, config.appBaseUrl, allowOrigin, lang);
    if (!originCheck.ok) {
      return { ok: false, status: 403, code: 'invalid_origin', reason: originCheck.reason };
    }
    if (checkUpgradeRateLimit) {
      const allowed = await checkUpgradeRateLimit(req);
      if (!allowed) {
        return {
          ok: false,
          status: 429,
          code: 'connection_cap',
          reason: agoraT('agora.error.tooManyUpgrades', undefined, lang),
        };
      }
    }
    const user = await resolveSession(req);
    if (!user) {
      return {
        ok: false,
        status: 401,
        code: 'unauthenticated',
        reason: agoraT('agora.error.signInRequired', undefined, lang),
      };
    }
    if (!isAccountAllowedForAgora(config, user.id)) {
      return {
        ok: false,
        status: 403,
        code: 'not_allowed',
        reason: agoraT('agora.error.notAllowed', undefined, lang),
      };
    }
    if (countUserConnections(user.id) >= config.maxConnectionsPerUser) {
      return {
        ok: false,
        status: 429,
        code: 'connection_cap',
        reason: agoraT('agora.error.connectionLimit', { max: config.maxConnectionsPerUser }, lang),
      };
    }
    return { ok: true, user };
  };

  const registerConnection: AgoraHub['registerConnection'] = (user, hooks) => {
    if (countUserConnections(user.id) >= config.maxConnectionsPerUser) {
      throw new AgoraAuthError(
        'connection_cap',
        429,
        agoraT('agora.error.connectionLimit', { max: config.maxConnectionsPerUser }),
      );
    }
    const id = `agora-conn-${nextConnSeq++}`;
    const conn: ManagedConnection = {
      id,
      userId: user.id,
      email: user.email,
      sessionTokenHash: user.sessionTokenHash ?? null,
      sessionExpiresAt: toEpochMs(user.expiresAt),
      documents: new Map(),
      bookAuths: new Map(),
      pendingBookAuths: new Map(),
      pendingBookQueues: new Map(),
      unauthQueued: 0,
      closed: false,
      close: (code = 1000, reason = '') => {
        if (conn.closed) return;
        conn.closed = true;
        conn.closeReason = reason;
        const heldDocs = [...conn.documents.keys()];
        conn.documents.clear();
        conn.pendingBookAuths.clear();
        conn.pendingBookQueues.clear();
        conn.unauthQueued = 0;
        connections.delete(id);
        for (const dn of heldDocs) evictPoisonedDocIfUnheld(dn);
        hooks.close(code, reason);
      },
      sendUpdate: hooks.sendUpdate,
      sendStatus: hooks.sendStatus,
      sendRemoved: hooks.sendRemoved,
    };
    connections.set(id, conn);
    return conn;
  };

  const unregisterConnection: AgoraHub['unregisterConnection'] = (connId) => {
    const conn = connections.get(connId);
    if (conn) {
      conn.closed = true;
      const heldDocs = [...conn.documents.keys()];
      conn.documents.clear();
      conn.bookAuths.clear();
      conn.pendingBookAuths.clear();
      conn.pendingBookQueues.clear();
      conn.unauthQueued = 0;
      connections.delete(connId);
      for (const dn of heldDocs) evictPoisonedDocIfUnheld(dn);
    }
  };

  const buildDocumentAuthContext = (
    bookAuth: CachedBookAuth,
    parsed: { docName: string; kind: 'spine' | 'section' },
  ): DocumentAuthContext => ({
    userId: bookAuth.userId,
    email: bookAuth.email,
    bookId: bookAuth.bookId,
    manuscriptId: bookAuth.manuscriptId,
    docName: parsed.docName,
    docKind: parsed.kind,
    role: bookAuth.role,
    readOnly: bookAuth.readOnly,
    readOnlyReason: bookAuth.readOnlyReason,
    readOnlyMessage: bookAuth.readOnlyMessage,
    plan: bookAuth.plan,
  });

  const authenticateDocument: AgoraHub['authenticateDocument'] = async (req, docName, conn) => {
    const lang = pickAgoraLang(req.headers['accept-language']);
    if (!config.enabled) {
      throw new AgoraAuthError('flag_off', 404, agoraT('agora.error.notEnabled', undefined, lang));
    }
    const originCheck = verifyUpgradeOrigin(req, config.appBaseUrl, allowOrigin, lang);
    if (!originCheck.ok) {
      throw new AgoraAuthError('invalid_origin', 403, originCheck.reason);
    }
    const parsed = parseAgoraDocName(docName);
    if (!parsed) {
      throw new AgoraAuthError('invalid_doc_name', 400, agoraT('agora.error.invalidDocName', undefined, lang));
    }

    for (let attempt = 0; attempt < 3; attempt++) {
      if (conn) {
        const cached = conn.bookAuths.get(parsed.bookId);
        if (cached) {
          const isExpired = cached.expiresAt !== null && cached.expiresAt <= now().getTime();
          if (!isExpired && cached.membershipGen === currentMembershipGen(parsed.bookId, cached.userId)) {
            const ctx = buildDocumentAuthContext(cached, parsed);
            if (!conn.closed) conn.documents.set(parsed.docName, ctx);
            return ctx;
          }
          conn.bookAuths.delete(parsed.bookId);
        }
      }

      let pending = conn?.pendingBookAuths.get(parsed.bookId);
      if (!pending) {
        let settled = false;
        let myPending!: Promise<CachedBookAuth>;
        const runBookAuth = async (): Promise<CachedBookAuth> => {
          try {
            const user = await resolveSession(req);
            const sessionExpMs = toEpochMs(user?.expiresAt);
            if (!user || (sessionExpMs !== null && sessionExpMs <= now().getTime())) {
              throw new AgoraAuthError('unauthenticated', 401, agoraT('agora.error.signInRequired', undefined, lang));
            }
            if (!isAccountAllowedForAgora(config, user.id)) {
              throw new AgoraAuthError('not_allowed', 403, agoraT('agora.error.notAllowed', undefined, lang));
            }
            if (conn) {
              if (user.sessionTokenHash) conn.sessionTokenHash = user.sessionTokenHash;
              conn.sessionExpiresAt = sessionExpMs;
            }
            const startGen = currentMembershipGen(parsed.bookId, user.id);
            const resolved = await resolveAgoraMembership(db, config, resolveAccess, parsed.bookId, user.id, lang);
            if (!resolved.ok) {
              throw new AgoraAuthError(resolved.code, resolved.status, resolved.reason, resolved.removal);
            }
            const bookAuth: CachedBookAuth = {
              userId: user.id,
              email: user.email,
              bookId: parsed.bookId,
              manuscriptId: resolved.membership.manuscriptId,
              role: resolved.membership.role,
              readOnly: resolved.membership.readOnly,
              readOnlyReason: resolved.membership.readOnlyReason,
              readOnlyMessage: resolved.membership.readOnlyMessage,
              plan: resolved.membership.plan,
              membershipGen: startGen,
              expiresAt: sessionExpMs,
            };
            // Only cache if membership generation has NOT changed while this DB check was in flight.
            const endGen = currentMembershipGen(parsed.bookId, user.id);
            if (conn && !conn.closed && endGen === startGen) {
              conn.bookAuths.set(parsed.bookId, bookAuth);
            }
            return bookAuth;
          } finally {
            settled = true;
            if (conn && conn.pendingBookAuths.get(parsed.bookId) === myPending) {
              conn.pendingBookAuths.delete(parsed.bookId);
              const queuedForBook = conn.pendingBookQueues.get(parsed.bookId) ?? 0;
              conn.pendingBookQueues.delete(parsed.bookId);
              conn.unauthQueued = Math.max(0, conn.unauthQueued - queuedForBook);
            }
          }
        };

        myPending = runBookAuth();
        pending = myPending;
        if (conn && !settled) {
          conn.pendingBookAuths.set(parsed.bookId, pending);
        }
      }

      const bookAuth = await pending;
      // If membership changed while the auth check was in flight, discard the stale result and re-check.
      if (currentMembershipGen(parsed.bookId, bookAuth.userId) !== bookAuth.membershipGen) {
        conn?.bookAuths.delete(parsed.bookId);
        continue;
      }

      const ctx = buildDocumentAuthContext(bookAuth, parsed);
      if (conn && !conn.closed) {
        conn.documents.set(parsed.docName, ctx);
      }
      return ctx;
    }

    // Retryable code (503) — never misreport concurrent role changes as terminal `removed` (M-3).
    throw new AgoraAuthError('auth_retry', 503, agoraT('agora.error.authFailed', undefined, lang));
  };

  const recordUnauthMessage: AgoraHub['recordUnauthMessage'] = (conn, bookId = '__socket__') => {
    if (bookId !== '__socket__' && conn.bookAuths.has(bookId)) {
      return;
    }
    if (!conn.pendingBookQueues.has(bookId) && conn.pendingBookQueues.size >= config.maxPendingAuthBooks) {
      const msg = agoraT('agora.error.unauthQueueLimit');
      conn.close(4408, msg);
      throw new AgoraAuthError('connection_cap', 429, msg);
    }
    const next = (conn.pendingBookQueues.get(bookId) ?? 0) + 1;
    conn.pendingBookQueues.set(bookId, next);
    conn.unauthQueued++;
    if (next > config.unauthQueueLimit) {
      const msg = agoraT('agora.error.unauthQueueLimit');
      conn.close(4408, msg);
      throw new AgoraAuthError('connection_cap', 429, msg);
    }
  };

  const loadDocument: AgoraHub['loadDocument'] = async (docName) => {
    const existing = liveDocs.get(docName);
    if (existing) return existing;

    const parsed = parseAgoraDocName(docName);
    if (!parsed) {
      throw new AgoraAuthError('invalid_doc_name', 400, agoraT('agora.error.invalidDocName'));
    }
    const doc = new Y.Doc();
    const state = await loadAgoraDocState(db, parsed.bookId, parsed.docName);
    if (state && state.byteLength > 0) {
      Y.applyUpdate(doc, state, 'agora:load');
    }
    liveDocs.set(parsed.docName, doc);
    docStateBytes.set(parsed.docName, state?.byteLength ?? 0);
    return doc;
  };

  const broadcastUpdate = (docName: string, update: Uint8Array, excludeConnId?: string): void => {
    if (update.byteLength === 0) return;
    for (const c of connections.values()) {
      if (c.closed || c.id === excludeConnId) continue;
      if (c.documents.has(docName)) {
        c.sendUpdate?.(docName, update);
      }
    }
  };

  const storeDocumentNow: AgoraHub['storeDocumentNow'] = async (docName) => {
    const parsed = parseAgoraDocName(docName);
    const doc = liveDocs.get(docName);
    if (!parsed || !doc) return;
    const state = Y.encodeStateAsUpdate(doc);
    docStateBytes.set(docName, state.byteLength);
    await store.storeNow(parsed.bookId, parsed.docName, state);
  };

  const handleClientUpdate: AgoraHub['handleClientUpdate'] = async (conn, docName, rawUpdate, opts) => {
    if (conn.closed) {
      return { accepted: false, reason: agoraT('agora.error.connectionClosed') };
    }
    if (rawUpdate.byteLength > config.maxPayloadBytes) {
      const msg = agoraT('agora.error.payloadTooLarge');
      conn.close(1009, msg);
      return { accepted: false, code: 'payload_too_large', reason: msg };
    }
    const ctx = conn.documents.get(docName);
    if (!ctx) {
      return { accepted: false, reason: agoraT('agora.error.docNotAuthed') };
    }
    if (ctx.readOnly) {
      return {
        accepted: false,
        reason: ctx.readOnlyMessage ?? agoraT('agora.error.readOnlyDoc'),
      };
    }

    const doc = await loadDocument(docName);
    const knownBytes = docStateBytes.get(docName);
    const PROBE_MARGIN_BYTES = 131_072; // 128 KiB headroom before probing
    const needsSizeProbe =
      knownBytes === undefined ||
      knownBytes + rawUpdate.byteLength > MAX_AGORA_DOC_STATE_BYTES - PROBE_MARGIN_BYTES;

    // C-1: Spine updates that may touch comments (~c: / comments / c:) or happen on a spine
    // that already holds comments must pass server-side comment integrity verification on a
    // disposable probe Y.Doc before touching the live doc.
    const beforeSpineComments = ctx.docKind === 'spine' ? snapshotSpineComments(doc) : null;
    const needsCommentProbe =
      beforeSpineComments !== null &&
      (beforeSpineComments.comments.size > 0 || rawUpdateMayTouchComments(rawUpdate));

    if (needsSizeProbe || needsCommentProbe) {
      const beforeState = Y.encodeStateAsUpdate(doc);
      docStateBytes.set(docName, beforeState.byteLength);
      const mustProbeSize =
        beforeState.byteLength + rawUpdate.byteLength > MAX_AGORA_DOC_STATE_BYTES - PROBE_MARGIN_BYTES;

      if (mustProbeSize || needsCommentProbe) {
        const probe = new Y.Doc();
        try {
          if (beforeState.byteLength > 0) Y.applyUpdate(probe, beforeState, 'agora:probe');
          if (ctx.docKind === 'section') {
            applyUpdateWithServerRescue(probe, rawUpdate, `agora:probe:${conn.id}`);
          } else {
            Y.applyUpdate(probe, rawUpdate, `agora:probe:${conn.id}`);
          }
          if (needsCommentProbe && beforeSpineComments) {
            const afterSpineComments = snapshotSpineComments(probe);
            if (!validateSpineCommentIntegrity(beforeSpineComments, afterSpineComments)) {
              return {
                accepted: false,
                code: 'write_refused',
                reason: agoraT('agora.error.commentSocketRefused'),
              };
            }
          }
          if (mustProbeSize) {
            const probeState = Y.encodeStateAsUpdate(probe);
            if (probeState.byteLength > MAX_AGORA_DOC_STATE_BYTES) {
              return {
                accepted: false,
                code: 'doc_too_large',
                reason: agoraT('agora.error.docTooLarge'),
              };
            }
          }
        } finally {
          probe.destroy();
        }
      }
    }

    const beforeSV = Y.encodeStateVector(doc);
    let rescue: ServerRescueReport | null = null;
    if (ctx.docKind === 'section') {
      rescue = applyUpdateWithServerRescue(doc, rawUpdate, `agora:client:${conn.id}`);
    } else {
      Y.applyUpdate(doc, rawUpdate, `agora:client:${conn.id}`);
    }

    const fullState = Y.encodeStateAsUpdate(doc);
    docStateBytes.set(docName, fullState.byteLength);

    // I-3: The pre-probe above is the sole size gate. If a post-apply size overflow ever
    // happens anyway (e.g. stale `docStateBytes`), treat it as an internal error: never keep
    // the refused update in the live doc — close the sender and evict/reload once unheld.
    const handlePostApplyOverflow = (): { accepted: false; code: string; reason: string } => {
      const reason = agoraT('agora.error.docTooLarge');
      poisonedDocs.add(docName);
      store.cancelDoc(ctx.bookId, docName);
      conn.close(1011, 'doc_too_large');
      evictPoisonedDocIfUnheld(docName);
      return {
        accepted: false,
        code: 'doc_too_large',
        reason,
      };
    };

    if (fullState.byteLength > MAX_AGORA_DOC_STATE_BYTES) {
      return handlePostApplyOverflow();
    }

    const diffForOthers = Y.encodeStateAsUpdate(doc, beforeSV);

    if (opts?.flushImmediately) {
      try {
        await store.storeNow(ctx.bookId, docName, fullState, { mirrorImmediately: false });
      } catch (err) {
        if (err instanceof AgoraDocTooLargeError) {
          return handlePostApplyOverflow();
        }
        throw err;
      }
    } else {
      store.scheduleStore(ctx.bookId, docName, fullState);
    }

    // Broadcast server's merged diff (including any server-rescued letters) only after
    // persistence succeeds or is scheduled within the size limit.
    broadcastUpdate(docName, diffForOthers, rescue && rescue.rescued > 0 ? undefined : conn.id);

    return { accepted: true, rescue };
  };

  const disconnectUser: AgoraHub['disconnectUser'] = (
    userId,
    bookId,
    reason = agoraT('agora.close.removed'),
    notice,
    sessionFilter,
  ) => {
    if (bookId) {
      invalidateMemberAuth(bookId, userId);
    }
    let affected = 0;
    const closeCode = !bookId && reason === 'signed_out' ? 4401 : 4403;
    for (const c of [...connections.values()]) {
      if (c.closed || c.userId !== userId) continue;
      if (sessionFilter?.sessionTokenHash && c.sessionTokenHash !== sessionFilter.sessionTokenHash) {
        continue;
      }
      if (
        sessionFilter?.excludeSessionTokenHash &&
        c.sessionTokenHash === sessionFilter.excludeSessionTokenHash
      ) {
        continue;
      }
      if (!bookId) {
        c.bookAuths.clear();
        c.pendingBookAuths.clear();
        c.documents.clear();
        if (notice) {
          const firstDoc = `book/${notice.agoraBookId}/spine`;
          c.sendRemoved?.(firstDoc, { code: 'removed', message: notice.headline || reason, removal: notice });
        }
        c.close(closeCode, reason);
        affected++;
        continue;
      }
      let matchedDocName: string | null = null;
      for (const [docName, docCtx] of c.documents) {
        if (docCtx.bookId === bookId) {
          matchedDocName = docName;
          break;
        }
      }
      const touchesBook =
        matchedDocName !== null || c.bookAuths.has(bookId) || c.pendingBookAuths.has(bookId);
      if (touchesBook) {
        c.bookAuths.delete(bookId);
        c.pendingBookAuths.delete(bookId);
        c.pendingBookQueues.delete(bookId);
        if (notice) {
          c.sendRemoved?.(matchedDocName ?? `book/${bookId}/spine`, {
            code: 'removed',
            message: notice.headline || reason,
            removal: notice,
          });
        }
        // Close the connection immediately so the removed user cannot keep reading or writing.
        c.close(4403, reason);
        affected++;
      }
    }
    return affected;
  };

  const disconnectBook: AgoraHub['disconnectBook'] = (
    bookId,
    reason = 'circle_closed',
    noticesByUser,
  ) => {
    invalidateMemberAuth(bookId);
    store.cancelBook(bookId);
    let affected = 0;
    for (const c of [...connections.values()]) {
      if (c.closed) continue;
      let matchedDocName: string | null = null;
      for (const [docName, docCtx] of c.documents) {
        if (docCtx.bookId === bookId) {
          matchedDocName = docName;
          break;
        }
      }
      const touchesBook =
        matchedDocName !== null || c.bookAuths.has(bookId) || c.pendingBookAuths.has(bookId);
      if (!touchesBook) continue;
      c.bookAuths.delete(bookId);
      c.pendingBookAuths.delete(bookId);
      c.pendingBookQueues.delete(bookId);
      const notice = noticesByUser?.get(c.userId);
      if (notice) {
        c.sendRemoved?.(matchedDocName ?? `book/${bookId}/spine`, {
          code: 'removed',
          message: notice.headline || reason,
          removal: notice,
        });
      }
      c.close(4403, reason);
      affected++;
    }
    const prefix = `book/${bookId}/`;
    for (const name of [...liveDocs.keys()]) {
      if (name.startsWith(prefix)) {
        liveDocs.delete(name);
        docStateBytes.delete(name);
      }
    }
    return affected;
  };

  const updateUserPlanState: AgoraHub['updateUserPlanState'] = (userId, plan) => {
    let updated = 0;
    for (const c of connections.values()) {
      if (c.closed || c.userId !== userId) continue;
      for (const bookAuth of c.bookAuths.values()) {
        const canRoleWrite = bookAuth.role === 'owner' || bookAuth.role === 'co_author';
        bookAuth.readOnly = !canRoleWrite || !plan.paid;
        bookAuth.readOnlyReason = !plan.paid
          ? 'plan_lapsed'
          : !canRoleWrite
            ? bookAuth.role === 'reviewer'
              ? 'reviewer'
              : 'viewer'
            : null;
        bookAuth.readOnlyMessage = !plan.paid
          ? plan.reason
          : !canRoleWrite
            ? bookAuth.role === 'reviewer'
              ? agoraT('agora.reviewerReadOnly')
              : agoraT('agora.viewerReadOnly')
            : null;
        bookAuth.plan = plan;
      }
      for (const [docName, ctx] of c.documents) {
        const canRoleWrite = ctx.role === 'owner' || ctx.role === 'co_author';
        const nextReadOnly = !canRoleWrite || !plan.paid;
        const nextReason: AgoraReadOnlyReason = !plan.paid
          ? 'plan_lapsed'
          : !canRoleWrite
            ? ctx.role === 'reviewer'
              ? 'reviewer'
              : 'viewer'
            : null;
        const nextMessage = !plan.paid
          ? plan.reason
          : !canRoleWrite
            ? ctx.role === 'reviewer'
              ? agoraT('agora.reviewerReadOnly')
              : agoraT('agora.viewerReadOnly')
            : null;
        if (
          ctx.readOnly !== nextReadOnly ||
          ctx.readOnlyReason !== nextReason ||
          ctx.readOnlyMessage !== nextMessage
        ) {
          ctx.readOnly = nextReadOnly;
          ctx.readOnlyReason = nextReason;
          ctx.readOnlyMessage = nextMessage;
          ctx.plan = plan;
          c.sendStatus?.(docName, {
            readOnly: nextReadOnly,
            readOnlyReason: nextReason,
            reason: nextMessage,
          });
          updated++;
        }
      }
    }
    return updated;
  };

  const refreshConnectedPlanStates: AgoraHub['refreshConnectedPlanStates'] = async () => {
    const userIds = new Set<string>();
    for (const c of connections.values()) {
      if (!c.closed && (c.documents.size > 0 || c.bookAuths.size > 0)) userIds.add(c.userId);
    }
    let updated = 0;
    for (const userId of userIds) {
      try {
        const plan = evaluateAgoraPlan(await resolveAccess(userId));
        updated += updateUserPlanState(userId, plan);
      } catch (err) {
        console.error('[agora] plan state refresh failed', { userId, err });
      }
    }
    return updated;
  };

  const openDirectConnection: AgoraHub['openDirectConnection'] = async (docName, _context) => {
    const parsed = parseAgoraDocName(docName);
    if (!parsed) {
      throw new AgoraAuthError('invalid_doc_name', 400, agoraT('agora.error.invalidDocName'));
    }
    const doc = await loadDocument(docName);
    let dirty = false;

    return {
      document: doc,
      transact: async (fn) => {
        const beforeSV = Y.encodeStateVector(doc);
        doc.transact(() => fn(doc), 'agora:direct');
        const diff = Y.encodeStateAsUpdate(doc, beforeSV);
        if (diff.byteLength > 2) {
          dirty = true;
          docStateBytes.set(parsed.docName, Y.encodeStateAsUpdate(doc).byteLength);
          broadcastUpdate(docName, diff);
        }
      },
      disconnect: async () => {
        if (dirty) {
          const fullState = Y.encodeStateAsUpdate(doc);
          docStateBytes.set(parsed.docName, fullState.byteLength);
          await storeAgoraDocState(db, parsed.bookId, parsed.docName, fullState);
          await mirrorAgoraToManuscript(db, parsed.bookId, getLiveDocsForBook(parsed.bookId));
        }
      },
    };
  };

  const debugSetDocStateBytesForTest: AgoraHub['debugSetDocStateBytesForTest'] = (docName, bytes) => {
    docStateBytes.set(docName, bytes);
  };

  const shutdown: AgoraHub['shutdown'] = async () => {
    const reason = agoraT('agora.close.shutdown');
    for (const c of [...connections.values()]) {
      c.close(1001, reason);
    }
    await store.flushAll();
    liveDocs.clear();
    docStateBytes.clear();
    poisonedDocs.clear();
  };

  return {
    config,
    store,
    now,
    docs: liveDocs,
    connections,
    checkUpgrade,
    registerConnection,
    unregisterConnection,
    authenticateDocument,
    recordUnauthMessage,
    loadDocument,
    handleClientUpdate,
    storeDocumentNow,
    getLiveDocsForBook,
    invalidateMemberAuth,
    disconnectUser,
    disconnectBook,
    updateUserPlanState,
    refreshConnectedPlanStates,
    openDirectConnection,
    debugSetDocStateBytesForTest,
    shutdown,
  };
}
