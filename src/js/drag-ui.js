/* Shared file drop UI; existing upload handlers remain authoritative. */
const AutoDeskDrag=(()=>{
 const isFile=e=>Array.from(e.dataTransfer?.types||[]).includes('Files');
 const targets={photoInput:'Fotografije naloga',fuQrFile:'Fotografija računa'};
 const matches=(f,accept)=>!accept||accept.split(',').some(raw=>{const a=raw.trim().toLowerCase();return a.startsWith('.')?f.name.toLowerCase().endsWith(a):a.endsWith('/*')?f.type.toLowerCase().startsWith(a.slice(0,-1)):f.type.toLowerCase()===a;});
 const mobile=()=>!!window.Capacitor?.isNativePlatform?.()||/Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1)||matchMedia('(pointer: coarse)').matches;
 function enhance(input){
  if(mobile())return;
  if(['importAll','pvFile','fuFile'].includes(input.id)||input.hasAttribute('data-no-drop')||input.closest('.hx')||/json/i.test(input.accept)||input.dataset.adDropBound||input.closest('[data-file-drop]')||input.closest('.fuQrFullscreen')||input.hasAttribute('capture'))return;
  input.dataset.adDropBound='1';const zone=document.createElement('div');zone.className='ad-file-drop';zone.dataset.adDrop='';
  const button=document.createElement('button');button.type='button';button.className='secondary ad-drop-pick';button.textContent='Izaberi '+(targets[input.id]||'fajl');button.onclick=()=>{if(!input.disabled)input.click();};
  const hint=document.createElement('small');hint.textContent='ili prevucite '+(input.multiple?'fajlove':'fajl')+' ovde';const status=document.createElement('small');status.setAttribute('role','status');
  // Place outside any wrapping label to avoid double picker activation.
  const label=input.closest('label');const anchor=label||input;anchor.after(zone);zone.append(button,hint,status);if(!input.hidden&&!input.classList.contains('hidden'))input.classList.add('ad-drop-native');
  if(label)button.hidden=true; // original labeled picker remains available
  const update=()=>{status.textContent=Array.from(input.files||[]).map(f=>f.name).join(', ');};input.addEventListener('change',update);
  zone.addEventListener('dragover',e=>{if(!isFile(e))return;e.preventDefault();e.dataTransfer.dropEffect=input.disabled?'none':'copy';zone.classList.toggle('is-dragging',!input.disabled);});
  zone.addEventListener('dragleave',e=>{if(!zone.contains(e.relatedTarget))zone.classList.remove('is-dragging');});
  zone.addEventListener('drop',e=>{if(!isFile(e)&&!e.dataTransfer?.files?.length)return;e.preventDefault();zone.classList.remove('is-dragging');if(input.disabled)return;const files=Array.from(e.dataTransfer.files);if(!files.length)return;if((!input.multiple&&files.length!==1)||!files.every(f=>matches(f,input.accept))){status.textContent='Izaberite odgovarajući tip i broj fajlova.';return;}try{const transfer=new DataTransfer();files.forEach(f=>transfer.items.add(f));input.files=transfer.files;input.dispatchEvent(new Event('change',{bubbles:true}));}catch{status.textContent='Prevlačenje nije podržano. Koristite izbor fajla.';}});
 }
 function scan(){document.querySelectorAll('input[type=file]').forEach(enhance);}
 const observer=new MutationObserver(records=>{const inputs=new Set();for(const r of records)for(const n of r.addedNodes){if(n.nodeType!==1)continue;if(n.matches('input[type=file]'))inputs.add(n);n.querySelectorAll('input[type=file]').forEach(i=>inputs.add(i));}for(const input of inputs)if(input.isConnected)enhance(input);});
 document.addEventListener('DOMContentLoaded',()=>{scan();observer.observe(document.body,{childList:true,subtree:true});});
 // Prevent a stray file drop from navigating away from the app.
 for(const type of ['dragover','drop'])document.addEventListener(type,e=>{if(isFile(e))e.preventDefault();});
})();
