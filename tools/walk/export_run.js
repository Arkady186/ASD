// node export_run.js outDir style1,style2   — экспорт сцены в GLB (+ cams.json, lamps.json)
const {chromium}=require('playwright');const fs=require('fs');
(async()=>{const out=process.argv[2];const styles=(process.argv[3]||'0').split(',').map(Number);fs.mkdirSync(out,{recursive:true});
const b=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:64,height:36}});p.on('pageerror',e=>console.log('ERR',e.message));p.on('console',m=>{const x=m.text();if(!/GPU stall|GL Driver/.test(x))console.log('c:',x)});
await p.goto('http://localhost:8801/tools/walk/export.html');await p.waitForFunction('window.__ready',null,{timeout:300000});
fs.writeFileSync(`${out}/cams.json`,JSON.stringify(await p.evaluate(()=>window.cams())));
fs.writeFileSync(`${out}/lamps.json`,JSON.stringify(await p.evaluate(()=>window.lampTable())));
for(const s of styles){const t0=Date.now();const d=await p.evaluate(o=>window.exportGLB(o),{style:s});fs.writeFileSync(`${out}/scene${s}.glb`,Buffer.from(d,'base64'));console.log('style',s,((Date.now()-t0)/1000).toFixed(1)+'s',(d.length*0.75/1e6).toFixed(1)+'MB');}
await b.close();})();
