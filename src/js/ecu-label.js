'use strict';
const EcuLabel = (() => {
  const norm = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g,'');
  const bosch = s => String(s || '').match(/(?:^|[^0-9])(0[\s.-]*2[\s.-]*[68][\s.-]*1(?:[\s.-]*\d){6})(?!\d)/)?.[1]?.replace(/\D/g,'') || '';
  const indexes=new WeakMap();
  function catalogIndex(rows){if(!indexes.has(rows))indexes.set(rows,new Set(rows.flatMap(r=>[r.catalog,r.bosch]).filter(Boolean)));return indexes.get(rows);}
  function choose(codes, rows=[]) {
    const values=codes.map(s=>String(s).trim()).filter(Boolean);
    for(const v of values){const b=bosch(v);if(b)return b;}
    const catalogs=catalogIndex(rows);
    for(const v of values)if(catalogs.has(norm(v)))return v;
    for(const v of values)for(const part of v.split(/[^A-Za-z0-9]+/))if(part.length>=6&&catalogs.has(norm(part)))return part;
    // Code 39 ECU labels can append production/variant suffixes.
    for(const v of values){const n=norm(v);let hits=[];for(let end=n.length-1;end>=8 && end>=n.length-8;end--){const prefix=n.slice(0,end);if(catalogs.has(prefix)){hits.push(prefix);break;}}if(hits.length)return hits[0];}
    return '';
  }
  const mobile=()=>Boolean(globalThis.Capacitor?.isNativePlatform?.())||/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)||navigator.maxTouchPoints>1&&navigator.platform==='MacIntel';
  let zbarTask;
  const zbar=()=>zbarTask ||= import(new URL('./vendor/zbar.mjs',document.baseURI).href).catch(()=>import('https://cdn.jsdelivr.net/npm/@undecaf/zbar-wasm@0.11.0/dist/inlined/index.mjs')).catch(e=>{zbarTask=null;throw e;});
  let zxTask;
  function zxing(){
    if(globalThis.ZXing?.MultiFormatReader)return Promise.resolve(globalThis.ZXing);
    const load=src=>new Promise((resolve,reject)=>{const el=document.createElement('script');el.src=src;const timer=setTimeout(()=>{el.remove();reject(Error('ZXing timeout'));},4500);el.onload=()=>{clearTimeout(timer);globalThis.ZXing?.MultiFormatReader?resolve(globalThis.ZXing):reject(Error('ZXing unavailable'));};el.onerror=()=>{clearTimeout(timer);el.remove();reject(Error('ZXing unavailable'));};document.head.append(el);});
    return zxTask ||= load('./vendor/zxing.js').catch(()=>load('https://cdn.jsdelivr.net/npm/@zxing/library@0.21.3/umd/index.min.js')).catch(()=>{zxTask=null;return null;});
  }
  function frame(source,region=[0,0,1,1],max=2400,rotation=0){
    const W=source.videoWidth||source.naturalWidth||source.width,H=source.videoHeight||source.naturalHeight||source.height;if(!W||!H)throw Error('Slika nije spremna.');
    const [x,y,rw,rh]=region,w=W*rw,h=H*rh,scale=Math.min(3,max/Math.max(w,h)),a=Math.max(1,Math.round(w*scale)),b=Math.max(1,Math.round(h*scale)),pad=24,c=document.createElement('canvas');
    c.width=(rotation?b:a)+2*pad;c.height=(rotation?a:b)+2*pad;const ctx=c.getContext('2d',{willReadFrequently:true});ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.translate(c.width/2,c.height/2);ctx.rotate(rotation*Math.PI/180);ctx.drawImage(source,W*x,H*y,w,h,-a/2,-b/2,a,b);return c;
  }
  function enhance(img,mode){const d=img.data,n=d.length/4,g=new Uint8Array(n),hist=new Uint32Array(256);for(let i=0,p=0;i<n;i++,p+=4){g[i]=(77*d[p]+150*d[p+1]+29*d[p+2])>>8;hist[g[i]]++;}let lo=0,hi=255,sum=0;while(lo<255&&(sum+=hist[lo])<n*.02)lo++;sum=0;while(hi>0&&(sum+=hist[hi])<n*.02)hi--;const range=Math.max(24,hi-lo);for(let i=0,p=0;i<n;i++,p+=4){let v=(g[i]-lo)*255/range;if(mode===2)v=255-v;d[p]=d[p+1]=d[p+2]=v;d[p+3]=255;}return img;}
  // Locate dense, vertically coherent runs of alternating bars, independent of label position.
  function stripeRegions(source){
    const W=source.videoWidth||source.naturalWidth||source.width,H=source.videoHeight||source.naturalHeight||source.height;
    const c=document.createElement('canvas'),scale=Math.min(1,1200/Math.max(W,H));c.width=Math.round(W*scale);c.height=Math.round(H*scale);
    const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(source,0,0,c.width,c.height);const w=c.width,h=c.height,d=ctx.getImageData(0,0,w,h).data,g=new Uint8Array(w*h);
    for(let i=0;i<g.length;i++)g[i]=(77*d[4*i]+150*d[4*i+1]+29*d[4*i+2])>>8;
    const hits=[],step=Math.max(4,Math.round(h/160)),win=Math.max(40,Math.round(w*.09));
    for(let y=step;y<h-step;y+=step){let run=-1,last=-1,score=0;for(let x=0;x+win<w;x+=Math.max(8,win>>1)){let edges=0;for(let k=x+1;k<x+win;k++){let p=y*w+k;const a=g[p]-g[p-1],b=g[p+step*w]-g[p+step*w-1];if(Math.abs(a)>13&&Math.abs(b)>9&&a*b>0)edges++;}if(edges>win*.13){if(run<0)run=x;last=x+win;score+=edges;}else if(run>=0){if(last-run>w*.12)hits.push({x:run,end:last,y,score});run=-1;score=0;}}if(run>=0&&last-run>w*.12)hits.push({x:run,end:last,y,score});}
    hits.sort((a,b)=>b.score-a.score);const out=[];for(const a of hits){if(out.some(r=>Math.abs((r[1]+r[3]/2)*h-a.y)<h*.045))continue;const x=Math.max(0,a.x-w*.10),end=Math.min(w,a.end+w*.10),y=Math.max(0,a.y-h*.028),bottom=Math.min(h,a.y+h*.028);out.push([x/w,y/h,(end-x)/w,(bottom-y)/h]);if(out.length===5)break;}return out;
  }
  function equalize(img){const d=img.data,hist=new Uint32Array(256),g=new Uint8Array(d.length/4);for(let i=0;i<g.length;i++){g[i]=(77*d[i*4]+150*d[i*4+1]+29*d[i*4+2])>>8;hist[g[i]]++;}let sum=0,min=0;for(let i=0;i<256;i++){sum+=hist[i];if(!min&&sum)min=sum;hist[i]=sum;}for(let i=0;i<g.length;i++){const v=255*(hist[g[i]]-min)/Math.max(1,g.length-min);d[i*4]=d[i*4+1]=d[i*4+2]=v;}return img;}
  let native;
  async function codes(canvas,rows,mode=0){
    const out=[],ctx=canvas.getContext('2d');let available=false;
    if(mode)ctx.putImageData((mode===3?equalize(ctx.getImageData(0,0,canvas.width,canvas.height)):enhance(ctx.getImageData(0,0,canvas.width,canvas.height),mode)),0,0);
    if(globalThis.BarcodeDetector){try{native ||= new BarcodeDetector();out.push(...(await native.detect(canvas)).map(x=>x.rawValue));available=true;}catch{}}
    if(out.length)return [...new Set(out)];
    const plugin=globalThis.Capacitor?.Plugins?.AutoDeskBarcode;
    if(globalThis.Capacitor?.isNativePlatform?.()&&plugin){try{const result=await plugin.decode({image:canvas.toDataURL('image/png')});available=true;out.push(...result.codes);}catch{}}
    if(out.length)return [...new Set(out)];
    const pixels=ctx.getImageData(0,0,canvas.width,canvas.height);
    try{const zb=await zbar();const symbols=await zb.scanImageData(pixels);available=true;out.push(...symbols.map(x=>x.decode()));}catch{}
    if(out.length)return [...new Set(out)];
    const zx=await zxing();if(zx){available=true;try{const g=new Uint8ClampedArray(pixels.width*pixels.height);for(let i=0,p=0;i<g.length;i++,p+=4)g[i]=(77*pixels.data[p]+150*pixels.data[p+1]+29*pixels.data[p+2])>>8;const src=new zx.RGBLuminanceSource(g,pixels.width,pixels.height);const hints=new Map([[zx.DecodeHintType.TRY_HARDER,true]]);const reader=new zx.MultiFormatReader();out.push(reader.decode(new zx.BinaryBitmap(new zx.HybridBinarizer(src)),hints).getText());}catch{}}
    if(!available)throw Error('Skener barkoda nije dostupan. Proverite internet.');return [...new Set(out)];
  }
  const regions=[[0,0,1,1],[.15,.15,.7,.7],[0,.2,1,.6],[0,0,1,.55],[0,.45,1,.55],[0,0,.6,1],[.4,0,.6,1]];
  async function scan(source,rows,live=false,tick=0,alive=()=>true){
    const stripes=stripeRegions(source);const targeted=stripes.flatMap(r=>[[r,3,0,2400],[r,0,0,2400]]);const jobs=live?[[regions[tick%regions.length],tick%4===2?1:0,tick%5===4?90:0,2400]]:[[regions[0],0,0,4096],[regions[1],0,0,3200],...regions.flatMap(r=>[[r,0,0,3000],[r,1,0,3000],[r,0,90,3000],[r,2,0,2400]])];
    const found=new Set();for(const [r,mode,rot,max] of [...(live?targeted.slice(0,2):targeted),...jobs]){if(!alive())break;for(const value of await codes(frame(source,r,max,rot),rows,mode))if(value)found.add(value);const match=choose([...found],rows);if(match)return {match,codes:[...found]};await new Promise(r=>setTimeout(r,0));}return {match:'',codes:[...found]};
  }
  function controls(host,{rows=[],onResult}){
    const input=host.querySelector('#ecu-number-query');
    const wrap=document.createElement('div');wrap.className='ecu-query-wrap';input.before(wrap);wrap.append(input);
    const icon=document.createElement('button');icon.type='button';icon.className='ecu-scan-icon';icon.title=mobile()?'Skeniraj barkod':'Učitaj fotografiju barkoda';icon.setAttribute('aria-label',icon.title);icon.innerHTML='<svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M3 8V4h4m10 0h4v4M3 16v4h4m10 0h4v-4M7 8v8m3-8v8m4-8v8m3-8v8"/></svg>';wrap.append(icon);
    const box=document.createElement('div');box.className='ecu-label-tools full';box.innerHTML=`<input type="file" accept="image/*" hidden data-file data-ad-drop-bound="1"><video playsinline muted autoplay hidden></video><button type="button" data-torch hidden>Uključi blic</button><p class="subtle" role="status" aria-live="polite"></p>`;wrap.after(box);
    const q=s=>box.querySelector(s),video=q('video'),file=q('[data-file]'),status=t=>q('[role=status]').textContent=t;
    const camera=icon;
    if(mobile()){const photo=document.createElement('button');photo.type='button';photo.className='ecu-photo-icon';photo.title='Učitaj fotografiju';photo.setAttribute('aria-label',photo.title);photo.innerHTML='<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8" cy="9" r="1.5"/><path d="m4 17 5-5 4 4 3-3 5 5"/></svg>';wrap.insertBefore(photo,icon);photo.onclick=()=>file.click();}
    let stream,busy=false,generation=0;
    const stop=()=>{generation++;stream?.getTracks().forEach(t=>t.stop());stream=null;video.srcObject=null;video.hidden=true;q('[data-torch]').hidden=true;camera.disabled=false;camera.setAttribute('aria-pressed','false');};
    const observer=new MutationObserver(()=>{if(!box.isConnected||box.closest('#modal.hidden')||box.closest('details:not([open])'))stop();if(!box.isConnected)observer.disconnect();});observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['class','open']});
    const setBusy=v=>{busy=v;camera.disabled=v;};
    async function process(img){const token=generation;const result=await scan(img,rows,false,0,()=>token===generation&&box.isConnected);if(!box.isConnected||token!==generation)return false;if(result.match){onResult(result.match);status('Prepoznat broj: '+result.match);return true;}if(result.codes.length){status('Barkod je očitan, ali nema tačnog poklapanja u bazi. Unesite kataloški broj ručno.');return true;}return false;}
    file.onchange=async()=>{const f=file.files[0];file.value='';if(!f||busy)return;stop();setBusy(true);status('Očitavanje fotografije…');let url;try{url=URL.createObjectURL(f);const img=new Image();img.src=url;await img.decode();if(!await process(img))status('Odgovarajući barkod nije pronađen. Pokušajte oštrijom fotografijom ili unesite ručno.');}catch(e){status(e.message);}finally{if(url)URL.revokeObjectURL(url);setBusy(false);}};
    camera.onclick=async()=>{if(busy)return;if(!mobile()){file.click();return;}if(stream){stop();status('');return;}stop();const token=generation;camera.disabled=true;try{if(!navigator.mediaDevices?.getUserMedia)throw Error('Kamera zahteva HTTPS. Koristite fotografiju.');const permission=globalThis.Capacitor?.Plugins?.AutoDeskCameraPermission;if(permission&&!(await permission.ensure()).granted)throw Error('Dozvolite pristup kameri.');const acquired=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:3840},height:{ideal:2160}},audio:false});if(token!==generation||!box.isConnected){acquired.getTracks().forEach(t=>t.stop());return;}stream=acquired;const track=stream.getVideoTracks()[0];try{const caps=track.getCapabilities?.()||{};if(caps.focusMode?.includes('continuous'))await track.applyConstraints({advanced:[{focusMode:'continuous'}]});const torch=q('[data-torch]');if(caps.torch){let on=false;torch.hidden=false;torch.textContent='Uključi blic';torch.onclick=async()=>{try{await track.applyConstraints({advanced:[{torch:!on}]});on=!on;torch.textContent=on?'Isključi blic':'Uključi blic';}catch{status('Blic nije dostupan.');}};}}catch{}if(token!==generation)return;video.srcObject=stream;video.hidden=false;camera.disabled=false;camera.setAttribute('aria-pressed','true');await video.play();status('Usmerite kameru ka barkodu.');{let tick=0;while(stream&&token===generation&&box.isConnected){if(video.readyState>=2){const result=await scan(video,rows,true,tick++,()=>token===generation);if(token!==generation)break;if(result.codes.length&&!result.match){status('Barkod očitan – nema poklapanja u bazi. Nastavite skeniranje ili unesite broj ručno.');}if(result.match){onResult(result.match);status('Prepoznat broj: '+result.match);stop();break;}}await new Promise(r=>setTimeout(r,100));}}}catch(e){if(token===generation){stop();status(e.message);}}};
    return box;
  }
  return {choose,bosch,controls,enhance};
})();
if(typeof module!=='undefined')module.exports=EcuLabel;
