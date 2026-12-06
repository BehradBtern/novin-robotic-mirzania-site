import puppeteer from "puppeteer-core";
import { CHROME } from "./lib.mjs";
const out = "C:/Users/USER/.openclaw-autoclaw/agents/auto-coder/workspace/.openclaw/tmp/shots/";
const b = await puppeteer.launch({ executablePath: CHROME, headless: true, args:["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"] });
for (const [name, q] of [["side","0.47"],["gal","0.86"]]) {
  const pg = await b.newPage(); await pg.setViewport({ width: 1440, height: 900 });
  await pg.goto("http://localhost:8080/?qa="+q, { waitUntil:"networkidle0", timeout: 60000 });
  await pg.waitForFunction('document.documentElement.dataset.ready === "true"', { timeout: 25000 });
  await new Promise(r => setTimeout(r, 1400));
  await pg.screenshot({ path: out + "lb-" + name + "-1440.png" });
  await pg.close();
}
await b.close();
