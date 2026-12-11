import { Router } from 'express';
import type { Config } from '../config.js';
import type { Db } from '../db.js';
import { requireAuth } from '../auth.js';
import { collectUnusedPictures, isMissingPictureError, missingPictures, SHA256_RE } from '../pictures.js';

/**
 * My signatures (migration 034): a writer's own forged signature glyph fonts
 * (.ttf), kept per account so any signature created once can be reused across
 * every book and device.
 *
 *   GET    /api/signatures       -> { signatures: [{ key, name, revision, updated_at, doc }] }
 *   GET    /api/signatures/:key  -> { signature: { key, name, revision, updated_at, doc } } + ETag
 *   PUT    /api/signatures/:key  { name, doc, revision? } (or If-Match) -> 201 | 200 | 409 | 428 | 404 | 422
 *   DELETE /api/signatures/:key  (If-Match optional) -> 204 | 409 | 404
 *
 * Every query is strictly owner-scoped (user_id from the authenticated session).
 * The .ttf bytes themselves live in the account's content-addressed `pictures`
 * table (/api/pictures/:sha256) and are pinned via `user_signature_pictures`.
 */

export const SIGNATURE_KEY_RE = /^[A-Za-z0-9_-]{1,64}$/;
export const SIGNATURE_NAME_MAX = 120;
export const SIGNATURE_FAMILY_RE = /^[A-Za-z0-9 ]{1,64}$/;
export const SIGNATURE_DOC_MAX_BYTES = 128 * 1024;
export const SIGNATURES_PER_USER = 60;

interface SignatureRow {
  id?: string;
  signature_key: string;
  name: string;
  doc: unknown;
  revision: number;
  updated_at: string;
}

const full = (row: SignatureRow) => ({
  key: row.signature_key,
  name: row.name,
  revision: row.revision,
  updated_at: row.updated_at,
  doc: row.doc,
});

const etagOf = (revision: number): string => `"${revision}"`;

function baseRevision(header: string | undefined, bodyRevision: unknown): number | '*' | 'invalid' | null {
  if (typeof header === 'string' && header.trim() !== '') {
    const raw = header.trim();
    if (raw === '*') return '*';
    const m = /^(?:W\/)?"(\d{1,9})"$/.exec(raw) ?? /^(\d{1,9})$/.exec(raw);
    return m ? Number(m[1]) : 'invalid';
  }
  if (bodyRevision === undefined || bodyRevision === null) return null;
  return typeof bodyRevision === 'number' && Number.isInteger(bodyRevision) && bodyRevision > 0 ? bodyRevision : 'invalid';
}

const isRec = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

export function checkSignatureDoc(key: string, doc: unknown): { error: string } | { sha256: string } {
  if (!isRec(doc)) return { error: 'doc must be a JSON object' };
  if (doc.id !== key) return { error: "the key in the path does not match the signature's id" };
  if (typeof doc.family !== 'string' || !SIGNATURE_FAMILY_RE.test(doc.family.trim())) {
    return { error: 'doc.family must be 1 to 64 ASCII letters, digits, or spaces' };
  }
  if (typeof doc.sha256 !== 'string' || !SHA256_RE.test(doc.sha256)) {
    return { error: 'doc.sha256 must be 64 lowercase hex characters' };
  }
  if (doc.mediaType !== 'font/ttf') {
    return { error: 'doc.mediaType must be font/ttf' };
  }
  if (typeof doc.aspectRatio !== 'number' || !Number.isFinite(doc.aspectRatio) || doc.aspectRatio < 0.2 || doc.aspectRatio > 20) {
    return { error: 'doc.aspectRatio must be a valid positive number' };
  }
  if (doc.svgPath !== undefined && (typeof doc.svgPath !== 'string' || doc.svgPath.length > 96 * 1024 || !/^[MmLlQqCcHhVvZz0-9eE.,+\-\s]*$/.test(doc.svgPath))) {
    return { error: 'doc.svgPath must be a valid SVG path string' };
  }
  if (doc.svgWidth !== undefined && (typeof doc.svgWidth !== 'number' || !Number.isFinite(doc.svgWidth) || doc.svgWidth <= 0 || doc.svgWidth > 100000)) {
    return { error: 'doc.svgWidth must be a positive number' };
  }
  if (doc.svgHeight !== undefined && (typeof doc.svgHeight !== 'number' || !Number.isFinite(doc.svgHeight) || doc.svgHeight <= 0 || doc.svgHeight > 100000)) {
    return { error: 'doc.svgHeight must be a positive number' };
  }
  if (doc.glyphCode !== undefined && (typeof doc.glyphCode !== 'number' || !Number.isInteger(doc.glyphCode) || doc.glyphCode < 0x20 || doc.glyphCode > 0xffff)) {
    return { error: 'doc.glyphCode must be a BMP codepoint' };
  }
  return { sha256: doc.sha256 };
}

const notFound = { error: 'signature not found' };
const COLUMNS = 'id, signature_key, name, doc, revision, updated_at';

async function writeSignaturePictureRef(tx: Db, signatureId: string, userId: string, sha256: string): Promise<void> {
  await tx.query('delete from user_signature_pictures where signature_id = $1', [signatureId]);
  await tx.query(
    `insert into user_signature_pictures (signature_id, user_id, sha256)
     values ($1, $2, $3) on conflict do nothing`,
    [signatureId, userId, sha256],
  );
}

