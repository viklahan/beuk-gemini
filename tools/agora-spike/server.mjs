// Agora spike — THROWAWAY. Hocuspocus 4.8.0 attached to an Express 4 http server on one port.
// Auth by an HttpOnly cookie on the upgrade request (Beuk's sessions are cookies; no token in JS).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocketServer } from 'ws';
import { Hocuspocus } from '@hocuspocus/server';
import * as Y from 'yjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const DATA = path.join(here, 'data');
fs.mkdirSync(DATA, { recursive: true });
const PORT = Number(process.env.PORT || 8777);
const log = (...a) => { if (process.env.SPIKE_LOG) console.log('[srv]', ...a); };

// who may do what: role per user; carol may not open chapter 2 (per-document rights at connect time)
const USERS = { alice: 'coauthor', bob: 'coauthor', vera: 'viewer', carol: 'coauthor' };
const FORBIDDEN = { carol: new Set(['book1/ch2']) };
const cookieUser = (h) => /(?:^|;\s*)spike_user=([a-z]+)/.exec(h.get('cookie') || '')?.[1] ?? null;
const file = (name) => path.join(DATA, name.replace(/[^a-z0-9]/gi, '_') + '.bin');
export const stats = { stores: 0, rejected: [], readOnlyDrops: 0 };

const hocuspocus = new Hocuspocus({
  quiet: true,
  debounce: 150,
  maxDebounce: 1000,
  async onAuthenticate({ requestHeaders, documentName, connectionConfig }) {
    const user = cookieUser(requestHeaders);
    if (!user || !USERS[user]) { stats.rejected.push(`${user}:${documentName}:nouser`); throw new Error('not signed in'); }
    if (FORBIDDEN[user]?.has(documentName)) { stats.rejected.push(`${user}:${documentName}:forbidden`); throw new Error('no access'); }
    if (USERS[user] === 'viewer') connectionConfig.readOnly = true;
    log('auth ok', user, documentName, USERS[user]);
    return { user };
  },
  async onLoadDocument({ document, documentName }) {
    const f = file(documentName);
    if (fs.existsSync(f)) Y.applyUpdate(document, new Uint8Array(fs.readFileSync(f)));
    log('loaded', documentName, fs.existsSync(f));
  },
  async onStoreDocument({ document, documentName }) {
    fs.writeFileSync(file(documentName), Y.encodeStateAsUpdate(document));
    stats.stores++;
    log('stored', documentName);
  },
});

const app = express();
app.get('/login', (req, res) => {
  res.setHeader('Set-Cookie', `spike_user=${String(req.query.user)}; HttpOnly; SameSite=Lax; Path=/`);
  res.redirect(`/?${new URLSearchParams(req.query)}`);
});
app.get('/stats', (_req, res) => res.json(stats));
app.get('/doc-text', async (req, res) => {
  // what the SERVER holds for a document (the truth a reload or a backup would see)
  const name = String(req.query.name);
  const live = hocuspocus.documents.get(name);
  const d = live ?? (() => { const y = new Y.Doc(); const f = file(name); if (fs.existsSync(f)) Y.applyUpdate(y, new Uint8Array(fs.readFileSync(f))); return y; })();
  const sec = d.getMap('secs').get('s1');
  const frag = sec instanceof Y.Map ? sec.get('body') : null;
  res.json({ live: !!live, text: frag ? frag.toString() : null });
});
// A server-side writer (the MCP's per-chapter change, a restore): rebuilds blocks as NEW Yjs items.
// (clone BEFORE deleting: a deleted element's text reads as empty)
const cloneEl = (el, name = el.nodeName, attrs = el.getAttributes(), append = '') => {
  const n = new Y.XmlElement(name);
  for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
  n.insert(0, el.toArray().map((c) => {
    if (c instanceof Y.XmlText) { const t = new Y.XmlText(); t.applyDelta([...c.toDelta(), ...(append ? [{ insert: append }] : [])]); return t; }
    return cloneEl(c);
  }));
  return n;
};
const plainText = (el) => el.toArray().map((c) => (c instanceof Y.XmlText ? c.toDelta().map((o) => o.insert).join('') : plainText(c))).join('');
app.get('/server-edit', async (req, res) => {
  const name = String(req.query.name), kind = String(req.query.kind);
  const conn = await hocuspocus.openDirectConnection(name, {});
  await conn.transact((doc) => {
    const body = doc.getMap('secs').get('s1').get('body');
    const kids = body.toArray();
    if (kind === 'heading') {
      const i = kids.findIndex((k) => plainText(k).startsWith(String(req.query.match)));
      const h = cloneEl(kids[i], 'heading', { level: 2 });
      body.delete(i, 1);
      body.insert(i, [h]);
    } else if (kind === 'rewrite') {
      // the whole chapter re-sent with one change ahead of everyone: first block gets a word appended
      const copies = kids.map((k, i) => cloneEl(k, undefined, undefined, i === 0 ? String(req.query.append || '') : ''));
      body.delete(0, body.length);
      body.insert(0, copies);
    }
  });
  await conn.disconnect();
  res.json({ ok: true });
});
app.use(express.static(path.join(here, 'public')));

const server = http.createServer(app);
const wss = new WebSocketServer({ noServer: true, maxPayload: 4 * 1024 * 1024 });
server.on('upgrade', (req, socket, head) => {
  if (!req.url?.startsWith('/agora')) return socket.destroy();
  wss.handleUpgrade(req, socket, head, (ws) => {
    // v4 wants a web-standard Request; the upgrade's cookie rides along in its headers
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v); else if (Array.isArray(v)) headers.set(k, v.join(', '));
    const request = new Request(`http://${req.headers.host}${req.url}`, { headers });
    const conn = hocuspocus.handleConnection(ws, request, {});
    ws.on('message', (data) => conn.handleMessage(new Uint8Array(data)));
    ws.on('close', (code, reason) => conn.handleClose({ code, reason: reason.toString() }));
  });
});

server.listen(PORT, () => console.log(`spike on http://localhost:${PORT}`));
const stop = async () => { hocuspocus.flushPendingStores(); await new Promise((r) => setTimeout(r, 300)); process.exit(0); };
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
process.on('message', (m) => { if (m === 'stop') void stop(); });
