// qa/mobile-check.mjs — phone edition regression checks.
// Verifies that phones get the static page, the real h1, reserved image boxes,
// a working gallery lightbox and the footer anchors; that 1024+ still boots
// the desktop choreography unchanged.
import puppeteer from 'puppeteer-core';
import { serve, evPath, writeJson, delay, ROOT, PORT, CHROME } from './lib.mjs';

const BASE = 'http://localhost:' + (PORT + 1) + '/';
const results = [];
function add(id, ok, detail) {
  results.push({ id, ok: !!ok, detail });
  console.log('[' + (ok ? 'PASS' : 'FAIL') + '] ' + id + ' — ' + JSON.stringify(detail));
}

let server = null;
let browser = null;
try {
  server = await serve(ROOT, PORT + 1);
  browser = await puppeteer.launch({ executablePath: CHROME, headless: true, protocolTimeout: 120000, args: ['--no-first-run', '--disable-gpu-sandbox'] });

  /* ---------------- phones ---------------- */
  const phones = [[320, 568], [360, 740], [390, 844], [430, 932], [844, 390], [768, 1024]];
  const phoneRows = [];
  for (const [w, h] of phones) {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await page.setViewport({ width: w, height: h, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
    await page.goto(BASE, { waitUntil: 'networkidle0', timeout: 60000 });
    await page.evaluate(() => document.fonts && document.fonts.ready);

    const top = await page.evaluate(() => {
      const q = (s) => document.querySelector(s);
      const cs = (s) => getComputedStyle(q(s));
      return {
        mobile: document.documentElement.dataset.mobile,
        h1: Array.from(document.querySelectorAll('h1')).filter((el) => el.offsetParent !== null).map((el) => el.textContent.trim()),
        heroDisplay: cs('.hero').display,
        pageDisplay: cs('.m-page').display,
        title: document.querySelector('.m-hero__title') && getComputedStyle(document.querySelector('.m-hero__title')).fontSize,
        kicker: q('#m-kicker').textContent.trim(),
        meta: q('#m-meta').textContent.trim(),
        sections: document.querySelectorAll('.m-section').length,
        medals: document.querySelectorAll('.m-medal').length,
        gallery: document.querySelectorAll('.m-shot').length,
        storyTitle: (q('#m-story-title').textContent || '').trim().length,
        storyLen: (q('#m-story-body').textContent || '').trim().length,
        competeLen: (q('#m-compete-body').textContent || '').trim().length,
        contactRows: document.querySelectorAll('.m-contact__row').length,
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth
      };
    });

    /* every image box is reserved even before the bytes arrive */
    const blocker = (r) => (r.resourceType() === 'image' && !/logo-mark\.svg/.test(r.url()) ? r.abort() : r.continue());
    await page.setRequestInterception(true);
    page.on('request', blocker);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.evaluate(() => document.fonts && document.fonts.ready);
    await delay(150);
    const boxes = await page.evaluate(() => {
      const rows = [];
      document.querySelectorAll('.m-medal__photo').forEach((img) => {
        const r = img.getBoundingClientRect();
        rows.push({ kind: 'medal', w: Math.round(r.width), h: Math.round(r.height), ratio: +(r.width / r.height).toFixed(3), reserved: r.height > 20 });
      });
      document.querySelectorAll('.m-shot').forEach((btn) => {
        const r = btn.getBoundingClientRect();
        rows.push({ kind: 'shot', w: Math.round(r.width), h: Math.round(r.height), ratio: +(r.width / r.height).toFixed(3), reserved: r.height > 20 });
      });
      return {
        rows,
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        bad: rows.filter((r) => !r.reserved || Math.abs(r.ratio - (r.kind === 'medal' ? 16 / 9 : 1)) > 0.06).length
      };
    });

    /* images actually arrive, and the lightbox opens/closes */
    page.off('request', blocker);
    await page.setRequestInterception(false);
    errors.length = 0; /* the intentional aborts above are not page errors */
    await page.reload({ waitUntil: 'networkidle0' });
    await page.evaluate(async () => {
      for (let y = 0; y < document.body.scrollHeight; y += window.innerHeight * 0.8) {
        window.scrollTo(0, y);
        await new Promise((r) => setTimeout(r, 60));
      }
      window.scrollTo(0, document.body.scrollHeight);
    });
    await delay(700);
    const imgs = await page.evaluate(() => {
      const all = Array.from(document.querySelectorAll('.m-page img')).filter((i) => !/logo-mark/.test(i.src));
      return { count: all.length, loaded: all.filter((i) => i.complete && i.naturalWidth > 0).length };
    });
    await page.evaluate(() => document.getElementById('m-gallery').scrollIntoView({ block: 'start' }));
    await delay(150);
    await page.click('.m-shot');
    await delay(300);
    const boxOpen = await page.evaluate(() => {
      const lb = document.getElementById('m-lightbox');
      return { open: !lb.hidden && lb.classList.contains('is-open'), src: !!lb.querySelector('img').getAttribute('src'), cap: (lb.querySelector('.m-lightbox__cap').textContent || '').length };
    });
    await page.keyboard.press('Escape');
    await delay(350);
    const boxClosed = await page.evaluate(() => document.getElementById('m-lightbox').hidden);

    /* footer anchors reach the phone sections */
    const anchors = [
      { label: 'Our story', target: 'm-story' },
      { label: 'Get in touch', target: 'm-contact' }
    ];
    const anchorTops = [];
    for (const a of anchors) {
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await delay(200);
      await page.evaluate((label) => {
        const link = Array.from(document.querySelectorAll('#footer-explore a')).find((x) => x.textContent.trim() === label);
        if (link) link.click();
      }, a.label);
      await delay(1500);
      anchorTops.push(await page.evaluate((id) => Math.round(document.getElementById(id).getBoundingClientRect().top), a.target));
    }
    const anchorTop = anchorTops[0];

    const row = { vp: w + 'x' + h, ...top, boxesBad: boxes.bad, images: imgs, boxOpen, boxClosed, anchorTops, errors };
    row.ok = top.mobile === '1' && top.h1.length === 1 && /^Novin Robotic Mirzania$/.test(top.h1[0]) &&
      top.heroDisplay === 'none' && top.pageDisplay === 'block' && top.sections === 5 && top.medals === 5 &&
      top.gallery === 8 && top.storyTitle > 10 && top.storyLen > 500 && top.competeLen > 300 &&
      top.contactRows === 4 && top.overflow <= 1 && boxes.bad === 0 && boxes.overflow <= 1 &&
      imgs.count === 23 && imgs.loaded === imgs.count && boxOpen.open && boxOpen.src && boxOpen.cap > 3 &&
      boxClosed && anchorTops.every((t) => t >= -2 && t <= Math.round(h * 0.15)) && errors.length === 0;
    phoneRows.push(row);
    await page.screenshot({ path: evPath('mobile', 'phone-' + w + 'x' + h + '.png'), fullPage: true });
    await page.evaluate(() => window.scrollTo(0, 0));
    await delay(250);
    await page.screenshot({ path: evPath('mobile', 'phone-' + w + 'x' + h + '-top.png') });
    await page.close();
  }
  writeJson(evPath('mobile', 'phones.json'), phoneRows);
  add('phones: static layout, one h1, 5 medals, 8 shots, 23 images', phoneRows.every((r) => r.ok), phoneRows);

  /* ---------------- phone reporting a desktop-width layout ---------------- */
  const pdm = await browser.newPage();
  await pdm.setUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1');
  await pdm.evaluateOnNewDocument(() => {
    Object.defineProperty(window.screen, 'width', { get: () => 390 });
    Object.defineProperty(window.screen, 'height', { get: () => 844 });
  });
  await pdm.setViewport({ width: 1200, height: 800, isMobile: true, hasTouch: true });
  await pdm.goto(BASE, { waitUntil: 'networkidle0' });
  const pdmData = await pdm.evaluate(() => ({
    mobile: document.documentElement.dataset.mobile,
    sheet: document.getElementById('m-styles').media,
    hero: getComputedStyle(document.querySelector('.hero')).display,
    page: getComputedStyle(document.getElementById('m-page')).display,
    h1: Array.from(document.querySelectorAll('h1')).filter((el) => el.offsetParent !== null).map((el) => el.textContent.trim()),
    medals: document.querySelectorAll('.m-medal').length,
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth
  }));
  await pdm.screenshot({ path: evPath('mobile', 'phone-desktop-mode.png') });
  await pdm.close();
  add('phone in desktop-site mode still gets the phone edition',
    pdmData.mobile === '1' && pdmData.sheet === 'all' && pdmData.hero === 'none' &&
    pdmData.page === 'block' && pdmData.h1.length === 1 && pdmData.medals === 5 && pdmData.overflow <= 1,
    pdmData);

  /* ---------------- desktop untouched ---------------- */
  const desktopRows = [];
  for (const [w, h, qa] of [[1440, 900, 0], [1440, 900, 0.5], [1920, 1080, 0.84], [1280, 800, 1]]) {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
    await page.goto(BASE + '?qa=' + qa, { waitUntil: 'networkidle0', timeout: 60000 });
    await page.evaluate(() => document.fonts && document.fonts.ready);
    await delay(300);
    const d = await page.evaluate(() => {
      const st = typeof window.__heroState === 'function' ? window.__heroState() : null;
      return {
        mobile: document.documentElement.dataset.mobile || '',
        h1: Array.from(document.querySelectorAll('h1')).filter((el) => el.offsetParent !== null).map((el) => el.textContent.trim()),
        mobilePage: getComputedStyle(document.getElementById('m-page')).display,
        heroDisplay: getComputedStyle(document.querySelector('.hero')).display,
        state: st ? { p: +st.p.toFixed(3), spin: +st.spin.toFixed(1), sF: +st.sF.toFixed(3) } : null,
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth
      };
    });
    const ok = d.mobile === '' && d.h1.length === 1 && /^Novin Robotic Mirzania$/.test(d.h1[0]) &&
      d.mobilePage === 'none' && d.heroDisplay === 'block' && d.overflow <= 1 && errors.length === 0;
    desktopRows.push({ vp: w + 'x' + h, qa, ...d, ok });
    await page.screenshot({ path: evPath('mobile', 'desktop-' + w + 'x' + h + '-q' + qa + '.png') });
    await page.close();
  }
  writeJson(evPath('mobile', 'desktop.json'), desktopRows);
  add('desktop: choreography still mounts, phone page hidden', desktopRows.every((r) => r.ok), desktopRows);

  /* ---------------- reduced motion on phone ---------------- */
  const rm = await browser.newPage();
  await rm.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  await rm.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await rm.goto(BASE, { waitUntil: 'networkidle0' });
  const rmData = await rm.evaluate(() => ({
    mobile: document.documentElement.dataset.mobile,
    title: document.getElementById('m-title').textContent.trim(),
    h1Visible: document.getElementById('m-title').offsetParent !== null,
    overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth
  }));
  await rm.screenshot({ path: evPath('mobile', 'phone-reduced-motion.png'), fullPage: true });
  await rm.close();
  add('reduced motion: phone page still complete', rmData.mobile === '1' && /Novin/.test(rmData.title) && rmData.h1Visible && rmData.overflow <= 1, rmData);
} catch (e) {
  add('harness', false, { error: e.stack || e.message });
} finally {
  if (browser) await browser.close();
  if (server) server.close();
}

const failed = results.filter((r) => !r.ok);
console.log('\n' + (failed.length ? failed.length + ' FAILED' : 'ALL PASSED') + ' (' + results.length + ' checks)');
process.exit(failed.length ? 1 : 0);
