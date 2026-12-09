import puppeteer from 'puppeteer-core';
import { serve, ROOT, PORT, CHROME, delay } from './lib.mjs';

const server = await serve(ROOT, PORT);
const b = await puppeteer.launch({
  executablePath: CHROME, headless: 'new', protocolTimeout: 300000,
  args: ['--no-first-run', '--disable-gpu-sandbox', '--enable-gpu', '--use-angle=d3d11']
});

async function shot(name, w, h, dpr, reduced) {
  const p = await b.newPage();
  if (reduced) await p.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  await p.setViewport({ width: w, height: h, deviceScaleFactor: dpr });
  await p.goto('http://localhost:' + PORT + '/?qa=' + (reduced ? '0.995' : '0.995'), { waitUntil: 'networkidle0', timeout: 60000 });
  await p.waitForFunction('document.documentElement.dataset.ready === "true"', { timeout: 30000 }).catch(() => {});
  await p.evaluate(() => document.fonts.ready);
  await delay(900);
  const info = await p.evaluate(() => {
    const pick = (id) => {
      const el = document.getElementById(id);
      if (!el) return null;
      const cs = getComputedStyle(el);
      const word = el.querySelector('.builtby__word');
      const visible = cs.display !== 'none' && cs.opacity !== '0';
      return {
        visible, fs: cs.fontSize, fam: cs.fontFamily.split(',')[0], color: cs.color,
        clipped: word ? word.scrollWidth > el.clientWidth + 1 : null,
        w: Math.round(el.getBoundingClientRect().width),
        text: word ? word.textContent : null
      };
    };
    return {
      hero: pick('hero-builtby'), footer: pick('footer-builtby'),
      docOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      fontsOk: document.fonts.check('1em "Hangout"')
    };
  });
  await p.screenshot({ path: `qa/evidence/${name}.png` });
  console.log(name, JSON.stringify(info));
  await p.close();
}

await shot('credit-hangout-phone-390', 390, 844, 3, false);
await shot('credit-hangout-phone-320', 320, 700, 2, false);
await shot('credit-hangout-reduced-1440', 1440, 900, 1, true);

await b.close();
server.close();
