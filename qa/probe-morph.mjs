/* local probe for the gallery heading cross-morph: pins p, reads both layers,
   the slot box and the hint/carousel tops, and writes a screenshot per pin.
   Also re-checks the slot at 1280 and 1920 so a font-size change cannot make
   the two sentences different heights and shove the carousel. */
import puppeteer from 'puppeteer-core';
import { serve, openPage, delay, PORT, CHROME, ROOT, evPath } from './lib.mjs';

const PINS = [0.800, 0.842, 0.850, 0.858, 0.864, 0.870, 0.878, 0.885, 0.900];

const server = await serve(ROOT, PORT);
const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: true,
  protocolTimeout: 120000,
  args: ['--no-first-run', '--disable-gpu-sandbox']
});

const read = (pg) => pg.evaluate(() => {
  const h2 = document.querySelector('.gallery__title');
  const g = document.getElementById('gallery');
  const layer = (el) => {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return {
      txt: el.textContent.trim().slice(0, 26),
      o: +(+cs.opacity).toFixed(3),
      f: cs.filter,
      top: +r.top.toFixed(1),
      h: +r.height.toFixed(1)
    };
  };
  const layers = [...h2.querySelectorAll('.morph-line')].map(layer);
  const box = (el) => +el.getBoundingClientRect().top.toFixed(1);
  return {
    gO: +(+getComputedStyle(g).opacity).toFixed(3),
    layers,
    sum: +(layers.reduce((s, l) => s + l.o, 0)).toFixed(3),
    label: h2.getAttribute('aria-label'),
    hint: box(g.querySelector('.gallery__hint')),
    stage: box(g.querySelector('.gallery__stage')),
    slotH: +h2.getBoundingClientRect().height.toFixed(1),
    overflow: document.documentElement.scrollWidth - window.innerWidth
  };
});

for (const p of PINS) {
  const pg = await openPage(browser, { w: 1440, h: 900, qa: p });
  await delay(500);
  const d = await read(pg);
  await pg.screenshot({ path: evPath('probe', 'local-' + String(p).replace('.', '_') + '.png') });
  console.log(String(p) + ' ' + JSON.stringify(d));
  await pg.close();
}

for (const vp of [{ w: 1280, h: 800 }, { w: 1920, h: 1080 }]) {
  const out = {};
  for (const p of [0.864, 0.900]) {
    const pg = await openPage(browser, { w: vp.w, h: vp.h, qa: p });
    await delay(500);
    const d = await read(pg);
    out[p] = { hint: d.hint, stage: d.stage, slotH: d.slotH, sum: d.sum, overflow: d.overflow, layers: d.layers.map((l) => l.h) };
    await pg.screenshot({ path: evPath('probe', 'local-' + vp.w + '-' + String(p).replace('.', '_') + '.png') });
    await pg.close();
  }
  const stable = out[0.864].hint === out[0.9].hint && out[0.864].stage === out[0.9].stage &&
    out[0.864].slotH === out[0.9].slotH && out[0.864].overflow <= 1;
  console.log(vp.w + 'x' + vp.h + ' stable=' + stable + ' ' + JSON.stringify(out));
}

const rm = await openPage(browser, { w: 1440, h: 900, qa: 0.864, reduced: true });
await delay(500);
console.log('reduced 0.864 ' + JSON.stringify(await read(rm)));
await rm.screenshot({ path: evPath('probe', 'local-reduced-0_864.png') });
await rm.close();

await browser.close();
server.close();
process.exit(0);
