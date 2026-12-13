/**
 * AI Studio preview entrypoint — isolated preview glue ONLY.
 *
 * Per hand-off rule 2:
 * - Imported from nowhere else; safe to delete in one command (`rm aistudio-preview.ts`).
 * - Holds every preview-only concern that does NOT belong in production code:
 *     1. PGlite fallback with an async mutex query lock when DATABASE_URL is absent.
 *     2. Turning Agora on (`AGORA_ENABLED=true`) for the preview session.
 *     3. Creating the standalone `agora_removal_notices` table on the preview DB.
 *     4. Localhost / proxy `Host` / `X-Forwarded-Host` Origin allowance for WebSocket
 *        upgrades behind the AI Studio iframe proxy (production keeps exact Origin match).
 *     5. Attaching `attachAgoraWebSocket(server, hub)` and serving built Studio 2.0
 *        assets from `client/next/` at `/studio/`.
 */

import http, { type IncomingMessage } from 'node:http';
import path from 'node:path';
import express, { type Request } from 'express';
import { PGlite } from '@electric-sql/pglite';
import { accountAccess, type AccountAccess } from './src/access.js';
import { readCookie, SESSION_COOKIE, sessionUser } from './src/auth.js';
import { StripeBillingProvider } from './src/billing.js';
import { buildApp } from './src/app.js';
import { loadConfig } from './src/config.js';
import { defaultMigrationsDir, runMigrations, type Db, type QueryResult } from './src/db.js';
import { createMailer } from './src/mailer.js';
import {
  attachAgoraWebSocket,
  createAgoraApiRouter,
  createAgoraHub,
  createAgoraPageRouter,
  type AgoraHub,
} from './src/agora/index.js';

/** Serialized PGlite wrapper so concurrent HTTP + WebSocket queries never race WASM memory. */
async function createSerializedPgliteDb(): Promise<Db & { end: () => Promise<void> }> {
  const pg = new PGlite();
  await pg.waitReady;

  let queue: Promise<unknown> = Promise.resolve();
  const serialized = <T>(fn: () => Promise<T>): Promise<T> => {
    const next = queue.then(fn, fn);
    queue = next.catch(() => undefined);
    return next;
  };

  const runQuery = async <T = Record<string, unknown>>(
    text: string,
    params?: unknown[],
  ): Promise<QueryResult<T>> => {
    if (!params || params.length === 0) {
      const results = await pg.exec(text);
      const last = results[results.length - 1];
      return {
        rows: (last?.rows ?? []) as T[],
      };
    }
    const res = await pg.query<T>(text, params);
    return {
      rows: res.rows,
    };
  };

  const db: Db & { end: () => Promise<void> } = {
    query: <T = Record<string, unknown>>(text: string, params?: unknown[]) =>
      serialized(() => runQuery<T>(text, params)),
    tx: async <T>(fn: (tx: Db) => Promise<T>): Promise<T> =>
      serialized(async () => {
        await runQuery('begin');
        const txClient: Db = {
          query: <R = Record<string, unknown>>(text: string, params?: unknown[]) =>
            runQuery<R>(text, params),
          tx: async <R>(inner: (t: Db) => Promise<R>) => inner(txClient),
        };
        try {
          const out = await fn(txClient);
          await runQuery('commit');
          return out;
        } catch (err) {
          await runQuery('rollback').catch(() => undefined);
          throw err;
        }
      }),
    end: async () => {
      await serialized(() => pg.close());
    },
  };

  return db;
}

