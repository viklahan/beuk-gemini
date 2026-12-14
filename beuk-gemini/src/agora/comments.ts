/**
 * Agora — Server-validated margin comments & replies (Ask 7.1 + Round 6).
 *
 * Every comment mutation (create, reply, edit, resolve/unresolve, delete) for
 * ALL roles (owner, co_author, reviewer) flows through this module:
 *  1. Fresh DB membership & role check via `resolveAgoraMembership` (never stale cache).
 *  2. Server stamps `authorId` and `authorName` from the authenticated session
 *     (any client-supplied author fields are ignored).
 *  3. Enforces body/reply/quote length caps, per-section comment cap (200),
 *     per-comment reply cap (100), spine state size bound (5 MiB minus 64 KiB
 *     headroom so structural chapter edits stay open), and validates `@mentions`
 *     strictly against active, non-removed circle members (bounded to max 10).
 *  4. Only the comment author may edit a comment's text/category/mentions (I-2);
 *     the book owner may resolve or delete any comment.
 *  5. Listing comments annotates deleted user accounts with `deactivated: true`
 *     and returns `deactivatedAuthorIds` without rewriting stored `authorId`/`authorName` (M-7).
 *  6. Writes into the live spine `Y.Doc` section map (`~c:<id>`) via
 *     `hub.openDirectConnection` + `readNoteField`/`writeNoteField` so changes
 *     broadcast live over WebSockets, persist to `agora_docs`, mirror once to
 *     `manuscripts` inside `disconnect()` (M-9), and NEVER enter exported EPUB/PDF/DOCX prose.
 */

import { randomUUID } from 'node:crypto';
import * as Y from 'yjs';
import {
  keyOfId,
  readNoteField,
  sectionByKey,
  sectionFields,
  sectionKeys,
  writeNoteField,
} from '../book/editor/index.js';
import type { Db } from '../db.js';
import {
  displayNameFromEmail,
  resolveAgoraMembership,
  roleHasRight,
  type AccessResolver,
} from './access.js';
import type { AgoraHub, SessionIdentity } from './hub.js';
import { MAX_AGORA_DOC_STATE_BYTES } from './storage.js';
import { agoraT } from './strings.js';
import {
  AGORA_COMMENT_MAX_BODY_CHARS,
  AGORA_COMMENT_MAX_MENTIONS,
  AGORA_COMMENT_MAX_QUOTE_CHARS,
  AGORA_MAX_COMMENTS_PER_SECTION,
  AGORA_MAX_REPLIES_PER_COMMENT,
  AGORA_REPLY_MAX_BODY_CHARS,
  spineDocName,
  type AgoraComment,
  type AgoraCommentAnchor,
  type AgoraCommentCategory,
  type AgoraCommentReply,
  type AgoraConfig,
  type AgoraRole,
} from './types.js';

/** Headroom reserved on the 5 MiB spine doc so chapter renames/reorders always fit (I-1). */
export const AGORA_COMMENT_SPINE_HEADROOM_BYTES = 64 * 1024;

const VALID_CATEGORIES = new Set<AgoraCommentCategory>([
  'general',
  'craft',
  'continuity',
  'research',
  'cut',
]);

export class AgoraCommentError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'AgoraCommentError';
    this.status = status;
    this.code = code;
  }
}

export interface AgoraCommentCtx {
  db: Db;
  config: AgoraConfig;
  hub: AgoraHub;
  resolveAccess: AccessResolver;
  bookId: string;
  user: SessionIdentity;
  lang?: string;
}

function normalizeCategory(raw: unknown): AgoraCommentCategory {
  if (typeof raw === 'string' && VALID_CATEGORIES.has(raw as AgoraCommentCategory)) {
    return raw as AgoraCommentCategory;
  }
  return 'general';
}

function normalizeAnchor(raw: unknown): AgoraCommentAnchor {
  const a = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const str = (v: unknown, max: number): string =>
    typeof v === 'string' ? v.slice(0, max) : '';
  const offsetRaw = typeof a.offset === 'number' && Number.isFinite(a.offset) ? Math.floor(a.offset) : 0;
  return {
    quote: str(a.quote, AGORA_COMMENT_MAX_QUOTE_CHARS),
    before: str(a.before, 160),
    after: str(a.after, 160),
    offset: Math.max(0, offsetRaw),
  };
}

