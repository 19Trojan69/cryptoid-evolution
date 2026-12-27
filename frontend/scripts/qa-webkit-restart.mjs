// One-off experiment only. Does not change the app, the DOM clock or any release tests.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { webkit } from 'playwright';
import { createServer } from 'vite';
import { browserLaunchOptions } from './localization-browser-aggregate.mjs';
const root = fileURLToPath(new URL('../', import.meta.url));
const scenes = Object.values(JSON.parse(readFileSync(root+'src/pages/story/robotCampaign.json','utf8')));
const report={sha:process.env.GITHUB_SHA, run:process.env.GITHUB_RUN_ID, starts:[], errors:[]};
const save=()=>writeFileSync('webkit-restart.json',JSON.stringify(report,null,2));
const server=await createServer({root,logLevel:'error',server:{host:'127.0.0.1',port:0,hmr:false}});
let browser;
try {
  await server.listen();
  const origin='http://127.0.0.1:'+server.httpServer.address().port;
  browser=await webkit.launch(browserLaunchOptions('webkit'));
  report.browser=browser.version();
  for(let round=0;round<4;round++) for(const slate of [17,19,34,72,86]) {
    const context=await browser.newContext({serviceWorkers:'block'});
    try {
      const mode=['observe','immediate','next-frame','reload'][(round+[17,19,34,72,86].indexOf(slate))%4];
      const page=await context.newPage();
      page.on('pageerror',err=>report.errors.push(err.message));
      await context.route('**/*',route=>{
        const url=new URL(route.request().url());
        if (url.origin!==origin || !['GET','HEAD'].includes(route.request().method()) || url.pathname.startsWith('/api/')) return route.abort();
        if (url.pathname==='/qa.html') return route.fulfill({contentType:'text/html',body:'<button>Play</button>'});
        return route.continue();
      });
      await page.goto(origin+'/qa.html');
      await page.evaluate(async ({mode,slate,file})=>{
        const {MusicPlayer}=await import('/src/pages/musicPlayback.ts');
        const player=new MusicPlayer('/story/'+file,30);
        const a=player.audio;
        a.loop=false;
        const wait=t=>new Promise(r=>setTimeout(r,t));
        const first=performance.now();
        const rec={mode,slate,file,events:[],resolved:[]};
        const note=event=>rec.events.push({event,at:Math.round(performance.now()-first),seconds:a.currentTime,rate:a.playbackRate,paused:a.paused,error:a.error?.code});
        for (const e of ['loadedmetadata','timeupdate','playing','pause','seeked','stalled','emptied','ended','error']) a.addEventListener(e,()=>note(e));
        const start=()=>{note('request');player.play().then(status=>rec.resolved.push(status))};
        window.result=new Promise((resolve,reject)=>{
          document.querySelector('button').onclick=async()=>{
            try {
              start();
              const deadline=performance.now()+6000;
              const target=mode==='observe'?1.5:.32;
              while(performance.now()<deadline && (!player.playing || a.currentTime<target) && !a.error)await wait(25);
              rec.before=a.currentTime;
              rec.coldStart=player.playing && a.currentTime>=target && !a.error;
              if(mode!=='observe' && rec.coldStart) {
                // Real decoder after a controlled interruption. Do not equate it with a natural stall.
                note('controlled-pause');player.pause();
                if (mode==='next-frame')await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
                if (mode==='reload') a.load();
                start();
                const until=performance.now()+5000;
                while(performance.now()<until && (!player.playing || a.currentTime<rec.before+1) && !a.error)await wait(25);
                rec.resumed=player.playing && a.currentTime>=rec.before+1 && !a.error;
              }
              note('finished-sample');
              rec.after=a.currentTime;
              const times=rec.events.filter(e=>e.event==='timeupdate').map(e=>e.seconds);
              rec.regressed=times.some((x,i)=>i>0&&x<times[i-1]);
              const copy=JSON.parse(JSON.stringify(rec));
              player.close();resolve(copy);
            } catch(error){reject(error)}
          };
        });
      },{mode,slate,file:scenes[slate-1].audio});
      await page.locator('button').click();
      const rec=await page.evaluate(()=>window.result);
      report.starts.push(rec);save();
      console.log(mode, slate, rec.coldStart, rec.resumed, rec.regressed);
    } finally {await context.close()}
  }
  if(report.errors.length || report.starts.length!==20)throw Error('Missing observations or page errors');
} finally {save();await browser?.close();await server.close()}
