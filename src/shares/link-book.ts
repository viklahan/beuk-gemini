import { createHash } from 'node:crypto';
import { coverOf } from '../arc/campaigns.js';
import type { Db } from '../db.js';
import { hydrateDoc } from '../pictures.js';
import { openLinkStatus, recipientStatus } from '../routes/shares.js';
import type { Snapshot } from './render.js';

/**
 * The book behind a reading link (/read/<token> on this server), for the
 * owner's beta-reader invitation (src/email/beta-invite.ts): its title and
 * author, whether the link is still open, whether readers may comment, and
 * its cover.
 *
 * Title and author are the frozen copy's (shares.snapshot). The cover is
 * not: a reading copy carries no cover (src/shares/render.ts skips the
 * cover section), so it is read from the shelf manuscript the copy was
 * taken from, as that manuscript stands now. A copy whose manuscript was
 * deleted, or whose book has no raster cover, has none.
 *
 * A token resolves exactly as the reader page resolves it (the share's
 * open link first, then a named link; an ARC reader's link only once they
 * hold a copy), and its status is the reader page's too.
 */

const READ_PATH = /^\/read\/([A-Za-z0-9_-]{20,64})\/?$/;

/** A cover above this many bytes stays out of the email (it rides inline). */
export const INVITE_COVER_MAX_BYTES = 5 * 1024 * 1024;

export interface LinkedBook {
  status: 'active' | 'revoked' | 'expired';
  title: string;
  author: string;
  allowComments: boolean;
  cover: { mediaType: string; bytes: Buffer } | null;
  /** The book has a cover, and it is over INVITE_COVER_MAX_BYTES. */
  coverTooBig: boolean;
}

/** The token of a reading link on this server; null for any other URL. */
export function readingToken(appBaseUrl: string, link: string): string | null {
  let url: URL;
  let base: URL;
  try {
    url = new URL(link);
    base = new URL(appBaseUrl);
  } catch {
    return null;
  }
  if (url.origin !== base.origin) return null;
  return READ_PATH.exec(url.pathname)?.[1] ?? null;
}

interface Row {
  owner_id: string;
  manuscript_id: string | null;
  title: string;
  snapshot: Snapshot;
  expires_at: string | null;
  revoked_at: string | null;
  open_link_closed_at: string | null;
  allow_comments: boolean;
  r_expires_at?: string | null;
  r_revoked_at?: string | null;
}

const SHARE_COLS =
  's.owner_id, s.manuscript_id, s.title, s.snapshot, s.expires_at, s.revoked_at, s.open_link_closed_at, s.allow_comments';

/** The book a reading link opens; null when `link` is not a reading link
 *  of this server, or its token is not known here. */
export async function bookForReadingLink(db: Db, appBaseUrl: string, link: string, now: Date): Promise<LinkedBook | null> {
  const token = readingToken(appBaseUrl, link);
  if (!token) return null;
  const hash = createHash('sha256').update(token).digest('hex');
  let named = false;
  let row = (await db.query<Row>(`select ${SHARE_COLS} from shares s where s.token_hash = $1`, [hash])).rows[0];
  if (!row) {
    named = true;
    row = (
      await db.query<Row>(
        `select ${SHARE_COLS}, r.expires_at as r_expires_at, r.revoked_at as r_revoked_at
         from share_recipients r join shares s on s.id = r.share_id
         where r.token_hash = $1 and (r.role <> 'arc' or r.status = 'claimed')`,
        [hash],
      )
    ).rows[0];
  }
  if (!row) return null;
  const status = named
    ? recipientStatus(row, { revoked_at: row.r_revoked_at ?? null, expires_at: row.r_expires_at ?? null }, now)
    : openLinkStatus(row, now);

  let cover: LinkedBook['cover'] = null;
  let coverTooBig = false;
  if (row.manuscript_id) {
    const m = await db.query<{ doc: unknown }>('select doc from manuscripts where id = $1 and user_id = $2', [
      row.manuscript_id,
      row.owner_id,
    ]);
    if (m.rows[0]) {
      const found = coverOf(await hydrateDoc(db, row.owner_id, m.rows[0].doc));
      if (found) {
        const bytes = Buffer.from(found.data, 'base64');
        if (bytes.length > INVITE_COVER_MAX_BYTES) coverTooBig = true;
        else if (bytes.length) cover = { mediaType: found.mediaType, bytes };
      }
    }
  }
  const snap = row.snapshot;
  return {
    status,
    title: (typeof snap?.title === 'string' && snap.title.trim()) || row.title,
    author: typeof snap?.author === 'string' ? snap.author.trim() : '',
    allowComments: row.allow_comments,
    cover,
    coverTooBig,
  };
}