/** Preview-only Origin check: accepts exact appBaseUrl origin OR the request's Host / X-Forwarded-Host / localhost. */
function previewAllowOrigin(origin: string, req: IncomingMessage, appBaseUrl: string): boolean {
  try {
    const parsedOrigin = new URL(origin);
    const configured = new URL(appBaseUrl);
    if (parsedOrigin.origin === configured.origin) return true;
    const hostHeader = String(req.headers['x-forwarded-host'] ?? req.headers.host ?? '')
      .split(',')[0]
      ?.trim()
      .toLowerCase();
    if (hostHeader && parsedOrigin.host.toLowerCase() === hostHeader) return true;
    if (parsedOrigin.hostname === 'localhost' || parsedOrigin.hostname === '127.0.0.1') {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

async function main(): Promise<void> {
  // Enable Agora inside the AI Studio preview environment only.
  process.env.AGORA_ENABLED = 'true';
  // AI Studio expects the dev server on port 3000; ignore container-level PORT=8080 used by the proxy.
  process.env.PORT = process.env.AISTUDIO_PORT || '3000';

  const config = loadConfig();
  const db = await createSerializedPgliteDb();
  await runMigrations(db, defaultMigrationsDir());

  // Ensure standalone `agora_removal_notices` table exists on the preview DB.
  await db.query(`
    create table if not exists agora_removal_notices (
      user_id uuid not null references users(id) on delete cascade,
      agora_book_id uuid not null,
      manuscript_id uuid,
      book_title text not null,
      owner_name text not null,
      reason text not null check (reason in ('removed', 'left', 'circle_closed', 'book_deleted', 'owner_deleted')),
      removed_at timestamptz not null default now(),
      acknowledged_at timestamptz,
      primary key (user_id, agora_book_id)
    );
    create index if not exists idx_agora_removal_notices_pending
      on agora_removal_notices(user_id)
      where acknowledged_at is null;
  `);

  const mailer = createMailer(config);
  const billing = new StripeBillingProvider(config);

  const resolveAccess = async (userId: string): Promise<AccountAccess> => {
    const access = await accountAccess({ db, config, billing, now: () => new Date() }, userId);
    return access ?? ({ billingOn: true, state: 'paused' } as AccountAccess);
  };
  const resolveSession = async (req: IncomingMessage) => {
    const token = readCookie(req as Request, SESSION_COOKIE);
    const u = token ? await sessionUser(db, token) : null;
    return u ? { id: u.id, email: u.email } : null;
  };

  // Build the app with preview-safe Origin handling for the live Agora hub.
  const previewHub: AgoraHub = createAgoraHub({
    db,
    config: config.agora,
    resolveSession,
    resolveAccess,
    allowOrigin: (origin, req) => previewAllowOrigin(origin, req, config.appBaseUrl),
  });

  // Mount Agora routers with our previewHub BEFORE the base app (which only mounts its own if AGORA_ENABLED is true).
  const rootApp = express();
  rootApp.set('trust proxy', 1);

  // Preview-only iframe session cookie middleware:
  // Inside AI Studio's cross-site HTTPS preview iframe (*.run.app inside aistudio.google.com),
  // browsers reject SameSite=Lax cookies. Rewrite outgoing Set-Cookie headers to
  // SameSite=None; Secure; Partitioned on HTTPS-proxied requests while verifying Origin on
  // cookie-authenticated mutations. Production src/auth.ts stays completely untouched.
  const isHttpsPreviewRequest = (req: Request): boolean => {
    const xfProto = String(req.headers['x-forwarded-proto'] ?? '')
      .split(',')[0]
      ?.trim()
      .toLowerCase();
    const host = String(req.headers['x-forwarded-host'] ?? req.headers.host ?? '')
      .split(',')[0]
      ?.trim()
      .toLowerCase();
    return req.secure || xfProto === 'https' || host.endsWith('.run.app');
  };
  const rewriteCookieForIframe = (cookie: string): string => {
    let out = cookie.replace(/;\s*SameSite=(?:Lax|Strict|None)/gi, '');
    out = out.replace(/;\s*Secure\b/gi, '');
    out = out.replace(/;\s*Partitioned\b/gi, '');
    return `${out}; SameSite=None; Secure; Partitioned`;
  };
  rootApp.use((req, res, next) => {
    const method = req.method.toUpperCase();
    if (
      (method === 'POST' || method === 'PUT' || method === 'PATCH' || method === 'DELETE') &&
      req.headers.origin &&
      readCookie(req, SESSION_COOKIE) &&
      !previewAllowOrigin(req.headers.origin, req, config.appBaseUrl)
    ) {
      res.status(403).json({ error: 'Cross-site request origin not allowed' });
      return;
    }

    if (isHttpsPreviewRequest(req)) {
      const origSetHeader = res.setHeader.bind(res);
      res.setHeader = ((name: string, value: number | string | readonly string[]) => {
        if (name.toLowerCase() === 'set-cookie') {
          const rewritten = Array.isArray(value)
            ? value.map((v) => rewriteCookieForIframe(String(v)))
            : rewriteCookieForIframe(String(value));
          return origSetHeader(name, rewritten);
        }
        return origSetHeader(name, value);
      }) as typeof res.setHeader;
    }
    next();
  });

  rootApp.use(express.json({ limit: config.manuscriptMaxBytes }));
  const agoraDeps = {
    db,
    config: config.agora,
    mailer,
    hub: previewHub,
    resolveSession,
    resolveAccess,
  };
  rootApp.use('/api/agora', createAgoraApiRouter(agoraDeps));
  rootApp.use('/agora', createAgoraPageRouter(agoraDeps));

  // Serve built Studio 2.0 assets at /studio/ and redirect root / to /studio/ for AI Studio preview.
  const studioDir = path.resolve(process.cwd(), 'client', 'next');
  rootApp.get('/', (_req, res) => {
    res.redirect(302, '/studio/');
  });
  rootApp.use('/studio', express.static(studioDir));
  rootApp.get('/studio/*', (_req, res) => {
    res.sendFile(path.join(studioDir, 'index.html'));
  });

  const baseApp = buildApp({
    db,
    config: { ...config, agora: { ...config.agora, enabled: false } },
    mailer,
    billing,
    shareLook: false,
  });
  rootApp.use(baseApp);

  // Serve static assets from client/ for any fallback path in preview.
  rootApp.use(express.static(path.resolve(process.cwd(), 'client')));

  const server = http.createServer(rootApp);
  attachAgoraWebSocket(server, previewHub);

  const planTimer = setInterval(() => {
    void previewHub.refreshConnectedPlanStates().catch(() => undefined);
  }, 60_000);
  planTimer.unref();

  server.listen(config.port, '0.0.0.0', () => {
    console.log(`[aistudio-preview] Beuk + Agora preview listening on http://127.0.0.1:${config.port}/studio/`);
  });

  const stop = async () => {
    clearInterval(planTimer);
    await previewHub.shutdown();
    server.close();
    await db.end();
    process.exit(0);
  };
  process.on('SIGTERM', () => void stop());
  process.on('SIGINT', () => void stop());
}

void main();
