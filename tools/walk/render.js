// node render.js outDir wid nw [w h]  — рендер кадров фильма (кадр i, если i % nw == wid)
const {chromium}=require('playwright');const fs=require('fs');
(async()=>{const out=process.argv[2],wid=+process.argv[3],nw=+process.argv[4],w=+(process.argv[5]||1280),h=+(process.argv[6]||720);
const FPS=24,DUR=22.5,N=Math.round(FPS*DUR)+1;fs.mkdirSync(out,{recursive:true});
const b=await chromium.launch({args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
const p=await b.newPage({viewport:{width:w,height:h}});p.on('pageerror',e=>console.log('ERR',e.message));
await p.goto(`http://localhost:8801/tools/walk/walk.html?w=${w}&h=${h}`);await p.waitForFunction('window.__ready',null,{timeout:300000});
const t0=Date.now();let n=0;
for(let i=wid;i<N;i+=nw){const f=`${out}/f${String(i).padStart(4,'0')}.jpg`;if(fs.existsSync(f))continue;
 const d=await p.evaluate(o=>window.frame(o),{t:i/FPS,jpg:true});fs.writeFileSync(f,Buffer.from(d.split(',')[1],'base64'));n++;
 if(n%10==0)console.log(`w${wid} ${i}/${N} ${((Date.now()-t0)/n/1000).toFixed(2)}s/f`);}
console.log('done',wid);await b.close();})();
