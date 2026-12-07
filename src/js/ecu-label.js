'use strict';
const EcuLabel = (() => {
  const norm = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g,'');
  const bosch = s => String(s || '').match(/(?:^|[^0-9])(0[\s.-]*2[\s.-]*[68][\s.-]*1(?:[\s.-]*\d){6})(?!\d)/)?.[1]?.replace(/\D/g,'') || '';
  function choose(codes, rows=[]) {
    const values=codes.map(s=>String(s).trim()).filter(Boolean);
    for(const v of values){const b=bosch(v);if(b)return b;}
    const catalogs=new Set(rows.map(r=>r.catalog));
    for(const v of values)if(catalogs.has(norm(v)))return v;
    return '';
  }
  const mobile=()=>Boolean(globalThis.Capacitor?.isNativePlatform?.())||/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)||navigator.maxTouchPoints>1&&navigator.platform==='MacIntel';
  let zbarTask;
  const zbar=()=>zbarTask ||= import(new URL('./vendor/zbar.mjs',document.baseURI).href).catch(()=>import('https://cdn.jsdelivr.net/npm/@undecaf/zbar-wasm@0.11.0/dist/inlined/index.mjs')).catch(e=>{zbarTask=null;throw e;});
  function frame(source,max=2400){const w=source.videoWidth||source.naturalWidth||source.width,h=source.videoHeight||source.naturalHeight||source.height;if(!w||!h)throw Error('Slika nije spremna.');const c=document.createElement('canvas'),s=Math.min(1,max/Math.max(w,h));c.width=Math.round(w*s);c.height=Math.round(h*s);c.getContext('2d',{willReadFrequently:true}).drawImage(source,0,0,c.width,c.height);return c;}
  let native;
  async function codes(canvas,rows){const out=[];if(globalThis.BarcodeDetector){try{native ||= new BarcodeDetector();out.push(...(await native.detect(canvas)).map(x=>x.rawValue));}catch{}}if(choose(out,rows))return out;try{const zb=await zbar();const symbols=await zb.scanImageData(canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height));out.push(...symbols.map(x=>x.decode()));}catch(e){if(!out.length&&!native)throw Error('Skener barkoda nije dostupan. Proverite internet.');}return [...new Set(out)];}
  function controls(host,{rows=[],onResult}){
    const input=host.querySelector('#ecu-number-query');
    const wrap=document.createElement('div');wrap.className='ecu-query-wrap';input.before(wrap);wrap.append(input);
    const icon=document.createElement('button');icon.type='button';icon.className='ecu-scan-icon';icon.title=mobile()?'Skeniraj barkod':'Učitaj fotografiju barkoda';icon.setAttribute('aria-label',icon.title);icon.innerHTML='<svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M3 8V4h4m10 0h4v4M3 16v4h4m10 0h4v-4M7 8v8m3-8v8m4-8v8m3-8v8"/></svg>';wrap.append(icon);
    const box=document.createElement('div');box.className='ecu-label-tools full';box.innerHTML=`<input type="file" accept="image/*" hidden data-file data-ad-drop-bound="1"><video playsinline muted autoplay hidden></video><p class="subtle" role="status" aria-live="polite"></p>`;wrap.after(box);
    const q=s=>box.querySelector(s),video=q('video'),file=q('[data-file]'),status=t=>q('[role=status]').textContent=t;
    const camera=icon;
    if(mobile()){const photo=document.createElement('button');photo.type='button';photo.className='ecu-photo-icon';photo.title='Učitaj fotografiju';photo.setAttribute('aria-label',photo.title);photo.innerHTML='<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="8" cy="9" r="1.5"/><path d="m4 17 5-5 4 4 3-3 5 5"/></svg>';wrap.insertBefore(photo,icon);photo.onclick=()=>file.click();}
    let stream,busy=false,generation=0;
    const stop=()=>{generation++;stream?.getTracks().forEach(t=>t.stop());stream=null;video.srcObject=null;video.hidden=true;camera.disabled=false;camera.setAttribute('aria-pressed','false');};
    const observer=new MutationObserver(()=>{if(!box.isConnected||box.closest('#modal.hidden')||box.closest('details:not([open])'))stop();if(!box.isConnected)observer.disconnect();});observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['class','open']});
    const setBusy=v=>{busy=v;camera.disabled=v;};
    async function process(canvas,live=false){const value=choose(await codes(canvas,rows),rows);if(!value||!box.isConnected)return false;onResult(value);status('Prepoznat broj: '+value);return true;}
    file.onchange=async()=>{const f=file.files[0];file.value='';if(!f||busy)return;stop();setBusy(true);status('Očitavanje fotografije…');let url;try{url=URL.createObjectURL(f);const img=new Image();img.src=url;await img.decode();if(!await process(frame(img)))status('Odgovarajući barkod nije pronađen. Pokušajte oštrijom fotografijom ili unesite ručno.');}catch(e){status(e.message);}finally{if(url)URL.revokeObjectURL(url);setBusy(false);}};
    camera.onclick=async()=>{if(busy)return;if(!mobile()){file.click();return;}if(stream){stop();status('');return;}stop();const token=generation;camera.disabled=true;try{if(!navigator.mediaDevices?.getUserMedia)throw Error('Kamera zahteva HTTPS. Koristite fotografiju.');const permission=globalThis.Capacitor?.Plugins?.AutoDeskCameraPermission;if(permission&&!(await permission.ensure()).granted)throw Error('Dozvolite pristup kameri.');const acquired=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'},width:{ideal:1920},height:{ideal:1080}},audio:false});if(token!==generation||!box.isConnected){acquired.getTracks().forEach(t=>t.stop());return;}stream=acquired;video.srcObject=stream;video.hidden=false;camera.disabled=false;camera.setAttribute('aria-pressed','true');await video.play();status('Usmerite kameru ka barkodu.');{while(stream&&token===generation&&box.isConnected){if(video.readyState>=2){const value=choose(await codes(frame(video,1600),rows),rows);if(token!==generation)break;if(value){onResult(value);status('Prepoznat broj: '+value);stop();break;}}await new Promise(r=>setTimeout(r,300));}}}catch(e){if(token===generation){stop();status(e.message);}}};
    return box;
  }
  return {choose,bosch,controls};
})();
if(typeof module!=='undefined')module.exports=EcuLabel;
