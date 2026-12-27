'use strict';
(() => {
 const items=[{name:'Windows Installer',file:'AutoDesk-Setup.exe',type:'Windows · x64 · EXE',desc:'Standardna instalacija sa podrškom za automatska ažuriranja.',cta:'Preuzmi instalaciju',path:'M3 4h18v13H3zM8 21h8m-4-4v4'},{name:'Windows Portable',file:'AutoDesk-Portable.exe',type:'Windows · x64 · EXE',desc:'Pokrenite aplikaciju bez klasične instalacije.',cta:'Preuzmi Portable',path:'M8 3h8v6H8zM6 9h12v11H6zM10 5v2m4-2v2'},{name:'Android',file:'AutoDesk.apk',type:'Android · APK',desc:'Mobilna aplikacija za telefone i tablete.',cta:'Preuzmi APK',path:'M7 2h10v20H7zM10 18h4'}];
 const svg=p=>`<svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="${p}"/></svg>`;
 const repo=()=>globalThis.AUTODESK_REPOSITORY||'';
 const platform=()=>{const u=navigator.userAgent||'';return /Android/i.test(u)?'AutoDesk.apk':/Windows/i.test(u)?'AutoDesk-Setup.exe':'';};
 const size=n=>Number.isFinite(n)?(n/1048576).toFixed(1)+' MB':'—';
 async function render(root){
  const recommended=platform();
  root.innerHTML=`<section class="ad-download-center"><div class="ad-dl-hero"><img src="./assets/images/logo-mark.png" alt=""><div><small>MOTORCORE OS · CENTAR ZA PREUZIMANJE</small><h2>MotorCore OS 4.4</h2><p>Vaša radionica na računaru, telefonu i tabletu. Izaberite odgovarajuće izdanje.</p></div></div><div class="ad-dl-toolbar"><span data-dl-status role="status">Provera dostupnih izdanja…</span><button type="button" class="secondary" data-dl-refresh>↻ Osveži</button></div><div class="ad-dl-grid">${items.map(i=>`<article class="ad-dl-card ${recommended===i.file?'ad-dl-recommended':''}"><div class="ad-dl-icon">${svg(i.path)}</div><span class="ad-dl-tag">${recommended===i.file?'Preporučeno za vaš uređaj':'&nbsp;'}</span><h3>${i.name}</h3><small>${i.type}</small><p>${i.desc}</p><div class="ad-dl-meta" data-meta="${i.file}">Provera dostupnosti…</div><a class="ad-dl-button" data-file="${i.file}" aria-disabled="true">↓ ${i.cta}</a></article>`).join('')}</div><article class="ad-dl-manual"><div class="ad-dl-icon">${svg('M4 3h13v18H4zM8 7h5m-5 4h5')}</div><div><h3>Korisnički priručnik</h3><p>Detaljno uputstvo za korišćenje · PDF · 19 stranica · v4.4</p></div><a class="ad-dl-button secondary" href="./docs/MotorCore_OS_Prirucnik.pdf" download="MotorCore_OS_Prirucnik.pdf">↓ Preuzmi PDF</a></article><p class="ad-dl-note">Preuzimanje ne pokreće automatsku instalaciju. Za prijavu koristite postojeći nalog. Za instalacione pakete potrebna je internet veza.</p></section>`;
  const section=root.querySelector('.ad-download-center'), status=section.querySelector('[data-dl-status]');let request=0;
  const manual=section.querySelector('.ad-dl-manual a');manual.addEventListener('click',async event=>{if(!globalThis.NativeBridge?.isNative())return;event.preventDefault();try{const response=await fetch(manual.href);if(!response.ok)throw Error('PDF nije dostupan.');await NativeBridge.saveFile('MotorCore_OS_Prirucnik.pdf',await response.blob(),'application/pdf');}catch(err){status.textContent='Preuzimanje priručnika nije uspelo: '+err.message;}});
  async function refresh(){const id=++request;status.textContent='Provera dostupnih izdanja…';const repository=repo();
   for(const i of items){const a=section.querySelector(`[data-file="${i.file}"]`);a.removeAttribute('href');a.setAttribute('aria-disabled','true');section.querySelector(`[data-meta="${i.file}"]`).textContent='Provera dostupnosti…';}
   if(!/^[\w.-]+\/[\w.-]+$/.test(repository)){status.textContent='Repozitorijum nije podešen.';return;}
   const get=async suffix=>{const r=await fetch(`https://api.github.com/repos/${repository}/releases/${suffix}`,{cache:'no-store',signal:AbortSignal.timeout(12000)});if(!r.ok)throw Error(String(r.status));return r.json();};
   const results=await Promise.allSettled([get('latest'),get('tags/apk-latest')]);if(id!==request||!section.isConnected)return;
   let count=0;
   for(const i of items){const r=results[i.file.endsWith('.apk')?1:0];const release=r.status==='fulfilled'?r.value:null;const asset=release?.assets?.find(a=>a.name===i.file);const a=section.querySelector(`[data-file="${i.file}"]`), meta=section.querySelector(`[data-meta="${i.file}"]`);const expected=`https://github.com/${repository}/releases/download/`;
    if(asset?.browser_download_url?.startsWith(expected)&&asset.browser_download_url.endsWith('/'+i.file)){a.href=asset.browser_download_url;a.removeAttribute('aria-disabled');meta.textContent=[i.file.endsWith('.apk')?(release.name||'Android izdanje').replace(/AutoDesk/gi,'MotorCore OS'):release.tag_name,size(asset.size),new Date(asset.updated_at||release.published_at).toLocaleDateString('sr-Latn-RS')].join(' · ');count++;}else{meta.textContent=r.status==='rejected'?'Provera nije uspela.':'Izdanje još nije dostupno.';}}
   status.textContent=count===3?'Sva izdanja su dostupna.':count?'Neka izdanja trenutno nisu dostupna.':'Izdanja nisu dostupna. Proverite internet ili pokušajte ponovo.';
  }
  section.querySelector('[data-dl-refresh]').onclick=refresh;refresh();
 }
 globalThis.AutoDeskDownloads={render};
})();
