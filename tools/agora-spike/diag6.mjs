// Agora caret spike. Bob parks his caret mid-word ("bro|wn"); someone else changes the document; Bob types "#".
// Pass = "bro#wn" in the text, and Alice's screen shows Bob's caret at "bro|wn" too. KEEP=1 turns the caret keeper on.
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
const ytt = require('./node_modules/@tiptap/y-tiptap/package.json').version;

// Alice's edits run in her page; `at(prefix)` is the position just after `prefix` in the "The brown fox…" paragraph.
const IN_ALICE = {
  'type a word earlier in the same paragraph': `ed.chain().setTextSelection(at('The ')).insertContent('quick ').run()`,
  'Enter BEFORE bob (split the paragraph)': `ed.chain().setTextSelection(at('The ')).splitBlock().run()`,
  'Enter AFTER bob (split the paragraph)': `ed.chain().setTextSelection(at('The brown fox ')).splitBlock().run()`,
  'bold a word earlier in the paragraph': `ed.chain().setTextSelection({ from: at(''), to: at('The') }).toggleBold().run()`,
  'bold the word bob is inside': `ed.chain().setTextSelection({ from: at('The '), to: at('The brown') }).toggleBold().run()`,
  'make the paragraph a heading': `ed.chain().setTextSelection(at('The ')).toggleHeading({ level: 2 }).run()`,
  'join with the paragraph above (Backspace at start)': `ed.chain().setTextSelection(at('')).joinBackward().run()`,
  'delete the paragraph above': `(() => { let r = null; ed.state.doc.forEach((n, off, i) => { if (i === 0) r = { from: off, to: off + n.nodeSize }; }); ed.chain().deleteRange(r).run(); })()`,
};
const CASES = [
  ...Object.entries(IN_ALICE).map(([name, src]) => ({ name, group: 'the eight', run: async (A) => A.p.evaluate((s) => { const ed = window.spike.ed(); const at = (prefix) => { let t = null; ed.state.doc.descendants((n, pos) => { if (t === null && n.isText && n.text.startsWith('The')) t = pos + prefix.length; }); return t; }; (0, eval)(`(ed, at) => ${s}`)(ed, at); }, src) })),
  { name: 'heading, then Alice undoes it', group: 'beyond', run: async (A) => { await A.p.evaluate(() => { const ed = window.spike.ed(); let t = null; ed.state.doc.descendants((n, pos) => { if (t === null && n.isText && n.text.startsWith('The')) t = pos + 4; }); ed.chain().setTextSelection(t).toggleHeading({ level: 2 }).run(); }); await sleep(400); await A.p.evaluate(() => window.spike.ed().commands.undo()); } },
  { name: 'Enter before bob, then Backspace joins it back', group: 'beyond', run: async (A) => { await A.p.evaluate(() => { const ed = window.spike.ed(); let t = null; ed.state.doc.descendants((n, pos) => { if (t === null && n.isText && n.text.startsWith('The')) t = pos + 4; }); ed.chain().setTextSelection(t).splitBlock().run(); }); await sleep(400); await A.p.evaluate(() => window.spike.ed().commands.joinBackward()); } },
  { name: 'server-side writer turns it into a heading', group: 'beyond', run: async () => { await fetch(`${BASE}/server-edit?name=book1/ch1&kind=heading&match=The`); } },
  { name: 'server-side writer re-sends the whole chapter (one word added above)', group: 'beyond', run: async () => { await fetch(`${BASE}/server-edit?name=book1/ch1&kind=rewrite&append=%20Indeed.`); } },
  { name: 'Bob offline while Alice makes it a heading, then back', group: 'beyond', bobOffline: true, run: async (A) => A.p.evaluate(() => { const ed = window.spike.ed(); let t = null; ed.state.doc.descendants((n, pos) => { if (t === null && n.isText && n.text.startsWith('The')) t = pos + 4; }); ed.chain().setTextSelection(t).toggleHeading({ level: 2 }).run(); }) },
];

