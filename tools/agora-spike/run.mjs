// Chorus spike driver — THROWAWAY. Real Chromium (playwright-core), real Hocuspocus server, separate cookie jars per writer.
// Usage: node run.mjs            (HOLD=1 default: the studio's migration hold on, as the studio runs today)
//        HOLD=0 node run.mjs     (y-tiptap's records allowed)
import { fork } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'C:/Users/vikra/AppData/Roaming/npm/node_modules/omniroute/node_modules/playwright-core');
const PORT = 8777;
const BASE = `http://localhost:${PORT}`;
const HOLD = process.env.HOLD ?? '1';
const results = [];
const rec = (id, ok, detail) => { results.push({ id, ok, detail }); console.log(`${ok === true ? 'PASS' : ok === false ? 'FAIL' : 'NOTE'} ${id} — ${detail}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 5000, step = 20) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Date.now() - t0; await sleep(step); } return -1; }

let srv;
function startServer() {
  srv = fork(path.join(here, 'server.mjs'), [], { env: { ...process.env, PORT: String(PORT) }, stdio: ['ignore', 'pipe', 'inherit', 'ipc'] });
  return new Promise((r) => srv.stdout.on('data', (d) => { if (String(d).includes('spike on')) r(); }));
}
function stopServer() { return new Promise((r) => { srv.once('exit', r); srv.send('stop'); }); }
const serverText = async (name = 'book1/ch1') => (await (await fetch(`${BASE}/doc-text?name=${encodeURIComponent(name)}`)).json()).text;
const stats = async () => (await fetch(`${BASE}/stats`)).json();

fs.rmSync(path.join(here, 'data'), { recursive: true, force: true });
await startServer();
const browser = await chromium.launch({ headless: true });
async function writer(user, color) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log(`[${user}] pageerror`, e.message));
  await page.goto(`${BASE}/login?user=${user}&color=${encodeURIComponent(color)}&hold=${HOLD}`);
  return { ctx, page, user };
}
const S = (w, expr) => w.page.evaluate(expr);
const focus = async (w, where) => { await w.page.evaluate((x) => window.spike['focus' + x](), where); await until(() => w.page.evaluate(() => document.activeElement?.classList.contains('ProseMirror')), 2000, 5); };
const ready = (w) => until(() => S(w, () => window.spike?.ready()), 8000);

try {
  console.log(`HOLD=${HOLD}`);
  // T1 attach + cookie auth
  const alice = await writer('alice', '#19E3E3');
  const r1 = await ready(alice);
  rec('T1 attach+auth', r1 >= 0, r1 >= 0 ? `alice synced and mounted in ${r1} ms through Express's own port` : 'alice never mounted');
  await focus(alice, 'End');
  await alice.page.keyboard.type('Hello from Alice. ');
  const bob = await writer('bob', '#2BD98B');
  const r1b = await ready(bob);
  const seen = await until(async () => (await S(bob, () => window.spike.text()))?.includes('Hello from Alice.'));
  rec('T1b late joiner', r1b >= 0 && seen >= 0, `bob mounted (${r1b} ms) and saw alice's existing text`);

  // T2 live latency: one char at a time, alice → bob
  const lat = [];
  await focus(alice, 'End');
  for (let i = 0; i < 20; i++) {
    const mark = `§${i}`;
    await alice.page.keyboard.type(mark);
    const ms = await until(async () => (await S(bob, () => window.spike.text()))?.includes(mark), 3000, 5);
    lat.push(ms);
  }
  const sorted = [...lat].sort((a, b) => a - b);
  rec('T2 live latency', !lat.includes(-1), `alice→bob over 20 edits: median ${sorted[10]} ms, worst ${sorted[19]} ms (poll step 5 ms, localhost)`);

  // T3 same paragraph, same moment
  await focus(alice, 'End');
  await focus(bob, 'End');
  const bobFirstKeys = [];
  await bob.page.exposeFunction('__key', (k) => bobFirstKeys.push(k));
  await bob.page.evaluate(() => document.addEventListener('keydown', (e) => window.__key(e.key), true));
  await Promise.all([alice.page.keyboard.type('AAAAAAAAAA', { delay: 15 }), bob.page.keyboard.type('BBBBBBBBBB', { delay: 15 })]);
  const bobOwn = [...(await S(bob, () => window.spike.text()))].filter((x) => x === 'B').length;
  await sleep(600);
  rec('T3 diag', null, `bob's page received keydowns ${JSON.stringify(bobFirstKeys.join(''))}; bob's OWN screen right after typing holds B×${bobOwn}`);
  const [ta, tb] = await Promise.all([S(alice, () => window.spike.text()), S(bob, () => window.spike.text())]);
  const count = (s, c) => [...s].filter((x) => x === c).length;
  rec('T3 same paragraph at once', ta === tb && count(ta, 'A') >= 10 && count(ta, 'B') >= 10, `converged=${ta === tb}; A×${count(ta, 'A')} B×${count(ta, 'B')}; tail "${ta.slice(-24)}"`);

  // T4 presence
  const pres = await until(async () => { const a = await S(alice, () => window.spike.awareness()); const l = await S(alice, () => window.spike.caretLabels()); return a.includes('bob') && l.includes('bob'); }, 3000);
  rec('T4 presence', pres >= 0, `alice sees bob in awareness ${JSON.stringify(await S(alice, () => window.spike.awareness()))} and his caret label ${JSON.stringify(await S(alice, () => window.spike.caretLabels()))}`);

  // T5 offline then merge
  await S(bob, () => window.spike.offline());
  await sleep(200);
  await focus(bob, 'End');
  await bob.page.keyboard.type(' [bob offline]');
  await focus(alice, 'Start');
  await alice.page.keyboard.type('[alice live] ');
  await sleep(400);
  const aliceDuring = await S(alice, () => window.spike.text());
  const bobUnsynced = await S(bob, () => window.spike.unsynced());
  await S(bob, () => window.spike.online());
  const merged = await until(async () => { const a = await S(alice, () => window.spike.text()); const b = await S(bob, () => window.spike.text()); return a === b && a.includes('[bob offline]') && a.includes('[alice live]'); }, 8000);
  rec('T5 offline merge', merged >= 0 && !aliceDuring.includes('[bob offline]'), `bob's offline edit stayed local (unsynced=${bobUnsynced}), merged ${merged} ms after reconnect, both edits kept`);

  // T6 undo only undoes your own
  await focus(alice, 'End');
  await alice.page.keyboard.type(' XYZ');
  await sleep(700); // separate undo groups
  await focus(bob, 'End');
  await bob.page.keyboard.type(' QRS');
  await sleep(400);
  await S(alice, () => window.spike.undo());
  await sleep(400);
  const [ua, ub] = await Promise.all([S(alice, () => window.spike.text()), S(bob, () => window.spike.text())]);
  rec('T6 undo is per writer', ua === ub && !ua.includes('XYZ') && ua.includes('QRS'), `after alice's undo: XYZ gone=${!ua.includes('XYZ')}, bob's QRS kept=${ua.includes('QRS')}, converged=${ua === ub}`);

  // T7 viewer cannot write (server drops it)
  const vera = await writer('vera', '#ff9900');
  await ready(vera);
  await focus(vera, 'End');
  await vera.page.keyboard.type(' VERA-WAS-HERE');
  await sleep(700);
  const sv = await serverText();
  const av = await S(alice, () => window.spike.text());
  const vv = await S(vera, () => window.spike.text());
  rec('T7 viewer read-only', !sv.includes('VERA') && !av.includes('VERA'), `server and alice never got it; vera's own screen shows it=${vv.includes('VERA')} (product must make the viewer's editor non-editable)`);

  // T8 per-chapter rights on one shared socket
  const carol = await writer('carol', '#aa66ff');
  const rc = await ready(carol);
  await sleep(500);
  const cev = await S(carol, () => window.spike.events);
  const ch2fail = cev.some((e) => e.includes('authfail book1/ch2'));
  await focus(carol, 'End');
  await carol.page.keyboard.type(' carol-ch1');
  const cseen = await until(async () => (await S(alice, () => window.spike.text())).includes('carol-ch1'), 3000);
  rec('T8 per-chapter rights', rc >= 0 && ch2fail && cseen >= 0, `carol refused on ch2 (${ch2fail}) while her ch1 kept syncing on the same socket (${cseen} ms)`);

  // T9 no cookie at all
  const anonCtx = await browser.newContext();
  const anon = { ctx: anonCtx, page: await anonCtx.newPage(), user: 'anon' };
  await anon.page.goto(`${BASE}/?user=anon`);
  await sleep(1200);
  const aev = await S(anon, () => window.spike.events);
  rec('T9 no session', aev.some((e) => e.includes('authfail book1/ch1')) && !(await S(anon, () => window.spike.ready())), `events: ${JSON.stringify(aev)}`);

  // T10 the caret through another writer's block rewrite (what y-tiptap's migration records serve)
  await focus(alice, 'End');
  await alice.page.keyboard.press('Enter');
  await alice.page.keyboard.type('Second paragraph is here.');
  await sleep(500);
  await bob.page.evaluate(() => {
    const editor = window.spike.ed();
    let target = null;
    editor.state.doc.descendants((n, pos) => { if (target === null && n.isText && n.text.includes('Second ')) target = pos + n.text.indexOf('Second ') + 'Second '.length; });
    editor.commands.setTextSelection(target);
  });
  await sleep(300);
  // alice turns that paragraph into a heading (a block rewrite) while bob's caret sits inside it
  await alice.page.evaluate(() => {
    const editor = window.spike.ed();
    let target = null;
    editor.state.doc.descendants((n, pos) => { if (target === null && n.isText && n.text.includes('Second ')) target = pos + 2; });
    editor.chain().setTextSelection(target).toggleHeading({ level: 2 }).run();
  });
  await sleep(600);
  await bob.page.keyboard.type('#');
  await sleep(600);
  const t10 = await S(alice, () => window.spike.text());
  const where = t10.slice(Math.max(0, t10.indexOf('#') - 12), t10.indexOf('#') + 12);
  rec('T10 caret through a block rewrite', t10.includes('Second #paragraph'), `bob's "#" landed: "…${where}…" (expected "Second #paragraph"); migration records in alice's doc: ${await S(alice, () => window.spike.migrationRecords())}`);

  // T11 storage growth under a toolbar-heavy session (the undo-storm shape) with two writers
  const b0 = await S(alice, () => window.spike.docBytes());
  for (let i = 0; i < 15; i++) { await S(alice, () => window.spike.heading()); await sleep(40); await S(alice, () => window.spike.undo()); await sleep(40); }
  await sleep(600);
  const b1 = await S(alice, () => window.spike.docBytes());
  rec('T11 growth note', null, `doc ${b0} → ${b1} bytes after 15 heading-toggle+undo cycles; migration records now ${await S(alice, () => window.spike.migrationRecords())}; converged=${(await S(alice, () => window.spike.text())) === (await S(bob, () => window.spike.text()))}`);

  // T12 persistence across a server restart
  const before = await S(alice, () => window.spike.text());
  for (const w of [alice, bob, vera, carol, anon]) await w.ctx.close();
  await sleep(500);
  await stopServer();
  await startServer();
  const dave = await writer('alice', '#19E3E3');
  await ready(dave);
  const after = await S(dave, () => window.spike.text());
  rec('T12 persistence', after === before, `text after server restart equals text before (${after.length} chars); stores=${(await stats()).stores}`);
  rec('T13 rejections logged', null, JSON.stringify((await stats()).rejected));
  await dave.ctx.close();
} catch (e) {
  rec('RUN', false, e.stack);
} finally {
  await browser.close();
  await stopServer().catch(() => {});
  fs.writeFileSync(path.join(here, `results-hold${HOLD}.json`), JSON.stringify(results, null, 2));
  const fails = results.filter((r) => r.ok === false).length;
  console.log(`DONE hold=${HOLD}: ${results.filter((r) => r.ok === true).length} pass, ${fails} fail, ${results.filter((r) => r.ok === null).length} notes`);
}
