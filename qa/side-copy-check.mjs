import puppeteer from "puppeteer-core";
import { CHROME } from "./lib.mjs";
const b = await puppeteer.launch({ executablePath: CHROME, headless: true, args:["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"] });
for (const [w,h] of [[1440,900],[1280,800],[1920,1080]]) {
  const p = await b.newPage();
  await p.setViewport({ width: w, height: h });
  await p.goto("http://localhost:8080/?qa=0.47", { waitUntil:"networkidle0", timeout: 45000 });
  await p.waitForFunction('document.documentElement.dataset.ready === "true"', { timeout: 20000 });
  await new Promise(r => setTimeout(r, 1400));
  const m = await p.evaluate(() => {
    const out = {};
    for (const id of ["hero-side-left","hero-side-right"]) {
      const el = document.getElementById(id); if (!el) { out[id] = null; continue; }
      const r = el.getBoundingClientRect(); const cs = getComputedStyle(el);
      out[id] = { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height),
                  bottom: Math.round(r.bottom), vh: innerHeight, overflowY: el.scrollHeight - el.clientHeight,
                  opacity: cs.opacity, words: (el.textContent || "").trim().split(/\s+/).length };
    }
    out.docW = document.documentElement.scrollWidth; out.vw = innerWidth;
    return out;
  });
  console.log(w+"x"+h, JSON.stringify(m));
  await p.screenshot({ path: "qa/evidence/serve-"+w+".png" });
  await p.close();
}
await b.close();
