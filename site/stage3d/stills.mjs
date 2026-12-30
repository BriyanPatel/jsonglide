// The finished pictures for reduced motion, taken from the stage itself. Needs the built page on 4411:
// node -e "import('./scripts/serve.mjs').then(m=>m.serve('dist',4411))"
import {chromium} from '../../tests/e2e/node_modules/@playwright/test/index.mjs';
import {execFileSync} from 'node:child_process';import fs from 'node:fs';
fs.mkdirSync(import.meta.dirname+'/out',{recursive:true});
const D=import.meta.dirname,b=await chromium.launch({args:['--use-angle=metal','--enable-gpu']});
for(const theme of ['light','dark'])for(const [tag,w,h,k] of [['',1440,900,1.5],['-phone',390,844,2]]){
 const p=await b.newPage({viewport:{width:w,height:h},deviceScaleFactor:k,colorScheme:theme});await p.goto('http://127.0.0.1:4411/?keep');await p.waitForTimeout(1800);
 await p.addStyleTag({content:'.top,.ask,.place [data-pin]{visibility:hidden!important}'}).catch(()=>p.evaluate(()=>{const s=new CSSStyleSheet();s.replaceSync('.top,.ask,.place [data-pin]{visibility:hidden!important}');document.adoptedStyleSheets=[s]}));
 for(const [name,s] of [['first',0],['numbers',2.35],['compare',5],['check',6.85]]){
  await p.evaluate(s=>scrollTo({top:s*innerHeight,behavior:'instant'}),s);await p.waitForTimeout(900);
  const png=`${D}/out/still-${name}${tag}-${theme}.png`;await p.screenshot({path:png});
  execFileSync('ffmpeg',['-nostdin','-v','error','-y','-i',png,'-vf','crop=trunc(iw/2)*2:trunc(ih/2)*2,format=yuv420p','-frames:v','1','-c:v','libsvtav1','-preset','3','-crf','36','-svtav1-params','scm=0',`${D}/../src/stage/pic/still-${name}${tag}-${theme}.avif`],{env:{...process.env,SVT_LOG:'1'}});
 }
 await p.close();
}
// The picture for shared links: the card, the logo and the line.
const p=await b.newPage({viewport:{width:1200,height:630},colorScheme:'light'});await p.goto('http://127.0.0.1:4411/?keep');await p.waitForTimeout(1800);
await p.evaluate(()=>{const s=new CSSStyleSheet();s.replaceSync('.top-end,.top nav,.side,.ask{display:none!important}.top{top:14px!important}.mark .logo{height:34px!important}.world{--h:57px!important}.line{top:47%!important}');document.adoptedStyleSheets=[s];const {page}=window;page.frame=null;page.measure();page.wake()});
await p.waitForTimeout(900);await p.screenshot({path:`${D}/../public/social.png`});
await b.close();
