import puppeteer from "puppeteer-core";
import { CHROME } from "./lib.mjs";
const b = await puppeteer.launch({ executablePath: CHROME, headless: true, args:["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"] });
const pg = await b.newPage(); await pg.setViewport({ width: 1440, height: 900 });
const woff = [];
pg.on("response", r => { if (r.url().includes(".woff2")) woff.push([r.status(), r.url().split("/").pop()]); });
await pg.goto("https://novin-robotic-mirzania-site.vercel.app/?qa=0.47", { waitUntil:"networkidle0", timeout: 60000 });
await pg.waitForFunction('document.documentElement.dataset.ready === "true"', { timeout: 25000 });
await new Promise(r => setTimeout(r, 1500));
const cdp = await pg.target().createCDPSession(); await cdp.send("DOM.enable"); await cdp.send("CSS.enable");
const { root } = await cdp.send("DOM.getDocument", { depth: -1 });
const ids = {};
for (const [k, sel] of [["side", ".hero__side-body"], ["gal", ".gallery__title"], ["foot", ".footer__blurb"]]) {
  const { nodeId } = await cdp.send("DOM.querySelector", { nodeId: root.nodeId, selector: sel });
  ids[k] = nodeId ? (await cdp.send("CSS.getPlatformFontsForNode", { nodeId })).fonts.map(f => f.familyName + "/" + f.postScriptName) : null;
}
const load = await pg.evaluate(async () => { await document.fonts.load("16px Inter"); await document.fonts.ready;
  return { inter: document.fonts.check("16px Inter"), families: [...document.fonts].map(f => f.family + ":" + f.status) }; });
console.log("PROD platform fonts", JSON.stringify(ids));
console.log("PROD inter", JSON.stringify(load), "woff", JSON.stringify(woff));
await pg.screenshot({ path: "C:/Users/USER/.openclaw-autoclaw/agents/auto-coder/workspace/.openclaw/tmp/shots/prod-sf-1440.png" });
await b.close();
