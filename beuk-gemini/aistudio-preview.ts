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
  const fs = await import('node:fs');
  const { spawn } = await import('node:child_process');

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

  // Serve built Studio 2.0 assets at / and /studio/ immediately so port 3000 answers 200 OK at once.
  const studioDir = path.resolve(process.cwd(), 'client', 'next');
  const studioIndex = path.join(studioDir, 'index.html');
  let studioBuildRunning = false;
  const ensureStudioBuilt = () => {
    if (fs.existsSync(studioIndex) || studioBuildRunning) return;
    studioBuildRunning = true;
    const root = process.cwd();
    const script = [
      'set -e',
      'rm -rf /tmp/beuk-studio-build',
      'mkdir -p /tmp/beuk-studio-build',
      `ln -s "${root}/client" /tmp/beuk-studio-build/client`,
      `ln -s "${root}/src" /tmp/beuk-studio-build/src`,
      `ln -s "${root}/tests" /tmp/beuk-studio-build/tests`,
      `ln -s "${root}/tools" /tmp/beuk-studio-build/tools`,
      `ln -s "${root}/vendor" /tmp/beuk-studio-build/vendor`,
      `cp -a "${root}/studio" /tmp/beuk-studio-build/studio`,
      'rm -rf /tmp/beuk-studio-build/studio/node_modules',
      `node -e 'const f=require("fs"),p="/tmp/beuk-studio-build/studio/package.json",k=JSON.parse(f.readFileSync(p,"utf8"));for(const s of ["dependencies","devDependencies","optionalDependencies"])if(k[s]){delete k[s]["@huggingface/transformers"];delete k[s]["onnxruntime-web"];}f.writeFileSync(p,JSON.stringify(k,null,2));'`,
      'cd /tmp/beuk-studio-build/studio',
      'if command -v bun >/dev/null 2>&1; then bun install --no-save; else npm install --no-audit --no-fund; fi',
      'mkdir -p /tmp/beuk-studio-build/studio/node_modules/@huggingface/transformers',
      'printf \'{"name":"@huggingface/transformers","version":"0.0.0-stub","type":"module","main":"index.js"}\' > /tmp/beuk-studio-build/studio/node_modules/@huggingface/transformers/package.json',
      'printf \'export const env={allowLocalModels:false,useBrowserCache:true,backends:{onnx:{wasm:{}}}};export async function pipeline(){throw new Error("Dictation model unavailable in preview build");}\' > /tmp/beuk-studio-build/studio/node_modules/@huggingface/transformers/index.js',
      'node scripts/extract-studio.mjs',
      './node_modules/.bin/vite build',
      'rm -rf /tmp/beuk-studio-build',
    ].join(' && ');
    const child = spawn('bash', ['-c', script], { stdio: 'inherit' });
    child.on('exit', () => {
      studioBuildRunning = false;
    });
  };
  ensureStudioBuilt();

  const sendStudioHtml = (res: express.Response, allowRootRewrite: boolean): void => {
    if (!fs.existsSync(studioIndex)) {
      ensureStudioBuilt();
      res.status(200).type('html').send(
        '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta http-equiv="refresh" content="3"><title>Beuk Studio — Preparing Preview</title></head><body style="font-family:system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;margin:0;background:#f8f5ef;color:#2b2823"><div>Building Beuk Studio preview… refreshing automatically.</div></body></html>',
      );
      return;
    }
    if (allowRootRewrite) {
      const html = fs
        .readFileSync(studioIndex, 'utf8')
        .replace(
          "if (location.pathname === '/studio')",
          "if (location.pathname === '/' || location.pathname === '/studio')",
        );
      res.status(200).type('html').send(html);
      return;
    }
    res.sendFile(studioIndex);
  };

  rootApp.get('/', (_req, res) => {
    sendStudioHtml(res, true);
  });
  rootApp.get('/studio', (_req, res) => {
    sendStudioHtml(res, false);
  });
  rootApp.get('/studio/', (_req, res) => {
    sendStudioHtml(res, false);
  });
  rootApp.use('/studio', express.static(studioDir));
  rootApp.get('/studio/*', (_req, res) => {
    sendStudioHtml(res, false);
  });
  // Static assets under client/ (fonts, icons) are safe to serve immediately before DB migrations finish.
  rootApp.use('/assets', express.static(path.resolve(process.cwd(), 'client', 'assets')));

  // Initialize PGlite + migrations + API/WebSocket routers asynchronously while port 3000 is already listening.
  interface ReadyBackend {
    db: Db & { end: () => Promise<void> };
    previewHub: AgoraHub;
    apiRouter: express.Router;
    planTimer: ReturnType<typeof setInterval>;
  }

  let backend: ReadyBackend | null = null;
  const server = http.createServer(rootApp);

  const initPromise: Promise<ReadyBackend> = (async () => {
    const db = await createSerializedPgliteDb();
    await runMigrations(db, defaultMigrationsDir());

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

    const previewHub: AgoraHub = createAgoraHub({
      db,
      config: config.agora,
      resolveSession,
      resolveAccess,
      allowOrigin: (origin, req) => previewAllowOrigin(origin, req, config.appBaseUrl),
    });

    const apiRouter = express.Router();
    apiRouter.use(express.json({ limit: config.manuscriptMaxBytes }));
    const agoraDeps = {
      db,
      config: config.agora,
      mailer,
      hub: previewHub,
      resolveSession,
      resolveAccess,
    };
    apiRouter.use('/api/agora', createAgoraApiRouter(agoraDeps));
    apiRouter.use('/agora', createAgoraPageRouter(agoraDeps));

    const baseApp = buildApp({
      db,
      config: { ...config, agora: { ...config.agora, enabled: false } },
      mailer,
      billing,
      shareLook: false,
    });
    apiRouter.use(baseApp);
    apiRouter.use(express.static(path.resolve(process.cwd(), 'client')));

    attachAgoraWebSocket(server, previewHub);

    const planTimer = setInterval(() => {
      void previewHub.refreshConnectedPlanStates().catch(() => undefined);
    }, 60_000);
    planTimer.unref();

    const ready: ReadyBackend = { db, previewHub, apiRouter, planTimer };
    backend = ready;
    console.log('[aistudio-preview] PGlite migrations complete; API and Agora WebSocket ready.');
    return ready;
  })();

  initPromise.catch((err) => {
    console.error('[aistudio-preview] Failed to initialize backend:', err);
  });

  // Gate all remaining HTTP routes (API, auth, Agora invites, fallback static) on DB readiness.
  rootApp.use((req, res, next) => {
    if (backend) {
      backend.apiRouter(req, res, next);
      return;
    }
    initPromise
      .then((ready) => ready.apiRouter(req, res, next))
      .catch((err) => next(err));
  });

  // Bind dual-stack (IPv4 + IPv6) immediately so localhost:3000 is reachable right away.
  server.listen(config.port, () => {
    console.log(`[aistudio-preview] Beuk + Agora preview listening on http://localhost:${config.port}/`);
  });

  const stop = async () => {
    if (backend) {
      clearInterval(backend.planTimer);
      await backend.previewHub.shutdown();
    }
    server.close();
    if (backend) {
      await backend.db.end();
    }
    process.exit(0);
  };
  process.on('SIGTERM', () => void stop());
  process.on('SIGINT', () => void stop());
}

process.on('unhandledRejection', (err) => {
  console.error('[aistudio-preview] Unhandled rejection:', err);
});

void main();
