import { existsSync } from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { applyUpstreamKeepAlive } from './http-server.js';
import type { Server } from 'node:http';
import { buildApp } from './app.js';
import { purgeExpiredSessions } from './auth.js';
import { purgeArcUnverified } from './arc/claims.js';
import { purgeExpiredOAuthTokens, purgeIdleOAuthClients } from './oauth/model.js';
import { createShutdown } from './shutdown.js';
import { loadConfig } from './config.js';
import { checkHelpContent, getHelpContent } from './help/content.js';
import { rebuildHelpIndex } from './help/search.js';
import { createPgDb, createPgliteDb, defaultMigrationsDir, runMigrations, type Db } from './db.js';
import type { BootCheck, ScratchDbFactory } from './housekeeping/context.js';
import { createPgScratchFactory } from './housekeeping/scratch.js';
import type { JobRunner } from './jobs/runner.js';
import type { BackupScheduler } from './housekeeping/offsite.js';
import type { OpsService } from './ops/service.js';
import type { TrialReminders } from './trial-mail.js';

const config = loadConfig();

// ADMIN_EMAILS used to grant admin by email match; it is ignored now.
if (process.env.ADMIN_EMAILS) {
  console.warn(
    'ADMIN_EMAILS is set but no longer grants admin. Grant it with: node dist/admin-cli.js grant <email>',
  );
}

const db = config.databaseUrl ? createPgDb(config.databaseUrl) : createPgliteDb();
if (!config.databaseUrl) {
  console.warn('[AI Studio] DATABASE_URL not set — running with embedded in-memory PGlite Postgres');
}
const scratchFactory: ScratchDbFactory = config.databaseUrl
  ? createPgScratchFactory(config.databaseUrl)
  : async () => {
      const scratch = createPgliteDb();
      return { db: scratch, cleanup: () => scratch.end() };
    };
const applied = await runMigrations(db, defaultMigrationsDir());
if (applied.length) console.log(`migrations applied: ${applied.join(', ')}`);

// H1/H2: check the help content and (re)build its search index from the
// content files. Problems are logged loudly; the server still boots so
// the studio and API stay up, and /help reports what it can.
try {
  const problems = checkHelpContent(getHelpContent());
  if (problems.length) console.error(`help content: ${problems.length} problem(s):\n  ${problems.join('\n  ')}`);
  const idx = await rebuildHelpIndex(db);
  console.log(`help search index: ${idx.upserted} documents, ${idx.removed} removed`);
} catch (err) {
  console.error('help content could not be loaded or indexed', err);
}

/** Rehearse boot check: stand the real app up on an ephemeral port
 *  against the scratch database and probe its health endpoint. */
