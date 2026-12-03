// node styles.js outPrefix t w h [styles csv]
const {chromium}=require('playwright');const fs=require('fs');
(async()=>{const pre=process.argv[2],t=+process.argv[3],w=+process.argv[4]||960,h=+process.argv[5]||540,list=(process.argv[6]||'0,1,2,3,4,5,6,7,8,9').split(',').map(Number);
const b=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:w,height:h}});p.on('console',m=>{const x=m.text();if(!/GPU stall|GL Driver/.test(x))console.log('c:',x)});p.on('pageerror',e=>console.log('ERR',e.message));
await p.goto(`http://localhost:8801/tools/walk/walk.html?w=${w}&h=${h}`);await p.waitForFunction('window.__ready',null,{timeout:180000});
for(const s of list){const d=await p.evaluate(o=>window.frame(o),{t,style:s});fs.writeFileSync(`${pre}-${s}.png`,Buffer.from(d.split(',')[1],'base64'));console.log('style',s);}
await b.close();})();
