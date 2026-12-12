// Decide the lead: is the lost first key typed before TipTap's (deferred) focus lands? Record each keydown's target.
import { fork } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'C:/Users/vikra/AppData/Roaming/npm/node_modules/omniroute/node_modules/playwright-core');
const PORT = 8777, BASE = `http://localhost:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 5000, step = 20) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Date.now() - t0; await sleep(step); } return -1; }
const count = (s, c) => [...(s ?? '')].filter((x) => x === c).length;

fs.rmSync(path.join(here, 'data'), { recursive: true, force: true });
const srv = fork(path.join(here, 'server.mjs'), [], { env: { ...process.env, PORT: String(PORT) }, stdio: ['ignore', 'pipe', 'ignore', 'ipc'] });
await new Promise((r) => srv.stdout.on('data', (d) => { if (String(d).includes('spike on')) r(); }));
const browser = await chromium.launch({ headless: true });
const tally = { immediate: { trials: 0, lost: 0, lostWhileNotFocused: 0, lostWhileFocused: 0 }, waitFocus: { trials: 0, lost: 0 } };
try {
  for (let i = 0; i < 16; i++) {
    const mode = i % 2 ? 'waitFocus' : 'immediate';
    const ctx = await browser.newContext(); const p = await ctx.newPage();
    await p.goto(`${BASE}/login?user=alice&hold=1`);
    await until(() => p.evaluate(() => window.spike?.ready()), 8000);
    await p.evaluate(() => { window.__k = []; document.addEventListener('keydown', (e) => window.__k.push(document.activeElement?.classList.contains('ProseMirror') ? 'ed' : (document.activeElement?.tagName || 'none')), true); });
    await p.evaluate(() => window.spike.focusEnd());
    if (mode === 'waitFocus') await until(() => p.evaluate(() => document.activeElement?.classList.contains('ProseMirror')), 2000, 5);
    const L = 'Q';
    const b0 = count(await p.evaluate(() => window.spike.text()), L);
    await p.keyboard.type(L.repeat(10), { delay: 15 });
    await sleep(250);
    const got = count(await p.evaluate(() => window.spike.text()), L) - b0;
    const targets = await p.evaluate(() => window.__k);
    const t = tally[mode]; t.trials++;
    if (got < 10) { t.lost++; if (mode === 'immediate') targets[0] === 'ed' ? t.lostWhileFocused++ : t.lostWhileNotFocused++; console.log(`${mode} trial ${i}: got ${got}/10, keydown focus: ${targets.join(',')}`); }
    await ctx.close();
  }
  console.log(JSON.stringify(tally));
} finally { await browser.close(); srv.send('stop'); }