function validateBody(raw: unknown, maxChars: number, lang: string): string {
  if (typeof raw !== 'string') {
    throw new AgoraCommentError(
      400,
      'invalid_body',
      agoraT('agora.error.commentBodyRequired', undefined, lang),
    );
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new AgoraCommentError(
      400,
      'empty_body',
      agoraT('agora.error.commentBodyEmpty', undefined, lang),
    );
  }
  if (trimmed.length > maxChars) {
    throw new AgoraCommentError(
      400,
      'body_too_long',
      agoraT('agora.error.commentBodyTooLong', { max: maxChars }, lang),
    );
  }
  return trimmed;
}

/** Validate `@mentions` against active, non-removed circle members of `bookId`. */
async function validateMentions(
  db: Db,
  bookId: string,
  raw: unknown,
  lang: string,
): Promise<string[]> {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) {
    throw new AgoraCommentError(
      400,
      'invalid_mentions',
      agoraT('agora.error.commentMentionsInvalid', undefined, lang),
    );
  }
  if (raw.length > AGORA_COMMENT_MAX_MENTIONS) {
    throw new AgoraCommentError(
      400,
      'too_many_mentions',
      agoraT('agora.error.commentMentionsTooMany', { max: AGORA_COMMENT_MAX_MENTIONS }, lang),
    );
  }
  const deduped: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item !== 'string' || !item.trim()) {
      throw new AgoraCommentError(
        400,
        'invalid_mentions',
        agoraT('agora.error.commentMentionInvalidId', undefined, lang),
      );
    }
    const id = item.trim();
    if (!seen.has(id)) {
      seen.add(id);
      deduped.push(id);
    }
  }
  if (deduped.length === 0) return [];

  const activeRes = await db.query<{ user_id: string }>(
    `select user_id from agora_members where book_id = $1 and removed_at is null`,
    [bookId],
  );
  const activeIds = new Set(activeRes.rows.map((r) => r.user_id));
  for (const id of deduped) {
    if (!activeIds.has(id)) {
      throw new AgoraCommentError(
        400,
        'invalid_mention_member',
        agoraT('agora.error.commentMentionNotMember', undefined, lang),
      );
    }
  }
  return deduped;
}

async function requireCommentMember(
  ctx: AgoraCommentCtx,
  right: 'read' | 'comment',
): Promise<{ role: AgoraRole; authorName: string }> {
  const lang = ctx.lang ?? 'en';
  const resolved = await resolveAgoraMembership(
    ctx.db,
    ctx.config,
    ctx.resolveAccess,
    ctx.bookId,
    ctx.user.id,
    lang,
  );
  if (!resolved.ok) {
    throw new AgoraCommentError(resolved.status, resolved.code, resolved.reason);
  }
  const { membership } = resolved;
  if (!roleHasRight(membership.role, right)) {
    throw new AgoraCommentError(
      403,
      'forbidden',
      agoraT('agora.error.commentForbidden', undefined, lang),
    );
  }
  if (right === 'comment' && !membership.plan.paid) {
    throw new AgoraCommentError(
      403,
      'plan_lapsed',
      membership.plan.reason ?? agoraT('agora.lapsedReadOnly', undefined, lang),
    );
  }
  const authorName = displayNameFromEmail(ctx.user.email) || ctx.user.email;
  return { role: membership.role, authorName };
}

function readSectionComments(secMap: Y.Map<unknown>): AgoraComment[] {
  const raw = readNoteField(secMap, 'comments');
  if (!Array.isArray(raw)) return [];
  return raw.filter((item): item is AgoraComment =>
    Boolean(item && typeof item === 'object' && typeof (item as { id?: unknown }).id === 'string'),
  );
}

function readSectionMeta(map: Y.Map<unknown>, fallbackKey: string): { secId: string; title: string } {
  const fields = Object.fromEntries(sectionFields(map));
  const secId = typeof fields.id === 'string' && fields.id ? fields.id : fallbackKey;
  const title =
    typeof fields.title === 'string' && fields.title
      ? fields.title
      : typeof fields.name === 'string' && fields.name
        ? fields.name
        : '';
  return { secId, title };
}

