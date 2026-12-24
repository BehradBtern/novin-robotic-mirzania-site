// perf-liquid-glass.mjs — frame-rate probe for the Liquid Glass course cards.
//
// Every variant runs in a FRESH browser process (a shared browser carries GPU
// cache state from one variant into the next and skews the result). For each
// variant we measure the rAF cadence while:
//   idle    — the cards are on screen, the ASCII backdrop animates (4 s)
//   scroll  — wheel scrolling down then up across the grid (2.5 s + 2.5 s)
//   pointer — the mouse sweeps across the grid, hovering cards (2.5 s)
// and report the renderer main-thread TaskDuration per second (CDP Performance).
//
// Usage:
//   node qa/perf-liquid-glass.mjs [--before <dir>] [--out <file>] [variant ...]
//   --before <dir>  also measure the same page from another checkout (the
//                   pre-fix build) as variant "before" — e.g. a git worktree of
//                   the previous commit:  git worktree add --detach qa/.tmp/lg-before HEAD~1
// Variants: before | current | no-filter | webkit-only   (default: before current)
import puppeteer from 'puppeteer-core';
import fs from 'node:fs';
import path from 'node:path';
import { CHROME, ROOT, serve, delay } from './lib.mjs';

const args = process.argv.slice(2);
let beforeDir = null, outFile = null; const only = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--before') beforeDir = path.resolve(args[++i]);
  else if (args[i] === '--out') outFile = args[++i];
  else only.push(args[i]);
}

/* Isolation variants applied on top of the current tree, to attribute cost:
   no-filter drops the backdrop-filter entirely (keeps the transparent fill),
   webkit-only replaces the backdrop-filter with the recipe's -webkit- line
   (blur 8px saturate 1.8 brightness 1.15 contrast 1.05, no SVG url()) so the
   cost of the url(#lg-filter) displacement stage can be read directly. */
const VARIANTS = {
  current: {},
  'no-filter': { css: '.card{backdrop-filter:none!important;-webkit-backdrop-filter:none!important}' },
  'webkit-only': { css: '.card{backdrop-filter:blur(8px) saturate(1.8) brightness(1.15) contrast(1.05)!important}' },
};

const PORT = 8111, PORT_BEFORE = 8112;
let server = null, serverBefore = null;
server = await serve(ROOT, PORT, { csp: false });
if (beforeDir) serverBefore = await serve(beforeDir, PORT_BEFORE, { csp: false });
const urlNow = `http://127.0.0.1:${PORT}/academy/courses.html`;
const urlBefore = `http://127.0.0.1:${PORT_BEFORE}/academy/courses.html`;

