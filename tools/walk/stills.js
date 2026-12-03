// node stills.js outDir [w h] — 10 видов кухни (JPEG) + карта дверей (PNG), один и тот же ракурс (t = конец ролика)
const {chromium}=require('playwright');const fs=require('fs');
(async()=>{const out=process.argv[2],w=+(process.argv[3]||1920),h=+(process.argv[4]||1080);fs.mkdirSync(out,{recursive:true});
const b=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:w,height:h}});p.on('pageerror',e=>console.log('ERR',e.message));p.on('console',m=>{const x=m.text();if(!/GPU stall|GL Driver/.test(x))console.log('c:',x)});
await p.goto(`http://localhost:8801/tools/walk/walk.html?w=${w}&h=${h}`);await p.waitForFunction('window.__ready',null,{timeout:300000});
const m=await p.evaluate(()=>window.idmap({t:22.5}));fs.writeFileSync(`${out}/map.png`,Buffer.from(m.split(',')[1],'base64'));console.log('map');
for(let i=0;i<10;i++){const d=await p.evaluate(o=>window.frame(o),{t:22.5,style:i,jpg:true});fs.writeFileSync(`${out}/k${i}.jpg`,Buffer.from(d.split(',')[1],'base64'));console.log('k',i);}
await b.close();})();