function resolveSectionInSpine(
  spine: Y.Doc,
  lang: string,
  sectionKey?: string,
  sectionId?: string,
): { key: string; secId: string; title: string; map: Y.Map<unknown> } {
  let key: string | null = null;
  if (typeof sectionKey === 'string' && sectionKey.trim()) {
    const candidate = sectionKey.trim();
    if (sectionByKey(spine, candidate) instanceof Y.Map) key = candidate;
  }
  if (!key && typeof sectionId === 'string' && sectionId.trim()) {
    key = keyOfId(spine, sectionId.trim());
  }
  if (!key) {
    throw new AgoraCommentError(
      404,
      'section_not_found',
      agoraT('agora.error.commentSectionNotFound', undefined, lang),
    );
  }
  const map = sectionByKey(spine, key);
  if (!(map instanceof Y.Map)) {
    throw new AgoraCommentError(
      404,
      'section_not_found',
      agoraT('agora.error.commentSectionNotFound', undefined, lang),
    );
  }
  const { secId, title } = readSectionMeta(map, key);
  return { key, secId, title, map };
}

function findCommentInSpine(
  spine: Y.Doc,
  commentId: string,
  lang: string,
  hintSectionKey?: string,
): {
  key: string;
  secId: string;
  title: string;
  map: Y.Map<unknown>;
  comments: AgoraComment[];
  index: number;
} {
  const keys = sectionKeys(spine);
  const orderedKeys =
    hintSectionKey && keys.includes(hintSectionKey)
      ? [hintSectionKey, ...keys.filter((k) => k !== hintSectionKey)]
      : keys;

  for (const key of orderedKeys) {
    const map = sectionByKey(spine, key);
    if (!(map instanceof Y.Map)) continue;
    const comments = readSectionComments(map);
    const index = comments.findIndex((c) => c.id === commentId);
    if (index >= 0) {
      const { secId, title } = readSectionMeta(map, key);
      return { key, secId, title, map, comments, index };
    }
  }
  throw new AgoraCommentError(
    404,
    'comment_not_found',
    agoraT('agora.error.commentNotFound', undefined, lang),
  );
}

/**
 * I-1: Probe a comment mutation on a disposable copy of the spine BEFORE touching
 * the live Y.Doc. Leaves `AGORA_COMMENT_SPINE_HEADROOM_BYTES` (64 KiB) free under
 * the 5 MiB doc cap so the owner can always rename/reorder chapters even if
 * comments reach the budget.
 */
function assertSpineFitsCommentMutation(
  liveSpine: Y.Doc,
  sectionKey: string,
  before: unknown,
  after: AgoraComment[],
  lang: string,
): void {
  const limit = MAX_AGORA_DOC_STATE_BYTES - AGORA_COMMENT_SPINE_HEADROOM_BYTES;
  const currentState = Y.encodeStateAsUpdate(liveSpine);
  const estimatedAdded = Buffer.byteLength(JSON.stringify(after), 'utf8');
  if (currentState.byteLength + estimatedAdded <= limit - 32_768) {
    return;
  }
  const probe = new Y.Doc();
  try {
    if (currentState.byteLength > 0) Y.applyUpdate(probe, currentState, 'agora:comment-probe');
    const probeMap = sectionByKey(probe, sectionKey);
    if (probeMap instanceof Y.Map) {
      writeNoteField(probe, probeMap, 'comments', before, after);
    }
    const nextBytes = Y.encodeStateAsUpdate(probe).byteLength;
    if (nextBytes > limit) {
      throw new AgoraCommentError(
        413,
        'doc_too_large',
        agoraT('agora.error.commentBookTooLarge', undefined, lang),
      );
    }
  } finally {
    probe.destroy();
  }
}

/**
 * M-7: Determine which comment/reply `authorId`s no longer have an account in `users`.
 * Removed/left circle members still exist in `users` and are NOT deactivated.
 */
async function findDeactivatedAuthorIds(
  db: Db,
  comments: readonly AgoraComment[],
): Promise<Set<string>> {
  const authorIds = new Set<string>();
  for (const c of comments) {
    if (typeof c.authorId === 'string' && c.authorId.trim()) {
      authorIds.add(c.authorId.trim());
    }
    if (Array.isArray(c.replies)) {
      for (const r of c.replies) {
        if (typeof r.authorId === 'string' && r.authorId.trim()) {
          authorIds.add(r.authorId.trim());
        }
      }
    }
  }
  if (authorIds.size === 0) return new Set();

  const ids = Array.from(authorIds);
  const existingRes = await db.query<{ id: string }>(
    'select id::text as id from users where id::text = any($1::text[])',
    [ids],
  );
  const existing = new Set(existingRes.rows.map((r) => r.id));
  const deactivated = new Set<string>();
  for (const id of ids) {
    if (!existing.has(id)) deactivated.add(id);
  }
  return deactivated;
}