const bootCheck: BootCheck = async (scratchDb: Db) => {
  const scratchApp = buildApp({ db: scratchDb, config });
  const server: Server = await new Promise((resolve) => {
    const s = scratchApp.listen(0, () => resolve(s));
  });
  try {
    const address = server.address();
    if (!address || typeof address === 'string') {
      return { ok: false, detail: 'boot check could not bind a port' };
    }
    const res = await fetch(`http://127.0.0.1:${address.port}/api/health`);
    const body = (await res.json().catch(() => ({}))) as { ok?: boolean; db?: string };
    return {
      ok: res.status === 200 && body.ok === true && body.db === 'up',
      detail: `GET /api/health → ${res.status} ${JSON.stringify(body)}`,
    };
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
};

const app = buildApp({
  db,
  config,
  serveStaticClient: true,
  housekeeping: {
    scratchFactory,
    bootCheck,
  },
});
// M5: pick up any jobs a previous process left behind — jobs stuck
// `running` are failed honestly, jobs still `queued` are re-run.
const jobsRunner = app.locals.jobsRunner as JobRunner | undefined;
await jobsRunner?.recover().catch((err) => console.error('job recovery failed', err));

// Expired sessions: purge once at boot, then periodically (cheap
// indexed delete; requireAuth already refuses expired ones).
// ARC claims whose address was never confirmed go after 24 hours.
const purge = () =>
  Promise.all([purgeExpiredSessions(db), purgeExpiredOAuthTokens(db), purgeArcUnverified(db, new Date())])
    // Clients after tokens: a registration whose last token just
    // expired is judged with that token gone.
    .then(async ([sessions, oauth, arc]) => [sessions, oauth, arc, await purgeIdleOAuthClients(db)] as const)
    .then(([sessions, oauth, arc, clients]) => {
      if (sessions) console.log(`sessions: purged ${sessions} expired`);
      if (oauth) console.log(`oauth: purged ${oauth} expired tokens`);
      if (arc) console.log(`arc: purged ${arc} unconfirmed claims`);
      if (clients) console.log(`oauth: forgot ${clients} never-connected client registrations`);
    })
    .catch((err) => console.error('purge failed (sessions, oauth tokens or clients, unconfirmed ARC claims)', err));
await purge();
const purgeTimer = setInterval(purge, config.sessionPurgeIntervalMs);
purgeTimer.unref();

// Scheduled local backups (+ off-site copy + weekly restore drill when
// configured): a cheap due-check every 15 minutes, the work itself under
// the Housekeeping lock and audited (src/housekeeping/offsite.ts).
const backupScheduler = app.locals.backupScheduler as BackupScheduler;
// After each tick: local retention, backup alerts, error-report purge.
const ops = app.locals.ops as OpsService;
const backupTick = () => void backupScheduler.tick().then(() => ops.afterBackupTick());
const backupTimer = setInterval(backupTick, 15 * 60_000);
backupTimer.unref();
setTimeout(backupTick, 30_000).unref();

// The trial-ending email (once per account; only with email + billing on).
const trialReminders = app.locals.trialReminders as TrialReminders;
const trialTick = () =>
  void trialReminders
    .tick()
    .then((r) => {
      if (r.sent || r.failed) console.log(`trial reminders: ${r.sent} sent, ${r.failed} not sent`);
    })
    .catch((err) => console.error('trial reminder tick failed', err));
const trialTimer = setInterval(trialTick, 60 * 60_000);
trialTimer.unref();
setTimeout(trialTick, 90_000).unref();

// Idle keep-alive sockets outlive Caddy's pool (src/http-server.ts):
// otherwise a request on a just-closed pooled socket is a 502.
const server = applyUpstreamKeepAlive(
  app.listen(config.port, '0.0.0.0', () => {
    console.log(`beuk-api listening on http://0.0.0.0:${config.port} (timezone ${config.timeZone})`);
    // On dev/sandbox cold starts, gitignored client/next/ may be absent even though studio/ is on disk.
    // Never unpack studio/node_modules inside the workspace (keeps sandbox sync fast); build in /tmp instead.
    const rootDir = process.cwd();
    const studioDir = path.join(rootDir, 'studio');
    const studioIndex = path.join(rootDir, 'client', 'next', 'index.html');
    if (process.env.BEUK_AUTO_BUILD_STUDIO === '1' && !existsSync(studioIndex) && existsSync(path.join(studioDir, 'package.json'))) {
      const cmd = existsSync(path.join(studioDir, 'node_modules'))
        ? 'npm --prefix studio run build'
        : [
            'rm -rf /tmp/beuk-studio-build && mkdir -p /tmp/beuk-studio-build/client',
            'for f in "$PWD"/*; do b=$(basename "$f"); [ "$b" != "studio" ] && [ "$b" != "client" ] && ln -s "$f" "/tmp/beuk-studio-build/$b"; done',
            'for f in "$PWD"/client/*; do b=$(basename "$f"); [ "$b" != "next" ] && ln -s "$f" "/tmp/beuk-studio-build/client/$b"; done',
            'cp -a "$PWD/studio" /tmp/beuk-studio-build/studio',
            'npm --prefix /tmp/beuk-studio-build/studio ci --no-audit --no-fund --ignore-scripts',
            'rm -rf /tmp/beuk-studio-build/studio/node_modules/onnxruntime-node /tmp/beuk-studio-build/studio/node_modules/@img /tmp/beuk-studio-build/studio/node_modules/sharp',
            'npm --prefix /tmp/beuk-studio-build/studio run build',
            'rm -rf "$PWD/client/next" && cp -a /tmp/beuk-studio-build/client/next "$PWD/client/next"',
            'rm -rf /tmp/beuk-studio-build',
          ].join(' && ');
      console.log('[studio] client/next/index.html missing — building studio in background');
      const child = spawn(cmd, { cwd: rootDir, shell: true, stdio: 'inherit' });
      child.on('exit', (code) => {
        console.log(`[studio] background build exited with code ${code ?? 'null'}`);
      });
      child.unref();
    }
  }),
);

const shutdown = createShutdown({
  server,
  graceMs: config.shutdownGraceMs,
  runner: jobsRunner,
  closeDb: () => db.end(),
  timers: [purgeTimer, backupTimer, trialTimer],
});
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
