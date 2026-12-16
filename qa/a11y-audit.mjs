// qa/a11y-audit.mjs - accessibility audit probe (contrast, names, landmarks,
// focus order, target size) run against the local production mirror.
import puppeteer from 'puppeteer-core';
import { serve, delay, writeJson, evPath, CHROME, PORT, ROOT } from './lib.mjs';

const VIEWPORTS = [
  { name: 'desktop-1440', width: 1440, height: 900 },
  { name: 'phone-390', width: 390, height: 844 }
];

const server = await serve(ROOT, PORT);
const browser = await puppeteer.launch({
  executablePath: CHROME,
  headless: 'new',
  protocolTimeout: 300000,
  args: ['--no-first-run', '--hide-scrollbars']
});

const report = {};

for (const vp of VIEWPORTS) {
  const page = await browser.newPage();
  await page.setViewport({ width: vp.width, height: vp.height, deviceScaleFactor: 1 });
  await page.goto('http://localhost:' + PORT + '/', { waitUntil: 'networkidle0', timeout: 90000 });
  await page.waitForFunction('document.documentElement.dataset.ready === "true"', { timeout: 30000 }).catch(() => {});
  await delay(1400);

  report[vp.name] = await page.evaluate(() => {
    const parse = (c) => {
      const m = (c || '').match(/[\d.]+/g);
      if (!m) return null;
      const n = m.map(Number);
      return { rgb: n.slice(0, 3), a: n.length > 3 ? n[3] : 1 };
    };
    const lum = ([r, g, b]) => {
      const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const ratio = (a, b) => {
      const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
      return Math.round(((x + 0.05) / (y + 0.05)) * 100) / 100;
    };
    const blend = (fg, bg) => fg.rgb.map((v, i) => Math.round(v * fg.a + bg[i] * (1 - fg.a)));

    const css = (el) => getComputedStyle(el);
    const bodyBg = parse(css(document.body).backgroundColor) || { rgb: [23, 25, 27], a: 1 };
    const baseBg = bodyBg.a === 1 ? bodyBg.rgb : [23, 25, 27];

    function bgOf(el) {
      let node = el;
      let stack = [];
      while (node && node !== document.documentElement) {
        const c = parse(css(node).backgroundColor);
        if (c && c.a > 0) {
          stack.push(c);
          if (c.a === 1) break;
        }
        node = node.parentElement;
      }
      let bg = baseBg;
      for (let i = stack.length - 1; i >= 0; i--) bg = blend(stack[i], bg);
      return bg;
    }

    const hiddenByAncestor = (el) => {
      let n = el;
      while (n) {
        const s = css(n);
        if (s.display === 'none' || s.visibility === 'hidden' || s.opacity === '0') return true;
        n = n.parentElement;
      }
      return false;
    };

    const textEls = [...document.querySelectorAll('body *')].filter((el) => {
      if (['SCRIPT', 'STYLE', 'NOSCRIPT', 'svg', 'SVG'].includes(el.tagName)) return false;
      if (hiddenByAncestor(el)) return false;
      const direct = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim().length > 1);
      return direct;
    });

    const contrast = [];
    for (const el of textEls) {
      const s = css(el);
      const fs = parseFloat(s.fontSize);
      const fw = parseInt(s.fontWeight, 10) || 400;
      const fg = parse(s.color);
      if (!fg) continue;
      const alpha = fg.a * (parseFloat(s.opacity) || 1);
      const fgc = alpha < 1 ? blend({ rgb: fg.rgb, a: alpha }, bgOf(el)) : fg.rgb;
      const r = ratio(fgc, bgOf(el));
      const large = fs >= 24 || (fs >= 18.66 && fw >= 700);
      const need = large ? 3 : 4.5;
      if (r < need) {
        contrast.push({
          text: el.textContent.trim().slice(0, 60),
          sel: el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).join('.') : el.tagName,
          size: Math.round(fs * 10) / 10,
          weight: fw,
          ratio: r,
          need,
          color: s.color
        });
      }
    }

    const nameOf = (el) => {
      const lb = el.getAttribute('aria-labelledby');
      if (lb) {
        const t = lb.split(/\s+/).map((id) => (document.getElementById(id) || {}).textContent || '').join(' ').trim();
        if (t) return t;
      }
      if (el.getAttribute('aria-label')) return el.getAttribute('aria-label').trim();
      const alt = el.getAttribute('alt');
      if (alt && alt.trim()) return alt.trim();
      const txt = (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
      if (txt) return txt;
      if (el.getAttribute('title')) return el.getAttribute('title').trim();
      return '';
    };

    const focusables = [];
    for (const el of document.querySelectorAll('a[href], button, [tabindex], input, select, textarea, area[href], summary')) {
      if (el.tabIndex < 0) continue;
      if (hiddenByAncestor(el)) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width < 1 || rect.height < 1) continue;
      focusables.push({
        tag: el.tagName.toLowerCase(),
        name: nameOf(el).slice(0, 60),
        w: Math.round(rect.width),
        h: Math.round(rect.height),
        ariaHidden: !!el.closest('[aria-hidden="true"]')
      });
    }

    const landmarks = [...document.querySelectorAll('main, [role="main"], nav, aside, header, footer, section[aria-label], section[aria-labelledby], [role="region"], [role="dialog"]')]
      .filter((el) => !hiddenByAncestor(el))
      .map((el) => ({
        tag: el.tagName.toLowerCase(),
        role: el.getAttribute('role') || (el.tagName === 'SECTION' ? 'region' : el.tagName.toLowerCase()),
        name: nameOf(el).slice(0, 60)
      }));

    const headings = [...document.querySelectorAll('h1,h2,h3,h4,h5,h6')]
      .filter((el) => !hiddenByAncestor(el))
      .map((el) => ({ level: Number(el.tagName[1]), text: (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 60) }));

    const imgs = [...document.images].filter((im) => !im.hasAttribute('alt')).map((im) => im.currentSrc || im.src);

    const ids = {};
    const dupIds = [];
    for (const el of document.querySelectorAll('[id]')) {
      if (ids[el.id]) dupIds.push(el.id);
      ids[el.id] = 1;
    }

    const small = focusables.filter((f) => f.w < 24 || f.h < 24).map((f) => ({ name: f.name, w: f.w, h: f.h }));

    return {
      lang: document.documentElement.lang,
      title: document.title,
      contrast,
      focusables,
      small,
      noName: focusables.filter((f) => !f.name),
      hiddenButFocusable: focusables.filter((f) => f.ariaHidden),
      landmarks,
      headings,
      imgsNoAlt: imgs,
      dupIds,
      viewportOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth
    };
  });

  await page.close();
}