/** List all margin comments across every section of an Agora book, marking deleted accounts as deactivated (M-7). */
export async function listAgoraComments(
  ctx: AgoraCommentCtx,
): Promise<{ comments: AgoraComment[]; deactivatedAuthorIds: string[] }> {
  await requireCommentMember(ctx, 'read');
  const spine = await ctx.hub.loadDocument(spineDocName(ctx.bookId));
  const rawList: AgoraComment[] = [];
  for (const key of sectionKeys(spine)) {
    const map = sectionByKey(spine, key);
    if (!(map instanceof Y.Map)) continue;
    const { secId, title: secTitle } = readSectionMeta(map, key);
    for (const c of readSectionComments(map)) {
      rawList.push({
        ...c,
        sectionKey: key,
        sectionId: secId,
        sectionTitle: secTitle,
      });
    }
  }

  const deactivatedSet = await findDeactivatedAuthorIds(ctx.db, rawList);
  const comments: AgoraComment[] = rawList.map((c) => {
    const isDeactivated = Boolean(c.authorId && deactivatedSet.has(c.authorId));
    const replies: AgoraCommentReply[] = Array.isArray(c.replies)
      ? c.replies.map((r) =>
          r.authorId && deactivatedSet.has(r.authorId) ? { ...r, deactivated: true } : { ...r },
        )
      : [];
    return {
      ...c,
      replies,
      ...(isDeactivated ? { deactivated: true } : {}),
    };
  });

  return { comments, deactivatedAuthorIds: Array.from(deactivatedSet) };
}

/** Create a server-validated, server-attributed margin comment on a section. */
export async function createAgoraComment(
  ctx: AgoraCommentCtx,
  input: {
    sectionKey?: unknown;
    sectionId?: unknown;
    body?: unknown;
    category?: unknown;
    anchor?: unknown;
    mentions?: unknown;
  },
): Promise<{ comment: AgoraComment; sectionKey: string; sectionId: string }> {
  const lang = ctx.lang ?? 'en';
  const { authorName } = await requireCommentMember(ctx, 'comment');
  const body = validateBody(input.body, AGORA_COMMENT_MAX_BODY_CHARS, lang);
  const category = normalizeCategory(input.category);
  const anchor = normalizeAnchor(input.anchor);
  const mentions = await validateMentions(ctx.db, ctx.bookId, input.mentions, lang);

  const nowIso = new Date().toISOString();
  const comment: AgoraComment = {
    id: randomUUID(),
    category,
    anchor,
    body,
    replies: [],
    resolved: false,
    resolvedAt: null,
    createdAt: nowIso,
    updatedAt: nowIso,
    authorId: ctx.user.id,
    authorName,
    ...(mentions.length > 0 ? { mentions } : {}),
  };

  let resolvedKey = '';
  let resolvedSecId = '';
  const conn = await ctx.hub.openDirectConnection(spineDocName(ctx.bookId), {
    source: 'agora:comment',
    actorUserId: ctx.user.id,
  });
  try {
    const spine = conn.document;
    const sec = resolveSectionInSpine(
      spine,
      lang,
      typeof input.sectionKey === 'string' ? input.sectionKey : undefined,
      typeof input.sectionId === 'string' ? input.sectionId : undefined,
    );
    const existing = readSectionComments(sec.map);
    if (existing.length >= AGORA_MAX_COMMENTS_PER_SECTION) {
      throw new AgoraCommentError(
        400,
        'comment_section_limit',
        agoraT('agora.error.commentSectionLimit', { max: AGORA_MAX_COMMENTS_PER_SECTION }, lang),
      );
    }
    const before = readNoteField(sec.map, 'comments');
    const after = [...existing, comment];
    assertSpineFitsCommentMutation(spine, sec.key, before, after, lang);

    resolvedKey = sec.key;
    resolvedSecId = sec.secId;
    await conn.transact((live) => {
      const liveMap = sectionByKey(live, sec.key);
      if (!(liveMap instanceof Y.Map)) {
        throw new AgoraCommentError(
          404,
          'section_not_found',
          agoraT('agora.error.commentSectionNotFound', undefined, lang),
        );
      }
      writeNoteField(live, liveMap, 'comments', before, after);
    });
  } finally {
    await conn.disconnect();
  }

  return {
    comment: { ...comment, sectionKey: resolvedKey, sectionId: resolvedSecId },
    sectionKey: resolvedKey,
    sectionId: resolvedSecId,
  };
}

