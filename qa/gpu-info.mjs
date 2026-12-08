import puppeteer from 'puppeteer-core';
import { CHROME } from './lib.mjs';
const b = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-first-run','--disable-gpu-sandbox'] });
const p = await b.newPage();
const gpu = await p.evaluate(() => {
  const c = document.createElement('canvas');
  const gl = c.getContext('webgl2');
  if (!gl) return 'no webgl2';
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
});
const hw = await p.evaluate(() => navigator.hardwareConcurrency);
console.log('renderer:', gpu, '| cores:', hw);
await b.close();