await browser.close();
await new Promise((r) => server.close(r));

writeJson(evPath('a11y', 'report.json'), report);

for (const [name, r] of Object.entries(report)) {
  console.log('\n== ' + name + ' ==');
  console.log('lang=' + r.lang + '  title=' + r.title);
  console.log('contrast failures: ' + r.contrast.length);
  for (const c of r.contrast) console.log('  ' + c.ratio + ' < ' + c.need + '  ' + c.size + 'px/' + c.weight + '  ' + c.sel + '  "' + c.text + '"');
  console.log('focusables: ' + r.focusables.length + '   unnamed: ' + r.noName.length + '   aria-hidden but focusable: ' + r.hiddenButFocusable.length + '   small targets: ' + r.small.length);
  if (r.noName.length) console.log('  unnamed: ' + JSON.stringify(r.noName));
  if (r.small.length) console.log('  small: ' + JSON.stringify(r.small.slice(0, 8)));
  console.log('landmarks: ' + r.landmarks.map((l) => l.role + (l.name ? '[' + l.name + ']' : '')).join(', '));
  console.log('headings: ' + r.headings.map((h) => 'h' + h.level + ':' + h.text).join(' | '));
  console.log('imgs no alt: ' + r.imgsNoAlt.length + '   dup ids: ' + JSON.stringify(r.dupIds) + '   overflow: ' + r.viewportOverflow);
}
