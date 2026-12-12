/* Scratch bench launcher for Aris W1 — NOT part of the product.
 * Boots the real app on embedded PGlite (identical code paths to prod per
 * src/db.ts) through the test harness's own wiring, with Aris enabled, a
 * seeded bench account, and a dev-only peek at ai_writes.
 * Delete after the bench run. */
import { createTestDb, startTestServer, Client, registerUser } from './tests/helpers.js';

const db = await createTestDb();
const server = await startTestServer(db, undefined, {
  arisEnabled: true,
  arisKeySecret: 'bench-only-secret-rotate-never',
});

const email = 'bench@local.test';
const password = 'aris-bench-2026';
const client = new Client(server.base);
await registerUser(client, email, password);
// Pre-opt-in so the studio's summon is live the moment /next opens — the
// writer only needs to add a real key on /aris for a full draft. (No key is
// seeded: with none, the / menu still appears and a draft returns the honest
// "no key" 400, which is itself a useful bench signal.)
await client.put('/api/aris/settings', { optedIn: true, voice: 'laconic' });

// Print the audit rows every time this file is poked via /api/status? No —
// simplest honest peek: dump rows on an interval when any exist.
let lastCount = 0;
setInterval(async () => {
  const r = await db.query(`select action, kind, provider, model, proposal_chars,
      bytes_before, bytes_after, writer_edited, section_id, created_at
      from ai_writes order by created_at`);
  if (r.rows.length !== lastCount) {
    lastCount = r.rows.length;
    console.log(`[bench] ai_writes now holds ${r.rows.length} row(s):`);
    for (const row of r.rows) console.log('[bench]', JSON.stringify(row));
  }
}, 5000);

console.log(`[bench] app live at ${server.base}`);
console.log(`[bench] sign in as ${email} / ${password}`);
console.log(`[bench] walk: ${server.base}/aris (opt in + key) -> ${server.base}/next (Studio 2.0, type, then / on an empty line)`);
console.log(`[bench] audit rows will print here as they land`);
