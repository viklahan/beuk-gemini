// Which everyday edits by ANOTHER writer move my caret? Bob parks his caret mid-word in a paragraph, alice does one edit, bob types "#".
import { fork } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'C:/Users/vikra/AppData/Roaming/npm/node_modules/omniroute/node_modules/playwright-core');
const PORT = 8777, BASE = `http://localhost:${PORT}`, HOLD = process.env.HOLD ?? '0';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 5000, step = 20) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Date.now() - t0; await sleep(step); } return -1; }

const browser = await chromium.launch({ headless: true });
const CASES = {
  'type a word earlier in the same paragraph': (ed, at) => ed.chain().setTextSelection(at('The ') ).insertContent('quick ').run(),
  'Enter BEFORE bob (split the paragraph)': (ed, at) => ed.chain().setTextSelection(at('The ')).splitBlock().run(),
  'Enter AFTER bob (split the paragraph)': (ed, at) => ed.chain().setTextSelection(at('The brown fox ')).splitBlock().run(),
  'bold a word earlier in the paragraph': (ed, at) => ed.chain().setTextSelection({ from: at('') , to: at('The') }).toggleBold().run(),
  'bold the word bob is inside': (ed, at) => ed.chain().setTextSelection({ from: at('The brown '), to: at('The brown fox') }).toggleBold().run(),
  'make the paragraph a heading': (ed, at) => ed.chain().setTextSelection(at('The ')).toggleHeading({ level: 2 }).run(),
  'join with the paragraph above (Backspace at start)': (ed, at) => ed.chain().setTextSelection(at('')).joinBackward().run(),
  'delete the paragraph above': (ed) => { let r = null; ed.state.doc.forEach((n, off, i) => { if (i === 0) r = { from: off, to: off + n.nodeSize }; }); ed.chain().deleteRange(r).run(); },
};
const results = [];
try {
  for (const [name, act] of Object.entries(CASES)) {
    fs.rmSync(path.join(here, 'data'), { recursive: true, force: true });
    const srv = fork(path.join(here, 'server.mjs'), [], { env: { ...process.env, PORT: String(PORT) }, stdio: ['ignore', 'pipe', 'ignore', 'ipc'] });
    await new Promise((r) => srv.stdout.on('data', (d) => { if (String(d).includes('spike on')) r(); }));
    const mk = async (u) => { const ctx = await browser.newContext(); const p = await ctx.newPage(); await p.goto(`${BASE}/login?user=${u}&hold=${HOLD}`); await until(() => p.evaluate(() => window.spike?.ready()), 8000); return { ctx, p }; };
    const A = await mk('alice');
    await A.p.evaluate(() => window.spike.ed().commands.setContent('<p>Opening line above.</p><p>The brown fox jumps over the dog.</p>'));
    const B = await mk('bob');
    await until(async () => (await B.p.evaluate(() => window.spike.text()))?.includes('brown fox'), 3000);
    // bob's caret between "bro" and "wn"
    await B.p.evaluate(() => { const ed = window.spike.ed(); let t = null; ed.state.doc.descendants((n, pos) => { if (t === null && n.isText && n.text.includes('brown')) t = pos + n.text.indexOf('brown') + 3; }); ed.commands.focus(); ed.commands.setTextSelection(t); });
    await until(() => B.p.evaluate(() => document.activeElement?.classList.contains('ProseMirror')), 2000, 5);
    await sleep(300);
    await A.p.evaluate((src) => {
      const ed = window.spike.ed();
      // at(prefix): the position just after `prefix` inside the "The brown fox…" paragraph
      const at = (prefix) => { let t = null; ed.state.doc.descendants((n, pos) => { if (t === null && n.isText && n.text.startsWith('The') ) t = pos + prefix.length; }); return t; };
      // eslint-disable-next-line no-new-func
      new Function('ed', 'at', `(${src})(ed, at)`)(ed, at);
    }, act.toString());
    await sleep(500);
    await B.p.keyboard.type('#');
    await sleep(500);
    const t = await A.p.evaluate(() => window.spike.text());
    const ok = t.includes('bro#wn');
    const i = t.indexOf('#');
    results.push({ name, ok, where: t.slice(Math.max(0, i - 14), i + 10).replace(/\n/g, '⏎') });
    console.log(`${ok ? 'KEPT ' : 'MOVED'} ${name.padEnd(52)} → "…${results.at(-1).where}…"`);
    await A.ctx.close(); await B.ctx.close();
    await new Promise((r) => { srv.once('exit', r); srv.send('stop'); });
  }
} finally { await browser.close(); fs.writeFileSync(path.join(here, `diag5-${require('./node_modules/@tiptap/y-tiptap/package.json').version}-hold${HOLD}.json`), JSON.stringify(results, null, 2)); }
