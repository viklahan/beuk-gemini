/**
 * Isolated AI Studio preview helper for Agora Part 1.
 *
 * DELETABLE: This file is imported from nowhere else in the repository
 * (per Hand-off Rule 2). Delete this file cleanly when integrating Agora
 * via `src/agora/WIRING.md` and `studio/src/agora/WIRING.md`.
 *
 * Run standalone with:
 *   npx tsx aistudio-preview.ts
 */

import express from 'express';
import { PGlite } from '@electric-sql/pglite';
import path from 'node:path';
import { runMigrations, type Db, type QueryResult } from './src/db.js';
import { createAgoraApiRouter, createAgoraHub, createAgoraPageRouter, loadAgoraConfig } from './src/agora/index.js';
import { accountAccess } from './src/access.js';
import { createBillingProvider } from './src/billing.js';
import { loadConfig } from './src/config.js';
import { createSession, readCookie, SESSION_COOKIE, sessionUser } from './src/auth.js';
import type { IncomingMessage } from 'node:http';

export const AGORA_MIGRATION_035_SQL = `
create table if not exists agora_books (
  id uuid primary key,
  manuscript_id uuid not null unique references manuscripts(id) on delete cascade,
  owner_id uuid not null references users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists idx_agora_books_owner on agora_books(owner_id);

create table if not exists agora_docs (
  book_id uuid not null references agora_books(id) on delete cascade,
  doc_name text not null,
  state bytea not null,
  updated_at timestamptz not null default now(),
  primary key (book_id, doc_name)
);

create table if not exists agora_members (
  book_id uuid not null references agora_books(id) on delete cascade,
  user_id uuid not null references users(id) on delete cascade,
  role text not null check (role in ('owner', 'co_author', 'viewer', 'editor', 'reviewer')),
  invited_by uuid references users(id) on delete set null,
  added_at timestamptz not null default now(),
  removed_at timestamptz,
  removed_by uuid references users(id) on delete set null,
  removal_reason text check (removal_reason in ('removed', 'left', 'book_deleted', 'owner_deleted')),
  removed_book_title text,
  removed_by_label text,
  removal_acknowledged_at timestamptz,
  primary key (book_id, user_id)
);
create index if not exists idx_agora_members_user on agora_members(user_id);

create table if not exists agora_invites (
  id uuid primary key,
  book_id uuid not null references agora_books(id) on delete cascade,
  email text not null,
  role text not null check (role in ('co_author', 'viewer', 'editor', 'reviewer')),
  token_hash text not null unique,
  invited_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  accepted_at timestamptz,
  revoked_at timestamptz
);
create index if not exists idx_agora_invites_book on agora_invites(book_id);

create table if not exists agora_snapshots (
  id uuid primary key,
  book_id uuid not null references agora_books(id) on delete cascade,
  created_by uuid references users(id) on delete set null,
  kind text not null check (kind in ('auto', 'manual', 'chapterop', 'pre_restore')),
  label text not null,
  doc jsonb not null,
  words integer not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists idx_agora_snapshots_book on agora_snapshots(book_id, created_at desc);
`;

async function startPreview(): Promise<void> {
  const pg = new PGlite();
  const db: Db = {
    query: async <T>(text: string, params?: unknown[]): Promise<QueryResult<T>> => {
      if (!params || params.length === 0) {
        const results = await pg.exec(text);
        const last = results[results.length - 1];
        return { rows: (last?.rows ?? []) as T[] };
      }
      const res = await pg.query(text, params);
      return { rows: res.rows as T[] };
    },
    tx: async <T>(fn: (txDb: Db) => Promise<T>): Promise<T> => {
      await pg.exec('begin');
      try {
        const res = await fn(db);
        await pg.exec('commit');
        return res;
      } catch (err) {
        await pg.exec('rollback');
        throw err;
      }
    },
  };

  await runMigrations(db, path.resolve(import.meta.dirname, 'migrations'));
  await db.query(AGORA_MIGRATION_035_SQL);

  const config = loadConfig({ ...process.env, PORT: process.env.PORT ?? '3000' });
  const agoraConfig = loadAgoraConfig({ ...process.env, AGORA_ENABLED: 'true' });

  const ownerRow = await db.query<{ id: string }>(
    `insert into users (email, password_hash) values ($1, $2) returning id`,
    ['preview-owner@example.com', 'preview-hash'],
  );
  const owner = ownerRow.rows[0]!;
  const { token: sessionToken } = await createSession(db, owner.id, config.sessionTtlDays);

  const billing = createBillingProvider(config);
  const resolveSession = async (req: IncomingMessage) => {
    const token = readCookie(req as express.Request, SESSION_COOKIE);
    return token ? sessionUser(db, token) : null;
  };
  const resolveAccess = (userId: string) =>
    accountAccess({ db, config, billing, now: () => new Date() }, userId);
  const mailer = {
    send: async () => ({ delivered: true as const }),
  };

  const hub = createAgoraHub({ db, config: agoraConfig, resolveSession, resolveAccess });
  const app = express();
  app.use(express.json({ limit: '5mb' }));
  app.use('/api/agora', createAgoraApiRouter({ db, config: agoraConfig, mailer, hub, resolveSession, resolveAccess }));
  app.use('/agora', createAgoraPageRouter({ db, config: agoraConfig, mailer, hub, resolveSession, resolveAccess }));

  app.get('/preview-login', (_req, res) => {
    res.setHeader('Set-Cookie', `${SESSION_COOKIE}=${sessionToken}; Path=/; HttpOnly; SameSite=Lax`);
    res.redirect('/api/agora/status');
  });

  const port = Number(process.env.AGORA_PREVIEW_PORT ?? 3099);
  app.listen(port, () => {
    console.log(`Agora isolated preview listening on http://127.0.0.1:${port}`);
    console.log(`Sign in as preview owner: http://127.0.0.1:${port}/preview-login`);
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  void startPreview();
}
