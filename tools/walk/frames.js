// node frames.js outPrefix t1,t2,... [w h]
const {chromium}=require('playwright');const fs=require('fs');
(async()=>{const pre=process.argv[2],ts=process.argv[3].split(',').map(Number),w=process.argv[4]||1280,h=process.argv[5]||720;
const b=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:+w,height:+h}});p.on('console',m=>{const t=m.text();if(!/GPU stall|GL Driver/.test(t))console.log('c:',t)});p.on('pageerror',e=>console.log('ERR',e.message));
await p.goto(`http://localhost:8801/tools/walk/walk.html?w=${w}&h=${h}`);await p.waitForFunction('window.__ready',null,{timeout:180000});
for(const t of ts){const t0=Date.now();const d=await p.evaluate(o=>window.frame(o),{t});console.log('t',t,'ms',Date.now()-t0);fs.writeFileSync(`${pre}-${t}.png`,Buffer.from(d.split(',')[1],'base64'));}
await b.close();})();
