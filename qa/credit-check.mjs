import puppeteer from 'puppeteer-core';
import { CHROME } from './lib.mjs';
const URL='https://novin-robotic-mirzania-site.vercel.app/';
const b=await puppeteer.launch({executablePath:CHROME,headless:'new',protocolTimeout:300000,args:['--no-first-run','--disable-gpu-sandbox','--enable-gpu','--use-angle=d3d11']});
const p=await b.newPage();
await p.setViewport({width:1440,height:900,deviceScaleFactor:1});
await p.goto(URL,{waitUntil:'networkidle0',timeout:90000});
await p.waitForFunction('document.documentElement.dataset.ready === "true"',{timeout:30000}).catch(()=>{});
await new Promise(r=>setTimeout(r,1200));
const rect=await p.evaluate(()=>{const st=window.__heroState();window.scrollTo(0,st.heroTop+st.travel*0.975);return null;});
await new Promise(r=>setTimeout(r,900));
const rr=await p.evaluate(()=>{const c=document.querySelector('.hero__builtby');const r=c.getBoundingClientRect();return {x:Math.round(r.x),y:Math.round(r.y),w:Math.round(r.width),h:Math.round(r.height),op:getComputedStyle(c).opacity};});
console.log('credit',JSON.stringify(rr));
await p.mouse.move(rr.x+rr.w*0.3, rr.y+rr.h/2);
await new Promise(r=>setTimeout(r,700));
await p.screenshot({path:'qa/evidence/credit-fix-1440.png', clip:{x:Math.max(0,rr.x-120),y:Math.max(0,rr.y-40),width:Math.min(1440,rr.w+240),height:rr.h+80}});
console.log('shot written');
// reduced motion blank check
const rm=await b.newPage();
await rm.setViewport({width:1440,height:900,deviceScaleFactor:1});
await rm.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);
await rm.goto(URL,{waitUntil:'networkidle0',timeout:90000});
await new Promise(r=>setTimeout(r,900));
const rmv=await rm.evaluate(()=>{const st=window.__heroState();window.scrollTo(0,st.heroTop+st.travel*0.975);const c=document.querySelector('.builtby__trail');const ctx=c&&c.getContext('2d');let lit=0;if(ctx){const d=ctx.getImageData(0,0,c.width,c.height).data;for(let i=3;i<d.length;i+=4)if(d[i]>0)lit++;}return {hasTrail:!!c,display:c?getComputedStyle(c).display:null,lit};});
console.log('reduced',JSON.stringify(rmv));
// canvas draw at rest under normal motion: how many echoes? measure alpha bands
await b.close();
