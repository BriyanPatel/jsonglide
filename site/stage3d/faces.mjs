// Takes real card faces and real app pictures. Invented data only (src/sample.js).
import {chromium} from '../../tests/e2e/node_modules/@playwright/test/index.mjs';
import {makeLights} from '../src/sample.js';
import {nextYear,withSlips} from '../scripts/app-samples.mjs';
import fs from 'node:fs';
const D=import.meta.dirname, only=process.argv[2];
const b=await chromium.launch({args:['--use-angle=metal','--enable-gpu']});
const mono=fs.readFileSync(D+'/../src/fonts/mono-latin.woff2').toString('base64'), ext=fs.readFileSync(D+'/../src/fonts/mono-latin-ext.woff2').toString('base64');
const font=`@font-face{font-family:"Spline Sans Mono";src:url(data:font/woff2;base64,${mono});font-weight:300 700}@font-face{font-family:"Spline Sans Mono";src:url(data:font/woff2;base64,${ext});font-weight:300 700;unicode-range:U+100-2FF}`;
const pick={root:0,seas:1,biscay:2,hero:64,pos:65,keep:68,back:69,low:58,near:62,small:63};
const meta={};
for(const theme of ['light','dark']){
 const svg=fs.readFileSync(`${D}/map-${theme}.svg`,'utf8'),style=svg.match(/<style>(.*?)<\/style>/s)[1],g=svg.match(/<g>.*?<\/g>/gs);
 const body=svg.slice(svg.indexOf('</style>')+8,svg.lastIndexOf('</svg>'));
 const shot=async(x,y,w,h,k,inner,file)=>{
  const p=await b.newPage({viewport:{width:Math.ceil(w),height:Math.ceil(h)},deviceScaleFactor:k});
  await p.setContent(`<style>*{margin:0}body{overflow:hidden}svg{display:block}${font}${style}</style><svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${x} ${y} ${w} ${h}">${inner}</svg>`);
  await p.evaluate(()=>document.fonts.load('600 12px "Spline Sans Mono"').then(()=>document.fonts.ready));await p.waitForTimeout(200);
  await p.screenshot({path:file});await p.close();
 };
 if(!only||only==='cards')for(const [name,i] of Object.entries(pick)){
  let s=g[i];const [,x,y,w,h]=s.match(/x="([-\d.]+)" y="([-\d.]+)" width="([\d.]+)" height="([\d.]+)"/).map(Number);
  s=s.replace(/<rect class="c"[^>]*>/,m=>`<rect style="stroke:none" class="c" x="${x-2}" y="${y-2}" width="${w+4}" height="${h+4}"/>`);
  meta[name]={w,h};
  await shot(x,y,w,h,name==='near'?4:6,s,`${D}/tex/${name}-${theme}.png`);
 }
 if(!only||only==='map')await shot(0,0,4655,3574,.35,body,`${D}/tex/overview-${theme}.png`);
 if(only==='tile'){const [x,y,w,h]=process.argv.slice(3).map(Number);await shot(x,y,w,h,1.75,body,`${D}/tex/tile-${theme}.png`);}
 if(only==='app'){
  const open=async(name,text)=>{const p=await b.newPage({viewport:{width:1180,height:740},deviceScaleFactor:2.5,colorScheme:theme});p.setDefaultTimeout(20000);
   await p.goto(new URL('../../dist/index.html', import.meta.url).href);await p.waitForSelector('body[data-ready=yes]');
   await p.setInputFiles('#file',{name,mimeType:'text/plain',buffer:Buffer.from(text)});await p.waitForSelector('body[data-state=map]');await p.waitForTimeout(700);
   await p.evaluate(()=>{const s=document.getElementById('said');if(/^Read in/.test(s.textContent))s.textContent=''});return p};
  const tool=async(p,t)=>{await p.click('#tools');await p.locator('#tools-menu').getByRole('menuitem',{name:t}).click();await p.locator('#tool-title',{hasText:t}).waitFor();await p.waitForTimeout(500)};
  let p=await open('lights-2026.json',makeLights());await tool(p,'Compare two files');
  const c=p.waitForEvent('filechooser');await p.locator('#tool').getByRole('button',{name:'Choose the second file'}).click();
  await(await c).setFiles({name:'lights-2027.json',mimeType:'text/plain',buffer:Buffer.from(nextYear())});
  await p.locator('.cmp-kinds').filter({hasText:'271'}).first().waitFor();
  await p.focus('#map');for(const k of ['n','n']){await p.keyboard.press(k);await p.waitForTimeout(300)}
  await p.waitForTimeout(1800);await p.evaluate(()=>document.activeElement?.blur());await p.waitForTimeout(400);await p.screenshot({path:`${D}/tex/diff-near-${theme}.png`});
  await p.focus('#map');await p.keyboard.press('f');await p.waitForTimeout(1600);await p.evaluate(()=>document.activeElement?.blur());await p.waitForTimeout(400);
  await p.screenshot({path:`${D}/tex/compare-${theme}.png`});await p.close();
  p=await open('lights.json',withSlips());await tool(p,'Check the data');
  const spot=p.locator('#tool').getByRole('button',{name:'$.seas.azores.lights[502].heigth'});await spot.click();await p.waitForTimeout(2000);await p.evaluate(()=>document.activeElement?.blur());await p.waitForTimeout(400);
  await p.screenshot({path:`${D}/tex/check-${theme}.png`});await p.close();
 }
}
await b.close();
if(Object.keys(meta).length)fs.writeFileSync(D+'/tex/faces.json',JSON.stringify(meta));