export function userSignatureRoutes(db: Db, config: Config): Router {
  const router = Router();
  router.use(requireAuth(db));

  const collect = async (userId: string): Promise<void> => {
    try {
      await collectUnusedPictures(db, userId, config.pictureGcGraceSeconds);
    } catch (err) {
      console.error('pictures: collecting unused pictures failed', err);
    }
  };

  const current = async (userId: string, key: string): Promise<SignatureRow | undefined> =>
    (await db.query<SignatureRow>(`select ${COLUMNS} from user_signatures where user_id = $1 and signature_key = $2`, [userId, key])).rows[0];

  router.get('/', async (req, res, next) => {
    try {
      const result = await db.query<SignatureRow>(
        `select ${COLUMNS} from user_signatures where user_id = $1 order by created_at desc, signature_key`,
        [req.user!.id],
      );
      res.set('Cache-Control', 'no-store');
      return res.json({ signatures: result.rows.map(full) });
    } catch (err) {
      return next(err);
    }
  });

  router.get('/:key', async (req, res, next) => {
    try {
      const key = req.params.key;
      const row = SIGNATURE_KEY_RE.test(key) ? await current(req.user!.id, key) : undefined;
      if (!row) return res.status(404).json(notFound);
      res.set('ETag', etagOf(row.revision));
      res.set('Cache-Control', 'no-store');
      return res.json({ signature: full(row) });
    } catch (err) {
      return next(err);
    }
  });

  router.put('/:key', async (req, res, next) => {
    try {
      const key = req.params.key;
      if (!SIGNATURE_KEY_RE.test(key)) return res.status(400).json({ error: 'the key must be 1 to 64 letters, digits, - or _' });
      const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
      if (!name || name.length > SIGNATURE_NAME_MAX) {
        return res.status(400).json({ error: `name is required (1 to ${SIGNATURE_NAME_MAX} characters)` });
      }
      const doc = req.body?.doc;
      const checked = checkSignatureDoc(key, doc);
      if ('error' in checked) return res.status(400).json({ error: checked.error });
      const json = JSON.stringify(doc);
      if (Buffer.byteLength(json) > SIGNATURE_DOC_MAX_BYTES) {
        return res.status(413).json({ error: 'the signature metadata is too large', limitBytes: SIGNATURE_DOC_MAX_BYTES });
      }
      const base = baseRevision(req.get('if-match'), req.body?.revision);
      if (base === 'invalid') {
        return res.status(400).json({ error: 'revision must be a positive integer (If-Match: "<revision>")' });
      }
      const userId = req.user!.id;
      const missing = await missingPictures(db, userId, [checked.sha256]);
      if (missing.length) {
        return res.status(422).json({
          error: 'the signature font bytes must be uploaded to /api/pictures first',
          missingPictures: missing,
        });
      }

      let row: SignatureRow | undefined;
      let created = false;
      try {
        row = await db.tx(async (tx) => {
          let r: SignatureRow | undefined;
          if (base !== null) {
            r = (
              await tx.query<SignatureRow>(
                `update user_signatures
                 set doc = $3, name = $4, revision = revision + 1, updated_at = now()
                 where user_id = $1 and signature_key = $2 and ($5::integer is null or revision = $5::integer)
                 returning ${COLUMNS}`,
                [userId, key, json, name, base === '*' ? null : base],
              )
            ).rows[0];
          } else {
            r = (
              await tx.query<SignatureRow>(
                `insert into user_signatures (user_id, signature_key, name, doc)
                 select $1, $2, $3, $4
                 where (select count(*) from user_signatures where user_id = $1) < $5
                 on conflict (user_id, signature_key) do nothing
                 returning ${COLUMNS}`,
                [userId, key, name, json, SIGNATURES_PER_USER],
              )
            ).rows[0];
            created = !!r;
          }
          if (r) await writeSignaturePictureRef(tx, r.id!, userId, checked.sha256);
          return r;
        });
      } catch (err) {
        if (isMissingPictureError(err)) {
          return res.status(422).json({
            error: 'the signature font bytes must be uploaded to /api/pictures first',
            missingPictures: await missingPictures(db, userId, [checked.sha256]),
          });
        }
        throw err;
      }

      if (row) {
        if (!created) await collect(userId);
        res.set('ETag', etagOf(row.revision));
        return res.status(created ? 201 : 200).json({ signature: full(row) });
      }

      const cur = await current(userId, key);
      if (!cur) {
        if (base !== null) return res.status(404).json(notFound);
        return res.status(413).json({ error: `My signatures holds at most ${SIGNATURES_PER_USER} signatures`, limitSignatures: SIGNATURES_PER_USER });
      }
      res.set('ETag', etagOf(cur.revision));
      if (base === null) return res.status(428).json({ error: 'revision required (If-Match header or body.revision)', signature: full(cur) });
      return res.status(409).json({ error: 'revision conflict: the account copy has changed', signature: full(cur) });
    } catch (err) {
      return next(err);
    }
  });

  router.delete('/:key', async (req, res, next) => {
    try {
      const key = req.params.key;
      if (!SIGNATURE_KEY_RE.test(key)) return res.status(404).json(notFound);
      const base = baseRevision(req.get('if-match'), undefined);
      if (base === 'invalid') return res.status(400).json({ error: 'If-Match must name a revision ("<revision>")' });
      const userId = req.user!.id;
      const result = await db.query(
        `delete from user_signatures where user_id = $1 and signature_key = $2 and ($3::integer is null or revision = $3::integer) returning id`,
        [userId, key, base === '*' || base === null ? null : base],
      );
      if (result.rows.length) {
        await collect(userId);
        return res.status(204).end();
      }
      const cur = await current(userId, key);
      if (!cur) return res.status(404).json(notFound);
      res.set('ETag', etagOf(cur.revision));
      return res.status(409).json({ error: 'revision conflict: the account copy has changed', signature: full(cur) });
    } catch (err) {
      return next(err);
    }
  });

  return router;
}