const browser = await chromium.launch({ headless: true });
const results = [];
let srv;
const boot = async () => {
  fs.rmSync(path.join(here, 'data'), { recursive: true, force: true });
  srv = fork(path.join(here, 'server.mjs'), [], { env: { ...process.env, PORT: String(PORT) }, stdio: ['ignore', 'pipe', 'ignore', 'ipc'] });
  await new Promise((r) => srv.stdout.on('data', (d) => { if (String(d).includes('spike on')) r(); }));
};
const halt = () => new Promise((r) => { srv.once('exit', r); srv.send('stop'); });
const mk = async (u) => { const ctx = await browser.newContext(); const p = await ctx.newPage(); await p.goto(`${BASE}/login?user=${u}&keep=${KEEP}`); await until(() => p.evaluate(() => window.spike?.ready()), 8000); return { ctx, p }; };
const parkBob = async (B) => {
  await B.p.evaluate(() => { const ed = window.spike.ed(); let t = null; ed.state.doc.descendants((n, pos) => { if (t === null && n.isText && n.text.includes('brown')) t = pos + n.text.indexOf('brown') + 3; }); ed.commands.focus(); ed.commands.setTextSelection(t); });
  await until(() => B.p.evaluate(() => document.activeElement?.classList.contains('ProseMirror')), 2000, 5);
  await sleep(300);
};
try {
  for (const c of CASES) {
    await boot();
    const A = await mk('alice');
    await A.p.evaluate(() => window.spike.ed().commands.setContent('<p>Opening line above.</p><p>The brown fox jumps over the dog.</p>'));
    const B = await mk('bob');
    await until(async () => (await B.p.evaluate(() => window.spike.text()))?.includes('brown fox'), 3000);
    await parkBob(B);
    if (c.bobOffline) { await B.p.evaluate(() => window.spike.offline()); await sleep(200); }
    await c.run(A);
    if (c.bobOffline) { await sleep(300); await B.p.evaluate(() => window.spike.online()); await until(async () => (await B.p.evaluate(() => window.spike.ed().state.doc.firstChild?.type.name)) !== undefined && (await B.p.evaluate(() => window.spike.ed().getHTML())).includes('<h2'), 5000); }
    await sleep(600);
    const shownToAlice = await A.p.evaluate(() => window.spike.remoteCaret('bob'));
    await B.p.keyboard.type('#');
    await sleep(500);
    const t = await A.p.evaluate(() => window.spike.text());
    const ok = t.includes('bro#wn');
    const i = t.indexOf('#');
    const keeper = await B.p.evaluate(() => window.spike.keeper());
    results.push({ group: c.group, name: c.name, ok, where: t.slice(Math.max(0, i - 14), i + 10).replace(/\n/g, '⏎'), shownToAlice, aliceSeesRight: !!shownToAlice?.includes('bro|wn'), keeper });
    const r = results.at(-1);
    console.log(`${ok ? 'KEPT ' : 'MOVED'} ${c.name.padEnd(70)} → "…${r.where}…"  alice sees: ${shownToAlice}  fixes:${keeper.fixes}`);
    await A.ctx.close(); await B.ctx.close();
    await halt();
  }

  // growth: 100 heading-toggle + undo cycles by Alice with Bob (keeper on) parked mid-word
  await boot();
  const A = await mk('alice');
  await A.p.evaluate(() => window.spike.ed().commands.setContent('<p>Opening line above.</p><p>The brown fox jumps over the dog.</p>'));
  const B = await mk('bob');
  await until(async () => (await B.p.evaluate(() => window.spike.text()))?.includes('brown fox'), 3000);
  await parkBob(B);
  const sizes = {};
  for (let n = 0; n <= 100; n++) {
    if (n % 25 === 0) { await sleep(300); sizes[n] = { alice: await A.p.evaluate(() => window.spike.docBytes()), bob: await B.p.evaluate(() => window.spike.docBytes()) }; }
    if (n === 100) break;
    await A.p.evaluate(() => { const ed = window.spike.ed(); let t = null; ed.state.doc.descendants((nd, pos) => { if (t === null && nd.isText && nd.text.startsWith('The')) t = pos + 4; }); ed.chain().setTextSelection(t).toggleHeading({ level: 2 }).run(); });
    await sleep(30);
    await A.p.evaluate(() => window.spike.ed().commands.undo());
    await sleep(30);
  }
  await sleep(500);
  await B.p.keyboard.type('#');
  await sleep(500);
  const tEnd = await A.p.evaluate(() => window.spike.text());
  const growth = { sizes, records: await A.p.evaluate(() => window.spike.migrationRecords()), caretAfter100: tEnd.includes('bro#wn'), text: tEnd.replace(/\n/g, '⏎'), keeper: await B.p.evaluate(() => window.spike.keeper()) };
  console.log('growth', JSON.stringify(growth));
  results.push({ growth });
  await A.ctx.close(); await B.ctx.close();
  await halt();
} finally {
  await browser.close();
  fs.writeFileSync(path.join(here, `diag6-${ytt}-keep${KEEP}.json`), JSON.stringify(results, null, 2));
}
