/**
 * Agora Part 1 — Server-held History snapshots and owner-only in-place restore.
 *
 * Authority: 2026-11-25-agora-design.md ("History and restore", "Use on every chapter"):
 *  - Snapshots live on the server (`agora_snapshots`) so one shared history exists
 *    for the circle, not per-device snapshots.
 *  - Restoring a snapshot is owner-only, requires confirmation, takes a
 *    `pre_restore` snapshot of the live book first, and writes the restored state
 *    into the live spine + chapter Y.Docs IN PLACE (never swapping IDs or kicking
 *    connected writers off), so everyone sees it as one attributed edit.
 *  - Before a multi-chapter write ("Use on every chapter"), the client calls
 *    `createAgoraSnapshot(..., 'chapterop')` synchronously and waits for the
 *    server to confirm it is stored before writing.
 */

import { randomUUID } from 'node:crypto';
import * as Y from 'yjs';
import {
  attachBody,
  escKey,
  exportBook,
  insertSectionsAt,
  isNoteField,
  keyOfId,
  readNoteField,
  removeSection,
  sectionByKey,
  sectionFields,
  sectionKeys,
  setSectionOrder,
  TEXT,
  writeChanges,
  writeNoteField,
} from '../book/editor/index.js';
import type { Db } from '../db.js';
import { displayNameFromEmail } from './access.js';
import { assembleAgoraBook, mirrorAgoraToManuscript } from './storage.js';
import {
  replaceBodyFragmentText,
  type OpenDirectConnection,
} from './threeWay.js';
import {
  sectionDocName,
  spineDocName,
  type AgoraSnapshotKind,
  type AgoraSnapshotMeta,
} from './types.js';

export type SnapshotKind = AgoraSnapshotKind;
export type SnapshotSummary = AgoraSnapshotMeta;

function countBookWords(doc: Record<string, unknown>): number {
  const sections = Array.isArray(doc.sections) ? doc.sections : [];
  let total = 0;
  for (const s of sections) {
    if (s && typeof s === 'object' && typeof (s as { content?: unknown }).content === 'string') {
      const text = ((s as { content: string }).content).trim();
      if (text) total += text.split(/\s+/).length;
    }
  }
  return total;
}

async function persistAgoraSnapshotRow(
  db: Db,
  bookId: string,
  createdBy: string | null,
  kind: SnapshotKind,
  label: string,
  exported: Record<string, unknown>,
  exportedJson: string,
): Promise<SnapshotSummary> {
  const words = countBookWords(exported);
  const id = randomUUID();
  const cleanLabel = label.trim().slice(0, 140) || defaultLabelForKind(kind);

  const r = await db.query<{
    id: string;
    book_id: string;
    created_by: string | null;
    kind: SnapshotKind;
    label: string;
    words: number;
    created_at: string;
  }>(
    `insert into agora_snapshots (id, book_id, created_by, kind, label, doc, words, created_at)
     values ($1, $2, $3, $4, $5, $6::jsonb, $7, now())
     returning id, book_id, created_by, kind, label, words, created_at`,
    [id, bookId, createdBy, kind, cleanLabel, exportedJson, words],
  );
  const row = r.rows[0]!;
  let createdByEmail: string | null = null;
  if (row.created_by) {
    const u = await db.query<{ email: string }>('select email from users where id = $1', [row.created_by]);
    createdByEmail = u.rows[0]?.email ?? null;
  }
  return {
    id: row.id,
    bookId: row.book_id,
    createdBy: row.created_by,
    createdByEmail,
    createdByName: createdByEmail ? displayNameFromEmail(createdByEmail) || createdByEmail : null,
    kind: row.kind,
    label: row.label,
    words: row.words,
    wordCount: row.words,
    createdAt: new Date(row.created_at).toISOString(),
  };
}

/**
 * Take a server-held snapshot of the Agora book right now and wait for Postgres
 * to commit it before returning.
 */
export async function createAgoraSnapshot(
  db: Db,
  bookId: string,
  createdBy: string | null,
  kind: SnapshotKind,
  label: string,
  liveDocs?: ReadonlyMap<string, Y.Doc>,
): Promise<SnapshotSummary> {
  const { exported, exportedJson } = await assembleAgoraBook(db, bookId, liveDocs);
  return persistAgoraSnapshotRow(db, bookId, createdBy, kind, label, exported, exportedJson);
}

function defaultLabelForKind(kind: SnapshotKind): string {
  switch (kind) {
    case 'chapterop':
      return 'Before chapter-wide update';
    case 'pre_restore':
      return 'Before restore';
    case 'manual':
      return 'Manual snapshot';
    default:
      return 'Automatic snapshot';
  }
}