/** Add a server-validated, server-attributed reply to an existing comment. */
export async function replyAgoraComment(
  ctx: AgoraCommentCtx,
  commentId: string,
  input: {
    body?: unknown;
    mentions?: unknown;
    sectionKey?: unknown;
  },
): Promise<{ comment: AgoraComment; reply: AgoraCommentReply; sectionKey: string; sectionId: string }> {
  const lang = ctx.lang ?? 'en';
  const { authorName } = await requireCommentMember(ctx, 'comment');
  const body = validateBody(input.body, AGORA_REPLY_MAX_BODY_CHARS, lang);
  const mentions = await validateMentions(ctx.db, ctx.bookId, input.mentions, lang);

  const nowIso = new Date().toISOString();
  const reply: AgoraCommentReply = {
    id: randomUUID(),
    body,
    createdAt: nowIso,
    authorId: ctx.user.id,
    authorName,
    ...(mentions.length > 0 ? { mentions } : {}),
  };

  let updatedComment: AgoraComment | null = null;
  let resolvedKey = '';
  let resolvedSecId = '';
  const conn = await ctx.hub.openDirectConnection(spineDocName(ctx.bookId), {
    source: 'agora:comment-reply',
    actorUserId: ctx.user.id,
  });
  try {
    const spine = conn.document;
    const found = findCommentInSpine(
      spine,
      commentId,
      lang,
      typeof input.sectionKey === 'string' ? input.sectionKey : undefined,
    );
    const target = found.comments[found.index]!;
    const existingReplies = Array.isArray(target.replies) ? target.replies : [];
    if (existingReplies.length >= AGORA_MAX_REPLIES_PER_COMMENT) {
      throw new AgoraCommentError(
        400,
        'comment_reply_limit',
        agoraT('agora.error.commentReplyLimit', { max: AGORA_MAX_REPLIES_PER_COMMENT }, lang),
      );
    }
    const before = readNoteField(found.map, 'comments');
    const next: AgoraComment = {
      ...target,
      replies: [...existingReplies, reply],
      updatedAt: nowIso,
    };
    const after = found.comments.slice();
    after[found.index] = next;
    assertSpineFitsCommentMutation(spine, found.key, before, after, lang);

    resolvedKey = found.key;
    resolvedSecId = found.secId;
    await conn.transact((live) => {
      const liveMap = sectionByKey(live, found.key);
      if (!(liveMap instanceof Y.Map)) {
        throw new AgoraCommentError(
          404,
          'comment_not_found',
          agoraT('agora.error.commentNotFound', undefined, lang),
        );
      }
      writeNoteField(live, liveMap, 'comments', before, after);
      updatedComment = next;
    });
  } finally {
    await conn.disconnect();
  }

  return {
    comment: { ...updatedComment!, sectionKey: resolvedKey, sectionId: resolvedSecId },
    reply,
    sectionKey: resolvedKey,
    sectionId: resolvedSecId,
  };
}

