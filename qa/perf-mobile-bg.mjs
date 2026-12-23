// Phone background cost probe (v1.6.137): emulated iPhone viewport (390x844 @3x,
// DPR capped at 2 -> 780x1688 backing store), mobile UA, index.html. Each run
// launches a fresh browser, optionally throttles the CPU (CDP
// Emulation.setCPUThrottlingRate), then measures 3 s idle and 2.5 s scrolling:
//   - rAF cadence (rafFps, p95 frame gap, frames > 34 ms)
//   - background frames per second (window.__bgFrames)
//   - main-thread TaskDuration and ScriptDuration per second (CDP Performance)
// Modes: ascii (default page), flat (?bg=0, no plane), cpu (?bg=cpu, JavaScript
// fallback), gl (?bg=gl, original smooth WebGL shader).
//
// Usage: node qa/perf-mobile-bg.mjs [--modes ascii,flat,cpu,gl] [--throttles 1,4,8]
//                                   [--label after] [--out qa/evidence/mobile-bg/after.json]
//                                   [--url http://127.0.0.1:PORT/index.html]
import puppeteer from 'puppeteer-core';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { CHROME, ROOT, serve, delay } from './lib.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
function arg(name, dflt) {
  const i = process.argv.indexOf('--' + name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : dflt;
}
const PORT = Number(arg('port', 8137));
const modes = arg('modes', 'ascii,flat,cpu').split(',').map((s) => s.trim()).filter(Boolean);
const throttles = arg('throttles', '1,4,8').split(',').map(Number).filter((n) => n > 0);
const label = arg('label', 'run');
const outFile = arg('out', '');
const externalUrl = arg('url', '');
const UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';

let server = null;
const baseUrl = externalUrl || `http://127.0.0.1:${PORT}/index.html`;
if (!externalUrl) server = await serve(ROOT, PORT, { csp: false });

async function run(throttle, mode) {
  let browser = null;
  try {
    browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-first-run', '--disable-gpu-sandbox', '--window-size=390,844'] });
    const page = await browser.newPage();
    await page.emulate({ viewport: { width: 390, height: 844, deviceScaleFactor: 3, isMobile: true, hasTouch: true }, userAgent: UA });
    const client = await page.createCDPSession();
    await client.send('Performance.enable');
    if (throttle > 1) await client.send('Emulation.setCPUThrottlingRate', { rate: throttle });
    const q = mode === 'flat' ? '?bg=0' : mode === 'gl' ? '?bg=gl' : mode === 'cpu' ? '?bg=cpu' : '';
    const url = baseUrl + (externalUrl ? (baseUrl.includes('?') ? '&' : '?') + q.slice(1) : q);
    await page.goto(url, { waitUntil: 'networkidle2', timeout: 60000 });
    await page.waitForFunction('document.documentElement.dataset.ready === "true"', { timeout: 20000 }).catch(() => {});
    await delay(1200);
    const info = await page.evaluate(() => {
      const c = document.querySelector('#page-bg-m canvas, #page-bg canvas');
      let ctx = null;
      try { ctx = c ? (c.getContext('2d') ? '2d' : (c.getContext('webgl2') ? 'webgl2' : '?')) : null; } catch (e) {}
      return {
        mobile: document.documentElement.classList.contains('is-mobile'),
        ascii: window.__bgAscii ? { glyphs: window.__bgAscii.glyphs, cols: window.__bgAscii.cols, rows: window.__bgAscii.rows, mode: window.__bgAscii.mode || null } : null,
        ctx, frames: window.__bgFrames || 0,
        canvas: c ? { w: c.width, h: c.height, cw: c.clientWidth, ch: c.clientHeight } : null,
        dpr: window.devicePixelRatio
      };
    });
    const perf = async () => {
      const { metrics } = await client.send('Performance.getMetrics');
      const m = Object.fromEntries(metrics.map((x) => [x.name, x.value]));
      return { task: m.TaskDuration * 1000, script: m.ScriptDuration * 1000, layout: m.LayoutDuration * 1000 };
    };
    const frameStats = (g) => {
      const a = g.slice(2).sort((x, y) => x - y);
      const avg = a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
      return { rafFps: +(1000 / avg).toFixed(1), p95: +a[Math.floor(a.length * 0.95)].toFixed(1), long: a.filter((x) => x > 34).length, n: a.length };
    };
    const measure = async (ms) => {
      const p0 = await perf();
      const f0 = await page.evaluate(() => window.__bgFrames || 0);
      const r = await page.evaluate((ms) => new Promise((res) => {
        const g = []; let last = performance.now(); const t0 = last;
        function f(now) {
          g.push(now - last); last = now;
          if (now - t0 < ms) requestAnimationFrame(f); else {
            const a = g.slice(2).sort((x, y) => x - y);
            const avg = a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
            res({ rafFps: +(1000 / avg).toFixed(1), p95: +a[Math.floor(a.length * 0.95)].toFixed(1), long: a.filter((x) => x > 34).length, n: a.length });
          }
        }
        requestAnimationFrame(f);
      }), ms);
      const f1 = await page.evaluate(() => window.__bgFrames || 0);
      const p1 = await perf();
      const sec = ms / 1000;
      return { ...r, bgFps: +((f1 - f0) / sec).toFixed(1), taskMsPerSec: Math.round((p1.task - p0.task) / sec), scriptMsPerSec: Math.round((p1.script - p0.script) / sec) };
    };
    const idle = await measure(3000);
    await page.evaluate(() => window.scrollTo(0, 0));
    const p0 = await perf(); const f0 = await page.evaluate(() => window.__bgFrames || 0);
    const sc = await page.evaluate(() => new Promise((res) => {
      const g = []; let last = performance.now(); const t0 = last; let y = 0; let i = 0;
      function f(now) {
        g.push(now - last); last = now; y += 9; if (i++ % 3 === 0) window.scrollBy(0, 27);
        if (now - t0 < 2500) requestAnimationFrame(f); else {
          const a = g.slice(2).sort((x, y) => x - y);
          const avg = a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
          res({ rafFps: +(1000 / avg).toFixed(1), p95: +a[Math.floor(a.length * 0.95)].toFixed(1), long: a.filter((x) => x > 34).length, n: a.length, y });
        }
      }
      requestAnimationFrame(f);
    }));
    const f1 = await page.evaluate(() => window.__bgFrames || 0); const p1 = await perf();
    const scroll = { ...sc, bgFps: +((f1 - f0) / 2.5).toFixed(1), taskMsPerSec: Math.round((p1.task - p0.task) / 2.5), scriptMsPerSec: Math.round((p1.script - p0.script) / 2.5) };
    return { throttle, mode, info, idle, scroll };
  } catch (e) {
    return { throttle, mode, error: String((e && e.message) || e) };
  } finally { if (browser) await browser.close().catch(() => {}); }
}

const rows = [];
for (const mode of modes) {
  for (const t of throttles) {
    const r = await run(t, mode);
    rows.push(r);
    console.log(JSON.stringify(r));
  }
}
if (outFile) {
  const abs = path.isAbsolute(outFile) ? outFile : path.join(ROOT, outFile);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, JSON.stringify({ label, when: new Date().toISOString(), viewport: '390x844 @3x (dpr capped at 2)', ua: UA, url: baseUrl.replace(/127\.0\.0\.1:\d+/, 'local'), rows }, null, 1));
  console.log('WROTE ' + abs);
}
if (server) await new Promise((r) => server.close(r));