/** List server-held snapshots for an Agora book (newest first). */
export async function listAgoraSnapshots(
  db: Db,
  bookId: string,
  limit = 60,
): Promise<SnapshotSummary[]> {
  const r = await db.query<{
    id: string;
    book_id: string;
    created_by: string | null;
    created_by_email: string | null;
    kind: SnapshotKind;
    label: string;
    words: number;
    created_at: string;
  }>(
    `select s.id, s.book_id, s.created_by, u.email as created_by_email,
            s.kind, s.label, s.words, s.created_at
     from agora_snapshots s
     left join users u on u.id = s.created_by
     where s.book_id = $1
     order by s.created_at desc
     limit $2`,
    [bookId, Math.max(1, Math.min(limit, 200))],
  );
  return r.rows.map((row) => ({
    id: row.id,
    bookId: row.book_id,
    createdBy: row.created_by,
    createdByEmail: row.created_by_email,
    createdByName: row.created_by_email
      ? displayNameFromEmail(row.created_by_email) || row.created_by_email
      : null,
    kind: row.kind,
    label: row.label,
    words: row.words,
    wordCount: row.words,
    createdAt: new Date(row.created_at).toISOString(),
  }));
}

/** Fetch one snapshot's full document JSON. */
export async function getAgoraSnapshot(
  db: Db,
  bookId: string,
  snapshotId: string,
): Promise<(SnapshotSummary & { doc: Record<string, unknown> }) | null> {
  const r = await db.query<{
    id: string;
    book_id: string;
    created_by: string | null;
    created_by_email: string | null;
    kind: SnapshotKind;
    label: string;
    doc: unknown;
    words: number;
    created_at: string;
  }>(
    `select s.id, s.book_id, s.created_by, u.email as created_by_email,
            s.kind, s.label, s.doc, s.words, s.created_at
     from agora_snapshots s
     left join users u on u.id = s.created_by
     where s.book_id = $1 and s.id = $2`,
    [bookId, snapshotId],
  );
  const row = r.rows[0];
  if (!row) return null;
  const doc = (typeof row.doc === 'string' ? JSON.parse(row.doc) : row.doc) as Record<string, unknown>;
  return {
    id: row.id,
    bookId: row.book_id,
    createdBy: row.created_by,
    createdByEmail: row.created_by_email,
    createdByName: row.created_by_email
      ? displayNameFromEmail(row.created_by_email) || row.created_by_email
      : null,
    kind: row.kind,
    label: row.label,
    words: row.words,
    wordCount: row.words,
    createdAt: new Date(row.created_at).toISOString(),
    doc,
  };
}

export interface RestoreResult {
  restoredSnapshotId: string;
  preRestoreSnapshot: SnapshotSummary;
  sectionCount: number;
}

/**
 * Owner-only in-place restore of a server-held snapshot into live Agora docs.
 *
 * 1. Captures a `pre_restore` snapshot of the current live book first.
 * 2. Writes meta + section structure + section bodies into the live Y.Docs via
 *    `openDirectConnection` so every connected writer receives the restore as
 *    an attributed edit on the same Agora book ID.
 * 3. Updates the JSON mirror in `manuscripts.doc`.
 */
