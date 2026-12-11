import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import { buildApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { createPgliteDb, defaultMigrationsDir, runMigrations } from '../src/db.js';

async function withServer(fn: (baseUrl: string, db: ReturnType<typeof createPgliteDb>) => Promise<void>) {
  const db = createPgliteDb();
  await runMigrations(db, defaultMigrationsDir());
  const config = loadConfig({ DATABASE_URL: '', PORT: '0' });
  const app = buildApp({ db, config });
  const server: Server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  const addr = server.address();
  assert(addr && typeof addr !== 'string');
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  try {
    await fn(baseUrl, db);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await db.end();
  }
}

describe('Account Studio Tour persistence API', () => {
  it('exposes tour & emailConfirmed on /api/auth/me and persists validated PATCH /api/auth/tour', async () => {
    await withServer(async (baseUrl, db) => {
      // Unauthenticated PATCH is refused
      const unauth = await fetch(`${baseUrl}/api/auth/tour`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ track: 'login', status: 'done' }),
      });
      assert.equal(unauth.status, 401);

      // Register & sign in
      const reg = await fetch(`${baseUrl}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: 'tour-author@example.com', password: 'correct-horse-battery-staple' }),
      });
      assert.equal(reg.status, 201);
      const setCookie = reg.headers.get('set-cookie');
      assert(setCookie, 'expected session cookie');
      const cookie = setCookie.split(';')[0]!;

      // Initial /api/auth/me shows pending tour tracks
      const me1Res = await fetch(`${baseUrl}/api/auth/me`, { headers: { Cookie: cookie } });
      assert.equal(me1Res.status, 200);
      const me1 = (await me1Res.json()) as {
        user: { id: string };
        emailConfirmed: boolean;
        emailVerificationRequired: boolean;
        tour: { login: string; import: string };
      };
      assert.equal(me1.emailConfirmed, false);
      assert.equal(me1.emailVerificationRequired, false);
      assert.deepEqual(me1.tour, { login: 'pending', import: 'pending' });

      // Invalid payload rejected by Zod
      const bad = await fetch(`${baseUrl}/api/auth/tour`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ track: 'unknown', status: 'done' }),
      });
      assert.equal(bad.status, 400);

      // Update login -> done
      const p1 = await fetch(`${baseUrl}/api/auth/tour`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ track: 'login', status: 'done' }),
      });
      assert.equal(p1.status, 200);
      assert.deepEqual(await p1.json(), { ok: true, tour: { login: 'done', import: 'pending' } });

      // Update import -> skipped
      const p2 = await fetch(`${baseUrl}/api/auth/tour`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Cookie: cookie },
        body: JSON.stringify({ track: 'import', status: 'skipped' }),
      });
      assert.equal(p2.status, 200);
      assert.deepEqual(await p2.json(), { ok: true, tour: { login: 'done', import: 'skipped' } });

      // Mark email confirmed & verify /me reflects both emailConfirmed and persisted tour progress
      await db.query('update users set email_confirmed_at = now() where id = $1', [me1.user.id]);
      const me2Res = await fetch(`${baseUrl}/api/auth/me`, { headers: { Cookie: cookie } });
      assert.equal(me2Res.status, 200);
      const me2 = (await me2Res.json()) as { emailConfirmed: boolean; tour: { login: string; import: string } };
      assert.equal(me2.emailConfirmed, true);
      assert.deepEqual(me2.tour, { login: 'done', import: 'skipped' });

      // Deleting user cascades cleanly to user_tour_state
      await db.query('delete from users where id = $1', [me1.user.id]);
      const left = await db.query('select count(*)::int as n from user_tour_state where user_id = $1', [me1.user.id]);
      assert.equal((left.rows[0] as { n: number }).n, 0);
    });
  });
});
