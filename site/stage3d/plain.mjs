// The old file behind the comparison: the same light, in the same place on the map, before the change.
// The new file is tex/diff-near-*.png from faces.mjs (node faces.mjs app). Both become the pictures of the compare scene here.
import {chromium} from '../../tests/e2e/node_modules/@playwright/test/index.mjs';
import {execFileSync} from 'node:child_process';
import {makeLights} from '../src/sample.js';
const D=import.meta.dirname,b=await chromium.launch({args:['--use-angle=metal','--enable-gpu']});
const avif=(from,to,crf)=>execFileSync('ffmpeg',['-nostdin','-v','error','-y','-i',from,'-vf','scale=2360:1480:flags=lanczos,format=yuv420p','-frames:v','1','-c:v','libsvtav1','-preset','3','-crf',crf,'-svtav1-params','scm=0',`${D}/../src/stage/pic/${to}.avif`],{env:{...process.env,SVT_LOG:'1'}});
for(const theme of ['light','dark']){
 const p=await b.newPage({viewport:{width:1180,height:740},deviceScaleFactor:2,colorScheme:theme});
 await p.goto(new URL('../../dist/index.html', import.meta.url).href);await p.waitForSelector('body[data-ready=yes]');
 await p.setInputFiles('#file',{name:'lights-2026.json',mimeType:'text/plain',buffer:Buffer.from(makeLights())});await p.waitForSelector('body[data-state=map]');await p.waitForTimeout(900);
 await p.keyboard.press('/');await p.keyboard.type('$.seas.biscay.lights[214]');await p.waitForTimeout(500);await p.keyboard.press('Enter');await p.waitForTimeout(2200);
 await p.evaluate(()=>{const s=document.getElementById('said');if(/^Read in/.test(s.textContent))s.textContent='';document.activeElement?.blur()});await p.waitForTimeout(400);
 await p.screenshot({path:`${D}/tex/plain-${theme}.png`});await p.close();
 avif(`${D}/tex/plain-${theme}.png`,`plain-${theme}`,'38');avif(`${D}/tex/diff-near-${theme}.png`,`compare-${theme}`,'34');
}
await b.close();
