// Packs real card faces (the app's own SVG export of the invented register, src/sample.js) into two pictures for the stage.
import {chromium} from '../../tests/e2e/node_modules/@playwright/test/index.mjs';
import fs from 'node:fs'; import {execFileSync} from 'node:child_process';
fs.mkdirSync(import.meta.dirname+'/out',{recursive:true});
const D=import.meta.dirname, out=D+'/../src/stage/pic';
const f64=n=>fs.readFileSync(`${D}/../src/fonts/${n}.woff2`).toString('base64');
const font=`@font-face{font-family:"Spline Sans Mono";src:url(data:font/woff2;base64,${f64('mono-latin')});font-weight:300 700}@font-face{font-family:"Spline Sans Mono";src:url(data:font/woff2;base64,${f64('mono-latin-ext')});font-weight:300 700;unicode-range:U+100-2FF}`;
const near=[[64,4],[4,3],[69,3],[0,3.6],[68,3.4],[65,3.6],[67,3.4],[1,3.6],[2,3.4],[66,3.4]];
const land=[];for(let i=4;i<=63;i++)land.push([i,2]);
const b=await chromium.launch({args:['--use-angle=metal','--enable-gpu']});
const result={};
const pack=(items,W)=>{ // shelves
 const s=[...items].sort((p,q)=>q.H-p.H);let x=0,y=0,row=0;
 for(const i of s){if(x+i.W>W){x=0;y+=row;row=0}i.X=x;i.Y=y;x+=i.W+8;row=Math.max(row,i.H+8)}
 return y+row};
for(const theme of ['light','dark']){
 const svg=fs.readFileSync(`${D}/map-${theme}.svg`,'utf8'),style=svg.match(/<style>(.*?)<\/style>/s)[1],g=svg.match(/<g>.*?<\/g>/gs);
 const face=style.match(/\.c\{fill:(#\w+)/)[1];
 for(const [name,set,W] of [['near',near,2400],['land',land,2560]]){
  const items=set.map(([i,k])=>{const [,x,y,w,h]=g[i].match(/x="([-\d.]+)" y="([-\d.]+)" width="([\d.]+)" height="([\d.]+)"/).map(Number);const m=name==='near'?7:0;
   return {i,x:x-m,y:y-m*.6,w:w+2*m,h:h+m*1.4,W:Math.round((w+2*m)*k),H:Math.round((h+m*1.4)*k)}});
  items.forEach((a,k)=>a.id=k);
  const H=pack(items,W);
  const body=items.map(a=>`<svg x="${a.X}" y="${a.Y}" width="${a.W}" height="${a.H}" viewBox="${a.x} ${a.y} ${a.w} ${a.h}">${g[a.i].replace(/<rect class="c"[^>]*>/,'')}</svg>`).join('');
  const p=await b.newPage({viewport:{width:W/2,height:Math.ceil(H/2)},deviceScaleFactor:2});
  await p.setContent(`<style>*{margin:0}body{overflow:hidden;background:${face}}svg{display:block}${font}${style}</style><svg xmlns="http://www.w3.org/2000/svg" width="${W/2}" height="${Math.ceil(H/2)}" viewBox="0 0 ${W} ${Math.ceil(H/2)*2}">${body}</svg>`);
  await p.evaluate(()=>Promise.all(['600 12px "Spline Sans Mono"','12px "Spline Sans Mono"','12px "Spline Sans Mono"']).then(()=>Promise.all([document.fonts.load('600 12px "Spline Sans Mono"','ńA'),document.fonts.load('12px "Spline Sans Mono"','ńA')])).then(()=>document.fonts.ready));await p.waitForTimeout(300);
  const png=`${D}/out/${name}-${theme}.png`;await p.screenshot({path:png});await p.close();
  execFileSync('ffmpeg',['-v','error','-y','-i',png,'-vf','crop=trunc(iw/2)*2:trunc(ih/2)*2,format=yuv420p','-frames:v','1','-c:v','libsvtav1','-preset','3','-crf',name==='near'?'26':'34','-svtav1-params','scm=0',`${out}/${name}-${theme}.avif`]);
  if(theme==='light'){const HH=Math.ceil(H/2)*2;result[name]=items.map(a=>[a.w,a.h,+(a.X/W).toFixed(5),+(a.Y/HH).toFixed(5),+(a.W/W).toFixed(5),+(a.H/HH).toFixed(5),a.x,a.y])}
  console.log(name,theme,W,H,fs.statSync(`${out}/${name}-${theme}.avif`).size);
 }
 if(theme==='light'){
  const d=svg.match(/<path class="r" d="([^"]+)"/)[1].split('M').filter(Boolean),lines=[];
  for(const s of d){const n=s.match(/[LQ]?[-\d. ]+/g);let pts=[];for(const c of n){const v=c.replace(/[LQ]/,'').trim().split(' ').map(Number);if(c[0]==='Q')pts.push([v[0],v[1],1],[v[2],v[3]]);else pts.push([v[0],v[1]])}
   if(pts.some(p=>p[0]<880||p[0]>2360||p[1]<20||p[1]>2110))continue;lines.push(pts.map(p=>p.slice(0,3)))}
  result.lines=lines;
  result.plates=[...svg.matchAll(/<rect class="l" rx="14" x="(\d+)" y="(-?\d+)" width="(\d+)" height="(\d+)"/g)].map(m=>m.slice(1).map(Number)).filter(([x,y,w,h])=>x>=907&&x+w<=2350&&y>=32&&y+h<=2120);
 }
}
await b.close();
fs.writeFileSync(D+'/../src/stage/cards.json',JSON.stringify(result));
console.log(result.lines.length,result.plates.length,JSON.stringify(result).length);