export async function restoreAgoraSnapshotInPlace(
  db: Db,
  bookId: string,
  snapshotId: string,
  ownerId: string,
  openDirectConnection: OpenDirectConnection,
  getLiveDocs: (bookId: string) => ReadonlyMap<string, Y.Doc>,
): Promise<RestoreResult> {
  const target = await getAgoraSnapshot(db, bookId, snapshotId);
  if (!target) {
    throw new Error('Snapshot not found');
  }

  const targetDoc = target.doc;
  const targetSections = Array.isArray(targetDoc.sections)
    ? targetDoc.sections.filter((s): s is Record<string, unknown> => typeof s === 'object' && s !== null)
    : [];

  // 1. Pre-open the live spine and every existing section body BEFORE capturing
  // the pre-restore checkpoint so there is ZERO await gap between snapshot capture
  // and overwriting the live Y.Docs (M-6).
  const spineConn = await openDirectConnection(spineDocName(bookId), {
    source: 'agora:restore',
    actorUserId: ownerId,
    snapshotId,
  });
  const preOpenedBodies = new Map<string, Awaited<ReturnType<OpenDirectConnection>>>();
  const initialKeys = [...sectionKeys(spineConn.document)];
  for (const key of initialKeys) {
    const conn = await openDirectConnection(sectionDocName(bookId, key), {
      source: 'agora:restore',
      actorUserId: ownerId,
      snapshotId,
    });
    preOpenedBodies.set(key, conn);
  }

  let currentExported: Record<string, unknown>;
  let currentExportedJson: string;
  const newSectionBodyWrites: Array<{ key: string; content: string }> = [];
  const pendingTransacts: Array<Promise<void>> = [];

  try {
    // 2. Capture the pre-restore state synchronously from the live docs.
    const snapSpine = new Y.Doc();
    const snapBodies: Y.Doc[] = [];
    try {
      Y.applyUpdate(snapSpine, Y.encodeStateAsUpdate(spineConn.document));
      for (const key of sectionKeys(snapSpine)) {
        const liveBody =
          preOpenedBodies.get(key)?.document ??
          getLiveDocs(bookId).get(sectionDocName(bookId, key));
        if (liveBody) {
          const copy = new Y.Doc();
          Y.applyUpdate(copy, Y.encodeStateAsUpdate(liveBody));
          attachBody(snapSpine, key, copy);
          snapBodies.push(copy);
        }
      }
      currentExported = exportBook(snapSpine) as Record<string, unknown>;
      currentExportedJson = JSON.stringify(currentExported);
    } finally {
      for (const b of snapBodies) b.destroy();
      snapSpine.destroy();
    }

    // 3. Immediately overwrite the live spine and all existing section bodies in the
    // SAME synchronous turn (zero awaits between checkpoint capture and overwrite).
    const bodyWrites: Array<{ key: string; content: string }> = [];
    pendingTransacts.push(
      Promise.resolve(
        spineConn.transact((spine) => {
        writeChanges(spine, currentExported, targetDoc);

        const targetIds = new Set<string>();
        for (const s of targetSections) {
          if (typeof s.id === 'string') targetIds.add(s.id);
        }

        // Remove live sections that did not exist in the snapshot.
        for (const existingKey of [...sectionKeys(spine)]) {
          const sec = sectionByKey(spine, existingKey);
          const existingId = sec instanceof Y.Map ? sec.get('id') : undefined;
          if (typeof existingId !== 'string' || !targetIds.has(existingId)) {
            removeSection(spine, existingKey);
          }
        }

        // Restore or create every section in snapshot order.
        const finalOrderKeys: string[] = [];
        for (let i = 0; i < targetSections.length; i++) {
          const sec = targetSections[i]!;
          const secId = typeof sec.id === 'string' ? sec.id : null;
          const existingKey = secId ? keyOfId(spine, secId) : null;

          if (existingKey) {
            const secMap = sectionByKey(spine, existingKey);
            if (secMap instanceof Y.Map) {
              // Remove fields absent in snapshot (except TEXT marker).
              for (const [k] of sectionFields(secMap)) {
                if (!Object.hasOwn(sec, k)) {
                  if (isNoteField(k)) {
                    writeNoteField(spine, secMap, k, readNoteField(secMap, k), undefined);
                  } else {
                    secMap.delete(escKey(k));
                  }
                }
              }
              for (const [k, v] of Object.entries(sec)) {
                if (k === 'content' && typeof v === 'string') {
                  secMap.set(TEXT, true);
                  secMap.delete('content');
                } else if (isNoteField(k)) {
                  writeNoteField(spine, secMap, k, readNoteField(secMap, k), v);
                } else {
                  secMap.set(escKey(k), structuredClone(v));
                }
              }
            }
            finalOrderKeys.push(existingKey);
            if (typeof sec.content === 'string') {
              bodyWrites.push({ key: existingKey, content: sec.content });
            }
          } else {
            const inserted = insertSectionsAt(spine, sectionKeys(spine).length, [sec]);
            const createdKey = inserted[0];
            if (createdKey) {
              finalOrderKeys.push(createdKey);
              if (typeof sec.content === 'string') {
                bodyWrites.push({ key: createdKey, content: sec.content });
              }
            }
          }
        }

        if (finalOrderKeys.length > 0) {
          setSectionOrder(spine, finalOrderKeys);
        }
      }),
      ),
    );

    for (const bw of bodyWrites) {
      const existingBody = preOpenedBodies.get(bw.key);
      if (existingBody) {
        pendingTransacts.push(
          Promise.resolve(
            existingBody.transact((bodyDoc) => {
              replaceBodyFragmentText(bodyDoc, bw.content);
            }),
          ),
        );
      } else {
        newSectionBodyWrites.push(bw);
      }
    }

    await Promise.all(pendingTransacts);

    // 4. Persist the pre-restore checkpoint row in Postgres.
    const preRestoreSnapshot = await persistAgoraSnapshotRow(
      db,
      bookId,
      ownerId,
      'pre_restore',
      `Before restoring "${target.label}"`,
      currentExported,
      currentExportedJson,
    );

    // 5. Populate any brand-new section bodies created by the restore.
    for (const bw of newSectionBodyWrites) {
      const bodyConn = await openDirectConnection(sectionDocName(bookId, bw.key), {
        source: 'agora:restore',
        actorUserId: ownerId,
        snapshotId,
      });
      try {
        await bodyConn.transact((bodyDoc) => {
          replaceBodyFragmentText(bodyDoc, bw.content);
        });
      } finally {
        await bodyConn.disconnect();
      }
    }

    await spineConn.disconnect();
    for (const bodyConn of preOpenedBodies.values()) {
      await bodyConn.disconnect();
    }

    // 6. Refresh the owner's `manuscripts.doc` mirror immediately.
    await mirrorAgoraToManuscript(db, bookId, getLiveDocs(bookId));

    return {
      restoredSnapshotId: snapshotId,
      preRestoreSnapshot,
      sectionCount: targetSections.length,
    };
  } catch (err) {
    await Promise.resolve(spineConn.disconnect()).catch(() => {});
    for (const bodyConn of preOpenedBodies.values()) {
      await Promise.resolve(bodyConn.disconnect()).catch(() => {});
    }
    throw err;
  }
}
