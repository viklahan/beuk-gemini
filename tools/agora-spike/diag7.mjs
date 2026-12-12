// Agora caret spike, part 2: (1) Bob types WHILE Alice restructures his paragraph; (2) Alice really deletes the
// words around Bob's caret; (3) cost of the keeper on a full-size chapter while Alice types.
import { fork } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'C:/Users/vikra/AppData/Roaming/npm/node_modules/omniroute/node_modules/playwright-core');
const PORT = 8777, BASE = `http://localhost:${PORT}`, KEEP = process.env.KEEP ?? '1';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 5000, step = 20) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Date.now() - t0; await sleep(step); } return -1; }
const browser = await chromium.launch({ headless: true });
let srv;
const boot = async () => {
  fs.rmSync(path.join(here, 'data'), { recursive: true, force: true });
  srv = fork(path.join(here, 'server.mjs'), [], { env: { ...process.env, PORT: String(PORT) }, stdio: ['ignore', 'pipe', 'ignore', 'ipc'] });
  await new Promise((r) => srv.stdout.on('data', (d) => { if (String(d).includes('spike on')) r(); }));
};
const halt = () => new Promise((r) => { srv.once('exit', r); srv.send('stop'); });
const mk = async (u) => { const ctx = await browser.newContext(); const p = await ctx.newPage(); await p.goto(`${BASE}/login?user=${u}&keep=${KEEP}`); await until(() => p.evaluate(() => window.spike?.ready()), 8000); return { ctx, p }; };
const park = async (B, word = 'brown') => {
  await B.p.evaluate((w) => { const ed = window.spike.ed(); let t = null; ed.state.doc.descendants((n, pos) => { if (t === null && n.isText && n.text.includes(w)) t = pos + n.text.indexOf(w) + 3; }); ed.commands.focus(); ed.commands.setTextSelection(t); }, word);
  await until(() => B.p.evaluate(() => document.activeElement?.classList.contains('ProseMirror')), 2000, 5);
  await sleep(300);
};
const aliceDo = (A, src) => A.p.evaluate((s) => { const ed = window.spike.ed(); const at = (prefix) => { let t = null; ed.state.doc.descendants((n, pos) => { if (t === null && n.isText && n.text.startsWith('The')) t = pos + prefix.length; }); return t; }; (0, eval)(`(ed, at) => ${s}`)(ed, at); }, src);
const out = {};
try {
  // (1) typing through a restructure: Bob types 24 letters, Alice turns his paragraph into a heading, splits before him, then joins back
  for (const [label, edits] of [['heading mid-typing', [`ed.chain().setTextSelection(at('The ')).toggleHeading({ level: 2 }).run()`]], ['split then join mid-typing', [`ed.chain().setTextSelection(at('The ')).splitBlock().run()`, `ed.chain().setTextSelection(at('')).joinBackward().run()`]]]) {
    await boot();
    const A = await mk('alice');
    await A.p.evaluate(() => window.spike.ed().commands.setContent('<p>Opening line above.</p><p>The brown fox jumps over the dog.</p>'));
    const B = await mk('bob');
    await until(async () => (await B.p.evaluate(() => window.spike.text()))?.includes('brown fox'), 3000);
    await park(B);
    const typing = B.p.keyboard.type('abcdefghijklmnopqrstuvwx', { delay: 40 });
    for (const e of edits) { await sleep(300); await aliceDo(A, e); }
    await typing;
    await sleep(800);
    const t = await A.p.evaluate(() => window.spike.text());
    const tb = await B.p.evaluate(() => window.spike.text());
    out[label] = { ok: t.includes('broabcdefghijklmnopqrstuvwxwn'), same: t === tb, text: t.replace(/\n/g, '⏎') };
    console.log(label, JSON.stringify(out[label]));
    await A.ctx.close(); await B.ctx.close(); await halt();
  }

  // (2) a real deletion: Alice deletes "brown fox " (Bob's caret is inside it). Expect no crash and the caret at the cut.
  {
    await boot();
    const A = await mk('alice');
    await A.p.evaluate(() => window.spike.ed().commands.setContent('<p>Opening line above.</p><p>The brown fox jumps over the dog.</p>'));
    const B = await mk('bob');
    await until(async () => (await B.p.evaluate(() => window.spike.text()))?.includes('brown fox'), 3000);
    await park(B);
    await aliceDo(A, `ed.chain().deleteRange({ from: at('The '), to: at('The brown fox ') }).run()`);
    await sleep(500);
    await B.p.keyboard.type('#');
    await sleep(500);
    const t = await A.p.evaluate(() => window.spike.text());
    out['real deletion around bob'] = { text: t.replace(/\n/g, '⏎'), keeper: await B.p.evaluate(() => window.spike.keeper()) };
    console.log('real deletion', JSON.stringify(out['real deletion around bob']));
    await A.ctx.close(); await B.ctx.close(); await halt();
  }

  // (3) cost: a ~10,000-word chapter (400 paragraphs x ~150 letters). Alice types 200 letters far below Bob.
  {
    await boot();
    const A = await mk('alice');
    await A.p.evaluate(() => { const para = 'Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam quis.'; window.spike.ed().commands.setContent('<p>The brown fox jumps over the dog.</p>' + Array.from({ length: 400 }, (_, i) => `<p>${i} ${para}</p>`).join('')); });
    const B = await mk('bob');
    await until(async () => (await B.p.evaluate(() => window.spike.text()))?.includes('399 Lorem'), 8000);
    await park(B);
    await A.p.evaluate(() => window.spike.focusEnd());
    await until(() => A.p.evaluate(() => document.activeElement?.classList.contains('ProseMirror')), 2000, 5);
    const k0 = await B.p.evaluate(() => ({ ...window.spike.keeper() }));
    const t0 = Date.now();
    await A.p.keyboard.type('z'.repeat(200), { delay: 30 });
    await sleep(1000);
    const k1 = await B.p.evaluate(() => ({ ...window.spike.keeper() }));
    const calls = k1.calls - k0.calls, ms = k1.totalMs - k0.totalMs;
    await B.p.keyboard.type('#');
    await sleep(500);
    const t = await A.p.evaluate(() => window.spike.text());
    out.cost = { chapterChars: k1.chars, remoteTransactions: calls, avgMs: +(ms / Math.max(1, calls)).toFixed(2), maxMs: k1.maxMs, wallS: (Date.now() - t0) / 1000, caretKept: t.includes('bro#wn'), allZ: (t.match(/z/g) || []).length };
    console.log('cost', JSON.stringify(out.cost));
    await A.ctx.close(); await B.ctx.close(); await halt();
  }
} finally {
  await browser.close();
  fs.writeFileSync(path.join(here, `diag7-keep${KEEP}.json`), JSON.stringify(out, null, 2));
}