/** Edit body/category/mentions (author ONLY — I-2) or resolve/unresolve (owner, co_author, or author). */
export async function updateAgoraComment(
  ctx: AgoraCommentCtx,
  commentId: string,
  input: {
    body?: unknown;
    category?: unknown;
    resolved?: unknown;
    mentions?: unknown;
    sectionKey?: unknown;
  },
): Promise<{ comment: AgoraComment; sectionKey: string; sectionId: string }> {
  const lang = ctx.lang ?? 'en';
  const { role } = await requireCommentMember(ctx, 'comment');
  const wantsEdit = input.body !== undefined || input.category !== undefined || input.mentions !== undefined;
  const wantsResolve = typeof input.resolved === 'boolean';
  if (!wantsEdit && !wantsResolve) {
    throw new AgoraCommentError(
      400,
      'nothing_to_update',
      agoraT('agora.error.commentNothingToUpdate', undefined, lang),
    );
  }

  const nextBody =
    input.body !== undefined ? validateBody(input.body, AGORA_COMMENT_MAX_BODY_CHARS, lang) : undefined;
  const nextCategory = input.category !== undefined ? normalizeCategory(input.category) : undefined;
  const nextMentions =
    input.mentions !== undefined
      ? await validateMentions(ctx.db, ctx.bookId, input.mentions, lang)
      : undefined;

  let updatedComment: AgoraComment | null = null;
  let resolvedKey = '';
  let resolvedSecId = '';
  const conn = await ctx.hub.openDirectConnection(spineDocName(ctx.bookId), {
    source: 'agora:comment-update',
    actorUserId: ctx.user.id,
  });
  try {
    const spine = conn.document;
    const found = findCommentInSpine(
      spine,
      commentId,
      lang,
      typeof input.sectionKey === 'string' ? input.sectionKey : undefined,
    );
    const target = found.comments[found.index]!;
    const isAuthor = Boolean(target.authorId && target.authorId === ctx.user.id);
    const isOwner = role === 'owner';
    const isCoAuthor = role === 'co_author';

    // I-2: Only the original comment author may edit a comment's content.
    if (wantsEdit && !isAuthor) {
      throw new AgoraCommentError(
        403,
        'forbidden',
        agoraT('agora.error.commentEditAuthorOnly', undefined, lang),
      );
    }
    if (wantsResolve && !isOwner && !isCoAuthor && !isAuthor) {
      throw new AgoraCommentError(
        403,
        'forbidden',
        agoraT('agora.error.commentResolveForbidden', undefined, lang),
      );
    }

    const before = readNoteField(found.map, 'comments');
    const nowIso = new Date().toISOString();
    const next: AgoraComment = {
      ...target,
      ...(nextBody !== undefined ? { body: nextBody } : {}),
      ...(nextCategory !== undefined ? { category: nextCategory } : {}),
      ...(nextMentions !== undefined ? { mentions: nextMentions } : {}),
      ...(wantsResolve
        ? {
            resolved: Boolean(input.resolved),
            resolvedAt: input.resolved ? nowIso : null,
          }
        : {}),
      updatedAt: nowIso,
    };
    if (nextMentions !== undefined && nextMentions.length === 0) {
      delete next.mentions;
    }
    const after = found.comments.slice();
    after[found.index] = next;
    assertSpineFitsCommentMutation(spine, found.key, before, after, lang);

    resolvedKey = found.key;
    resolvedSecId = found.secId;
    await conn.transact((live) => {
      const liveMap = sectionByKey(live, found.key);
      if (!(liveMap instanceof Y.Map)) {
        throw new AgoraCommentError(
          404,
          'comment_not_found',
          agoraT('agora.error.commentNotFound', undefined, lang),
        );
      }
      writeNoteField(live, liveMap, 'comments', before, after);
      updatedComment = next;
    });
  } finally {
    await conn.disconnect();
  }

  return {
    comment: { ...updatedComment!, sectionKey: resolvedKey, sectionId: resolvedSecId },
    sectionKey: resolvedKey,
    sectionId: resolvedSecId,
  };
}

/** Delete a comment (author or owner ONLY). */
export async function deleteAgoraComment(
  ctx: AgoraCommentCtx,
  commentId: string,
  hintSectionKey?: string,
): Promise<{ deleted: true; commentId: string; sectionKey: string }> {
  const lang = ctx.lang ?? 'en';
  const { role } = await requireCommentMember(ctx, 'comment');

  let resolvedKey = '';
  const conn = await ctx.hub.openDirectConnection(spineDocName(ctx.bookId), {
    source: 'agora:comment-delete',
    actorUserId: ctx.user.id,
  });
  try {
    const spine = conn.document;
    const found = findCommentInSpine(spine, commentId, lang, hintSectionKey);
    const target = found.comments[found.index]!;
    const isAuthor = Boolean(target.authorId && target.authorId === ctx.user.id);
    const isOwner = role === 'owner';
    if (!isAuthor && !isOwner) {
      throw new AgoraCommentError(
        403,
        'forbidden',
        agoraT('agora.error.commentDeleteForbidden', undefined, lang),
      );
    }
    resolvedKey = found.key;
    const before = readNoteField(found.map, 'comments');
    const after = found.comments.filter((c) => c.id !== commentId);
    await conn.transact((live) => {
      const liveMap = sectionByKey(live, found.key);
      if (!(liveMap instanceof Y.Map)) {
        throw new AgoraCommentError(
          404,
          'comment_not_found',
          agoraT('agora.error.commentNotFound', undefined, lang),
        );
      }
      writeNoteField(live, liveMap, 'comments', before, after);
    });
  } finally {
    await conn.disconnect();
  }

  return { deleted: true, commentId, sectionKey: resolvedKey };
}
