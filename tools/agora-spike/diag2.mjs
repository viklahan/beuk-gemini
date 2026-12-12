// Lead: a writer's keystrokes are dropped in their OWN editor when they land while remote updates hit the same paragraph.
// Vary one axis at a time: fresh vs warmed writer; remote typing same paragraph vs other paragraph vs none; focus by command vs click.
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
let n = 0;
async function writer() {
  const ctx = await browser.newContext(); const page = await ctx.newPage();
  await page.goto(`${BASE}/login?user=${n++ % 2 ? 'bob' : 'carol'}&hold=${HOLD}`);
  await until(() => page.evaluate(() => window.spike?.ready()), 8000);
  return { ctx, page };
}
const T = (p) => p.evaluate(() => window.spike.text());
const rows = [];
try {
  const a = (await writer()).page;
  await a.evaluate(() => window.spike.focusEnd());
  await a.keyboard.type('First paragraph. ');
  await a.keyboard.press('Enter');
  await a.keyboard.type('Second paragraph. ');
  await sleep(300);

  // remote: alice types into paragraph `which` ('end' = same paragraph the tester types at, 'start' = the other one, 'none')
  async function trial(label, { fresh, remote, focus }, letter) {
    const w = fresh ? await writer() : trial.warm ?? (trial.warm = await writer());
    const p = w.page;
    if (remote === 'end') await a.evaluate(() => window.spike.focusEnd());
    if (remote === 'start') await a.evaluate(() => window.spike.focusStart());
    if (focus === 'click') { const box = await p.locator('#ed .ProseMirror p').last().boundingBox(); await p.mouse.click(box.x + box.width - 2, box.y + box.height / 2); await p.evaluate(() => window.spike.focusEnd()); }
    else await p.evaluate(() => window.spike.focusEnd());
    const b0 = count(await T(p), letter);
    const jobs = [p.keyboard.type(letter.repeat(10), { delay: 15 })];
    if (remote !== 'none') jobs.push(a.keyboard.type('a'.repeat(12), { delay: 12 }));
    await Promise.all(jobs);
    const own = count(await T(p), letter) - b0;
    await sleep(400);
    const conv = (await T(p)) === (await T(a));
    rows.push({ label, letter, own, conv });
    console.log(`${label.padEnd(34)} ${letter}: own screen got ${own}/10, converged=${conv}`);
    if (fresh) await w.ctx.close();
  }
  const L = 'BCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');
  let i = 0;
  for (let r = 0; r < 3; r++) await trial('fresh, remote same para, cmd focus', { fresh: true, remote: 'end', focus: 'cmd' }, L[i++]);
  for (let r = 0; r < 3; r++) await trial('fresh, remote other para, cmd', { fresh: true, remote: 'start', focus: 'cmd' }, L[i++]);
  for (let r = 0; r < 3; r++) await trial('fresh, no remote, cmd', { fresh: true, remote: 'none', focus: 'cmd' }, L[i++]);
  for (let r = 0; r < 3; r++) await trial('fresh, remote same para, click', { fresh: true, remote: 'end', focus: 'click' }, L[i++]);
  for (let r = 0; r < 3; r++) await trial('warm, remote same para, cmd', { fresh: false, remote: 'end', focus: 'cmd' }, L[i++]);
} finally {
  await browser.close(); srv.send('stop');
  fs.writeFileSync(path.join(here, `diag2-hold${HOLD}.json`), JSON.stringify(rows, null, 2));
}
