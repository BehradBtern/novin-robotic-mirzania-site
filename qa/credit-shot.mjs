import puppeteer from 'puppeteer-core';
import { CHROME } from './lib.mjs';
const URL='https://novin-robotic-mirzania-site.vercel.app/';
const b=await puppeteer.launch({executablePath:CHROME,headless:'new',protocolTimeout:300000,args:['--no-first-run','--disable-gpu-sandbox','--enable-gpu','--use-angle=d3d11']});
const p=await b.newPage();
await p.setViewport({width:1440,height:900,deviceScaleFactor:2});
await p.goto(URL,{waitUntil:'networkidle0',timeout:90000});
await p.waitForFunction('document.documentElement.dataset.ready === "true"',{timeout:30000}).catch(()=>{});
await new Promise(r=>setTimeout(r,1200));
await p.evaluate(()=>{const st=window.__heroState();window.scrollTo(0,st.heroTop+st.travel*1.0);});
await new Promise(r=>setTimeout(r,1000));
const rr=await p.evaluate(()=>{const c=document.querySelector('.hero__builtby');const r=c.getBoundingClientRect();return {x:Math.round(r.x),y:Math.round(r.y),w:Math.round(r.width),h:Math.round(r.height),op:getComputedStyle(c).opacity};});
console.log('credit',JSON.stringify(rr));
// sweep the pointer across the word so the trail is visible, then settle on the left
for(let i=0;i<12;i++){await p.mouse.move(rr.x+rr.w*(0.2+0.05*i), rr.y+rr.h/2);await new Promise(r=>setTimeout(r,40));}
await new Promise(r=>setTimeout(r,300));
await p.screenshot({path:'qa/evidence/credit-fix-hover-1440.png', clip:{x:Math.max(0,rr.x-140),y:Math.max(0,rr.y-50),width:Math.min(1440,rr.w+280),height:rr.h+100}});
const state=await p.evaluate(()=>{const c=document.querySelector('.builtby__trail');const ctx=c.getContext('2d');let lit=0;const d=ctx.getImageData(0,0,c.width,c.height).data;for(let i=3;i<d.length;i+=4)if(d[i]>0)lit++;return {lit,w:c.width,h:c.height};});
console.log('trail',JSON.stringify(state));
await b.close();
