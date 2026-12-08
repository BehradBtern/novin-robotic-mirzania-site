import puppeteer from 'puppeteer-core';
import { delay, CHROME } from './lib.mjs';

const BASE = 'https://novin-robotic-mirzania-site.vercel.app/';
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, protocolTimeout: 120000, args: ['--no-first-run', '--disable-gpu-sandbox'] });

const read = (pg) => pg.evaluate(() => {
  const h2 = document.querySelector('.gallery__title');
  const g = document.getElementById('gallery');
  const layers = [...h2.querySelectorAll('.morph-line')].map((el) => {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return { txt: el.textContent.trim(), o: +(+cs.opacity).toFixed(3), f: cs.filter, y: +r.top.toFixed(1), w: +r.width.toFixed(1) };
  });
  const hint = g.querySelector('.gallery__hint').getBoundingClientRect();
  const stage = g.querySelector('.gallery__stage').getBoundingClientRect();
  return {
    gO: +(+getComputedStyle(g).opacity).toFixed(3),
    layers,
    hintTop: +hint.top.toFixed(1),
    stageTop: +stage.top.toFixed(1),
    h2label: h2.getAttribute('aria-label'),
    ariaHidden: layers.map((_, i) => h2.querySelectorAll('.morph-line')[i].getAttribute('aria-hidden')),
    overflow: document.documentElement.scrollWidth - window.innerWidth
  };
});

for (const p of [0.80, 0.845, 0.858, 0.90]) {
  const pg = await browser.newPage();
  await pg.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
  await pg.goto(BASE + '?qa=' + p, { waitUntil: 'networkidle2', timeout: 60000 });
  await delay(900);
  console.log('desktop p=' + p, JSON.stringify(await read(pg)));
  await pg.screenshot({ path: 'qa/evidence/live/live-morph-' + String(p).replace('.', '_') + '.png' });
  await pg.close();
}

const ph = await browser.newPage();
await ph.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
await ph.goto(BASE, { waitUntil: 'networkidle2', timeout: 60000 });
await delay(900);
console.log('phone 390', JSON.stringify(await ph.evaluate(() => ({
  cls: document.documentElement.className,
  hero: getComputedStyle(document.querySelector('.hero')).display,
  phonePage: getComputedStyle(document.getElementById('m-page')).display,
  h2visible: !!document.querySelector('#gallery .gallery__title') && getComputedStyle(document.getElementById('gallery')).display,
  overflow: document.documentElement.scrollWidth - window.innerWidth
}))));
await ph.screenshot({ path: 'qa/evidence/live/live-phone-390.png' });
await ph.close();

const rm = await browser.newPage();
await rm.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
await rm.setViewport({ width: 1440, height: 900 });
await rm.goto(BASE + '?qa=0.858', { waitUntil: 'networkidle2', timeout: 60000 });
await delay(900);
console.log('reduced p=0.858', JSON.stringify(await read(rm)));
await rm.screenshot({ path: 'qa/evidence/live/live-reduced-0_858.png' });
await rm.close();

await browser.close();
process.exit(0);
