// Diagnose T3 (a lost "B") and T1b (late joiner) — is the loss on the input side or in the merge?
import { fork } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_CORE || 'C:/Users/vikra/AppData/Roaming/npm/node_modules/omniroute/node_modules/playwright-core');
const PORT = 8777, BASE = `http://localhost:${PORT}`, HOLD = process.env.HOLD ?? '1';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 5000, step = 20) { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await fn()) return Date.now() - t0; await sleep(step); } return -1; }
const count = (s, c) => [...(s ?? '')].filter((x) => x === c).length;

fs.rmSync(path.join(here, 'data'), { recursive: true, force: true });
const srv = fork(path.join(here, 'server.mjs'), [], { env: { ...process.env, PORT: String(PORT) }, stdio: ['ignore', 'pipe', 'ignore', 'ipc'] });
await new Promise((r) => srv.stdout.on('data', (d) => { if (String(d).includes('spike on')) r(); }));
const browser = await chromium.launch({ headless: true });
async function writer(user) {
  const ctx = await browser.newContext(); const page = await ctx.newPage();
  await page.goto(`${BASE}/login?user=${user}&hold=${HOLD}`);
  await until(() => page.evaluate(() => window.spike?.ready()), 8000);
  return page;
}
const T = (p) => p.evaluate(() => window.spike.text());
try {
  const a = await writer('alice');
  await a.evaluate(() => window.spike.focusEnd());
  await a.keyboard.type('Hello from Alice. ');
  console.log('alice after typing:', JSON.stringify(await T(a)));
  const b = await writer('bob');
  const seen = await until(async () => (await T(b))?.includes('Hello from Alice.'), 5000);
  console.log('D4 late joiner: seen in', seen, 'ms; bob text:', JSON.stringify(await T(b)), 'events:', JSON.stringify(await b.evaluate(() => window.spike.events)));

  // D1 input side, alone and offline: does typing 10 B put 10 B in bob's own editor?
  await b.evaluate(() => window.spike.offline()); await sleep(150);
  await b.evaluate(() => window.spike.focusEnd());
  const before1 = count(await T(b), 'B');
  await b.keyboard.type('BBBBBBBBBB', { delay: 15 });
  console.log('D1 offline alone: B added locally =', count(await T(b), 'B') - before1);
  await b.evaluate(() => window.spike.online());
  await until(async () => (await T(a)) === (await T(b)), 5000);

  // D2 online alone
  const before2 = count(await T(a), 'C');
  await b.evaluate(() => window.spike.focusEnd());
  await b.keyboard.type('CCCCCCCCCC', { delay: 15 }); await sleep(400);
  console.log('D2 online alone: C on alice =', count(await T(a), 'C') - before2, ', on bob =', count(await T(b), 'C') - before2);

  // D3 concurrent at the same spot, 5 trials, two letters per trial; count each writer's own screen right after typing too
  for (let i = 0; i < 5; i++) {
    const [x, y] = [String.fromCharCode(68 + 2 * i), String.fromCharCode(69 + 2 * i)]; // D/E, F/G, ...
    await a.evaluate(() => window.spike.focusEnd()); await b.evaluate(() => window.spike.focusEnd());
    const bx = count(await T(a), x), by = count(await T(a), y);
    await Promise.all([a.keyboard.type(x.repeat(10), { delay: 15 }), b.keyboard.type(y.repeat(10), { delay: 15 })]);
    const rightAfter = { aliceOwn: count(await T(a), x) - bx, bobOwn: count(await T(b), y) - by };
    await sleep(500);
    const ta = await T(a), tb = await T(b);
    console.log(`D3 trial ${i}: ${x}=${count(ta, x) - bx} ${y}=${count(ta, y) - by} converged=${ta === tb} rightAfter=${JSON.stringify(rightAfter)} tail=${JSON.stringify(ta.slice(-22))}`);
  }
  // D5 the same race, but the two writers type into DIFFERENT paragraphs
  await a.evaluate(() => window.spike.focusEnd()); await a.keyboard.press('Enter'); await a.keyboard.type('Para two.'); await sleep(300);
  await a.evaluate(() => window.spike.focusEnd()); await b.evaluate(() => window.spike.focusStart());
  const c0 = count(await T(a), 'X'), c1 = count(await T(a), 'Y');
  await Promise.all([a.keyboard.type('XXXXXXXXXX', { delay: 15 }), b.keyboard.type('YYYYYYYYYY', { delay: 15 })]);
  await sleep(500);
  console.log(`D5 different paragraphs: X=${count(await T(a), 'X') - c0} Y=${count(await T(a), 'Y') - c1}`);
} finally {
  await browser.close(); srv.send('stop');
}
