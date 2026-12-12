// Solo typing, no remote writer: is a keystroke really lost (final count after settling), or is the immediate count early?
// Axes: delay 15 vs 60 ms; uppercase (Shift) vs lowercase; Collaboration (spike page) vs none (plain page).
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
try {
  const ctx = await browser.newContext(); const p = await ctx.newPage();
  await p.goto(`${BASE}/login?user=alice&hold=1`);
  await until(() => p.evaluate(() => window.spike?.ready()), 8000);
  const T = () => p.evaluate(() => window.spike.text());
  const out = [];
  for (const [delay, letters] of [[15, 'BCDEFGHIJK'], [15, 'bcdefghijk'], [60, 'LMNOPQRSTU'], [0, 'VWXYZ']]) {
    for (const L of letters) {
      await p.evaluate(() => window.spike.focusEnd());
      const b0 = count(await T(), L);
      await p.keyboard.type(L.repeat(10), { delay });
      const now = count(await T(), L) - b0;
      await sleep(250);
      const fin = count(await T(), L) - b0;
      out.push({ delay, L, now, fin });
    }
  }
  const agg = {};
  for (const r of out) { const k = `delay ${r.delay} ${r.L === r.L.toUpperCase() ? 'upper' : 'lower'}`; (agg[k] ??= { trials: 0, earlyShort: 0, finalShort: 0 }); agg[k].trials++; if (r.now < 10) agg[k].earlyShort++; if (r.fin < 10) agg[k].finalShort++; }
  console.log(JSON.stringify(agg, null, 1));
  console.log('final-short rows:', JSON.stringify(out.filter((r) => r.fin < 10)));
} finally { await browser.close(); srv.send('stop'); }
