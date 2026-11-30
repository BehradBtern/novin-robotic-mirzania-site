import puppeteer from "puppeteer-core";
import { CHROME } from "./lib.mjs";
const b = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"] });
for (const q of ["abc","-1","2","0.5"]) {
  const p = await b.newPage();
  const t = Date.now();
  try { await p.goto("http://localhost:8080/?qa=" + q, { waitUntil: "networkidle0", timeout: 30000 }); console.log(q, "ok", Date.now()-t, "ms"); }
  catch (e) { console.log(q, "TIMEOUT", Date.now()-t, "ms"); }
  await p.close();
}
await b.close();
