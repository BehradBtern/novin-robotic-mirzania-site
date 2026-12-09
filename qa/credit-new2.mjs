import puppeteer from 'puppeteer-core';
import { CHROME } from './lib.mjs';
const b=await puppeteer.launch({executablePath:CHROME,headless:'new',protocolTimeout:300000,args:['--no-first-run','--disable-gpu-sandbox','--enable-gpu','--use-angle=d3d11']});
// phone
const p=await b.newPage();
await p.setViewport({width:390,height:844,deviceScaleFactor:2,isMobile:true,hasTouch:true});
await p.setUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1');
await p.goto('http://localhost:8123/',{waitUntil:'networkidle0',timeout:60000});
await new Promise(r=>setTimeout(r,900));
const ph=await p.evaluate(()=>{const el=document.getElementById('footer-builtby');const wd=el.querySelector('.builtby__word');const c=getComputedStyle(wd);el.scrollIntoView({block:'center'});return {text:wd.textContent,font:c.fontFamily.split(',')[0],weight:c.fontWeight,size:c.fontSize,overflow:document.documentElement.scrollWidth-document.documentElement.clientWidth};});
console.log('phone',JSON.stringify(ph));
await new Promise(r=>setTimeout(r,400));
const box=await p.evaluate(()=>{const r=document.getElementById('footer-builtby').getBoundingClientRect();return {x:Math.round(r.x),y:Math.round(r.y),w:Math.round(r.width),h:Math.round(r.height),sy:Math.round(window.scrollY)};});
await p.screenshot({path:'qa/evidence/credit-new-phone.png',clip:{x:0,y:Math.max(0,box.y-24),width:390,height:box.h+48}});
await p.close();
// reduced motion desktop
const rm=await b.newPage();
await rm.setViewport({width:1440,height:900,deviceScaleFactor:1});
await rm.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);
await rm.goto('http://localhost:8123/',{waitUntil:'networkidle0',timeout:60000});
await new Promise(r=>setTimeout(r,800));
const rmv=await rm.evaluate(()=>{const el=document.getElementById('hero-builtby');const wd=el.querySelector('.builtby__word');const c=getComputedStyle(wd);return {font:c.fontFamily.split(',')[0],weight:c.fontWeight,size:c.fontSize,trailHidden:getComputedStyle(el.querySelector('.builtby__copies')).display,visible:getComputedStyle(el).opacity,text:wd.textContent};});
console.log('reduced',JSON.stringify(rmv));
await b.close();