async function measure(name, url, def) {
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, protocolTimeout: 300000, args: ['--no-first-run', '--force-color-profile=srgb', '--window-size=1440,900'] });
  const out = { name, at: new Date().toISOString(), url };
  try {
    const page = await browser.newPage();
    await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
    await page.setBypassCSP(true);
    await page.goto(url, { waitUntil: 'networkidle2', timeout: 60000 });
    await page.waitForSelector('#grid .card', { timeout: 30000 });
    const renderer = await page.evaluate(() => {
      const c = document.createElement('canvas'); const gl = c.getContext('webgl2');
      if (!gl) return 'no webgl2';
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
    });
    out.renderer = renderer;
    await page.evaluate(() => { const s = document.createElement('style'); s.id = '__perf_css'; document.head.appendChild(s); });
    const client = await page.createCDPSession();
    await client.send('Performance.enable');
    await page.evaluate((css) => { document.getElementById('__perf_css').textContent = css || ''; }, def.css || '');
    await delay(900);
    const scrollTop = async () => { await page.evaluate(() => { const c = document.querySelectorAll('#grid .card')[0]; window.scrollTo(0, Math.round(c.getBoundingClientRect().top + scrollY - 60)); }); await delay(350); };
    const perf = async () => { const { metrics } = await client.send('Performance.getMetrics'); const m = Object.fromEntries(metrics.map((x) => [x.name, x.value])); return { task: m.TaskDuration * 1000 }; };
    const raf = (ms) => page.evaluate((ms) => new Promise((res) => { const g = []; let last = performance.now(); const t0 = last; function f(now) { g.push(now - last); last = now; if (now - t0 < ms) requestAnimationFrame(f); else { const a = g.slice(2).sort((x, y) => x - y); const avg = a.reduce((x, y) => x + y, 0) / Math.max(1, a.length); res({ fps: +(1000 / avg).toFixed(1), p50: +a[Math.floor(a.length * 0.5)].toFixed(1), p95: +a[Math.floor(a.length * 0.95)].toFixed(1), max: +a[a.length - 1].toFixed(1), over34: a.filter((x) => x > 34).length, n: a.length }); } } requestAnimationFrame(f); }), ms);
    const wheel = async (ms, dir) => { const p = raf(ms); const t0 = Date.now(); while (Date.now() - t0 < ms) { await client.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: 720, y: 500, deltaX: 0, deltaY: dir * 90 }); await delay(16); } return p; };
    // warm-up: a scroll pass so layers/caches are in steady state
    await scrollTop(); await wheel(700, 1); await wheel(700, -1); await scrollTop(); await delay(600);
    let p0 = await perf(); const idle = await raf(4000); let p1 = await perf();
    out.idle = { ...idle, task: Math.round((p1.task - p0.task) / 4) };
    await scrollTop();
    p0 = await perf(); const down = await wheel(2500, 1); const up = await wheel(2500, -1); p1 = await perf();
    out.scroll = { down, up, task: Math.round((p1.task - p0.task) / 5) };
    await scrollTop();
    const box = await page.evaluate(() => { const r = document.querySelector('#grid').getBoundingClientRect(); return { x: r.left, y: Math.max(80, r.top), w: r.width, h: Math.min(r.height, innerHeight - 100) }; });
    p0 = await perf(); const ptr = raf(2600);
    { const t0 = Date.now(); let i = 0; while (Date.now() - t0 < 2500) { const t = i / 90; await page.mouse.move(Math.round(box.x + box.w * (0.5 - 0.46 * Math.cos(t * 2.4))), Math.round(box.y + box.h * (0.15 + 0.55 * (0.5 - 0.5 * Math.cos(t * 3.1))))); await delay(16); i++; } }
    const pointer = await ptr; p1 = await perf();
    out.pointer = { ...pointer, task: Math.round((p1.task - p0.task) / 2.5) };
    await page.close();
  } catch (e) { out.error = String(e && e.stack || e); }
  finally { await browser.close(); }
  return out;
}

const want = only.length ? only : ['before', 'current'];
const results = [];
for (const name of want) {
  const def = name === 'before' ? {} : VARIANTS[name];
  if (!def || (name === 'before' && !beforeDir)) { console.log('skip', name); continue; }
  const r = await measure(name, name === 'before' ? urlBefore : urlNow, def);
  results.push(r);
  const f = (x) => x ? `${x.fps} fps p95 ${x.p95}ms >34ms ${x.over34}/${x.n}` : 'error';
  console.log(`${name.padEnd(10)} idle ${f(r.idle)} task ${r.idle ? r.idle.task : '-'}ms/s | scroll down ${f(r.scroll && r.scroll.down)} | up ${f(r.scroll && r.scroll.up)} | pointer ${f(r.pointer)}${r.error ? ' | ' + r.error.split('\n')[0] : ''}`);
}
if (outFile) {
  let chrome = '';
  try { const b = await puppeteer.launch({ executablePath: CHROME, headless: true }); chrome = await b.version(); await b.close(); } catch (e) {}
  fs.mkdirSync(path.dirname(path.resolve(outFile)), { recursive: true });
  fs.writeFileSync(outFile, JSON.stringify({ when: new Date().toISOString(), chrome, results }, null, 2));
  console.log('wrote', outFile);
}
await new Promise((r) => server.close(r));
if (serverBefore) await new Promise((r) => serverBefore.close(r));
