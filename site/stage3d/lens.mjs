// The card that passes right by the lens: soft, so it can be small. A picture above the type. A real card face with two rows.
import {chromium} from '../../tests/e2e/node_modules/@playwright/test/index.mjs';
import fs from 'node:fs';import {execFileSync} from 'node:child_process';
fs.mkdirSync(import.meta.dirname+'/out',{recursive:true});
const D=import.meta.dirname,b=await chromium.launch(),{keep}=JSON.parse(fs.readFileSync(`${D}/tex/faces.json`)),w=500,h=Math.round(w*keep.h/keep.w);
for(const t of ['light','dark']){
 const f=fs.readFileSync(`${D}/tex/keep-${t}.png`).toString('base64'),L=t==='light';
 const p=await b.newPage({viewport:{width:620,height:620},deviceScaleFactor:3});
 const layer=(i,c)=>`<i class=e style="transform:translateZ(${-i*3}px);background:${c}"></i>`;
 const side=L?i=>i>5&&i<9?'#b01c66':`hsl(202 ${20+i}% ${84-i*2.4}%)`:i=>i>5&&i<9?'#ff78b4':`hsl(202 32% ${30-i*1.7}%)`;
 await p.setContent(`<style>*{margin:0}body{background:none;perspective:1300px;width:620px;height:620px;display:grid;place-items:center}
 .g,.e,.c,.s,.a{position:absolute;width:${w}px;height:${h}px;border-radius:26px;left:0;top:0}
 .p{position:relative;width:${w}px;height:${h}px;transform-style:preserve-3d;transform:rotateX(24deg) rotateY(15deg) rotateZ(-7deg)}
 .s{background:${L?'rgba(24,70,97,.42)':'rgba(0,3,7,.8)'};filter:blur(30px);transform:translate(26px,74px) scale(.97)}
 .a{background:${L?'rgba(24,70,97,.34)':'rgba(0,3,7,.7)'};filter:blur(13px);transform:translate(3px,34px) scale(.99)}
 .c{background:url(data:image/png;base64,${f}) center/100% 100%;box-shadow:inset 0 0 0 2.5px ${L?'rgba(255,255,255,.95)':'rgba(150,200,220,.3)'}}
 .c::after{content:"";position:absolute;inset:0;border-radius:inherit;background:linear-gradient(150deg,${L?'rgba(255,255,255,.3),transparent 40%,rgba(92,134,158,.3)':'rgba(120,180,205,.22),transparent 50%,rgba(0,0,0,.3)'})}
 .all{position:absolute;inset:0;display:grid;place-items:center;perspective:1300px;filter:blur(5px)}</style>
 <div class=all><div class=p style="transform-style:flat"><i class=s></i><i class=a></i></div></div><div class=all><div class=p>${Array.from({length:14},(_,i)=>layer(14-i,side(14-i))).join('')}<div class=c></div></div></div>`);
 const o=`${D}/out/lens-${t}.png`;await p.waitForTimeout(200);await p.screenshot({path:o,omitBackground:true});await p.close();
 execFileSync('cwebp',['-quiet','-q','78','-alpha_q','80','-resize','620','620',o,'-o',`${D}/../src/stage/pic/lens-${t}.webp`]);
}
await b.close();
