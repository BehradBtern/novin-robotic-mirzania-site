import puppeteer from 'puppeteer-core';
import { CHROME } from './lib.mjs';
const URL='https://novin-robotic-mirzania-site.vercel.app/';
const b=await puppeteer.launch({executablePath:CHROME,headless:'new',protocolTimeout:300000,args:['--no-first-run','--disable-gpu-sandbox','--enable-gpu','--use-angle=d3d11']});
const p=await b.newPage();
await p.setViewport({width:1440,height:900,deviceScaleFactor:1});
await p.goto(URL+'?qa=0.985',{waitUntil:'networkidle0',timeout:90000});
await p.waitForFunction('document.documentElement.dataset.ready === "true"',{timeout:30000}).catch(()=>{});
await new Promise(r=>setTimeout(r,1200));
const info=await p.evaluate(()=>{const el=document.getElementById('hero-builtby');const wd=el.querySelector('.builtby__word');const c=getComputedStyle(wd);const r=el.getBoundingClientRect();return {font:c.fontFamily.split(',')[0],weight:c.fontWeight,size:c.fontSize,op:getComputedStyle(el).opacity,w:Math.round(r.width),overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth};});
console.log('idle',JSON.stringify(info));
await p.screenshot({path:'qa/evidence/live-credit-idle.png'});
await p.mouse.move(info=>0,0).catch(()=>{});
const r=await p.evaluate(()=>{const el=document.getElementById('hero-builtby').getBoundingClientRect();return {x:el.x,y:el.y,w:el.width,h:el.height};});
await p.mouse.move(r.x+r.w*0.85,r.y+r.h/2);
await new Promise(r2=>setTimeout(r2,700));
const st=await p.evaluate(()=>{const c=document.querySelector('.builtby__trail');const ctx=c.getContext('2d');const d=ctx.getImageData(0,0,c.width,c.height).data;let lit=0;for(let i=3;i<d.length;i+=4)if(d[i]>0)lit++;return {lit,bx:c.dataset.bx};});
console.log('hover',JSON.stringify(st));
await p.screenshot({path:'qa/evidence/live-credit-hover.png'});
await p.close();
// perf, warm
async function run(){
 const q=await b.newPage();
 await q.setViewport({width:1440,height:900,deviceScaleFactor:1.5});
 await q.goto(URL,{waitUntil:'networkidle0',timeout:90000});
 await q.waitForFunction('document.documentElement.dataset.ready === "true"',{timeout:30000}).catch(()=>{});
 await new Promise(r2=>setTimeout(r2,1200));
 await q.evaluate(()=>window.scrollTo(0,40)); await new Promise(r2=>setTimeout(r2,300));
 for(let i=0;i<70;i++){await q.mouse.wheel({deltaY:45});await new Promise(r2=>setTimeout(r2,55));}
 await q.evaluate(()=>window.scrollTo(0,40)); await new Promise(r2=>setTimeout(r2,700));
 const res=q.evaluate(()=>new Promise(done=>{const g=[];let last=performance.now();const t0=last;(function f(now){g.push(now-last);last=now;if(now-t0<3000)requestAnimationFrame(f);else{const ds=g.slice(2).sort((a,b)=>a-b);const q2=x=>ds[Math.min(ds.length-1,Math.floor(ds.length*x))]||0;done({fps:+(g.length/3).toFixed(1),p95:+q2(.95).toFixed(2),max:+ds[ds.length-1].toFixed(1),o25:g.filter(x=>x>25).length});}})(t0);}));
 for(let i=0;i<54;i++){await q.mouse.wheel({deltaY:45});await new Promise(r2=>setTimeout(r2,55));}
 console.log('live warm',JSON.stringify(await res));
 await q.close();
}
await run(); await run();
await b.close();
