'use strict';
const {ipcRenderer,contextBridge}=require('electron');
if(process.isMainFrame){
 contextBridge.exposeInMainWorld('AutoDeskCredentials', {get:key=>ipcRenderer.invoke('photo:credential','get',key),set:(key,value)=>ipcRenderer.invoke('photo:credential','set',key,value),remove:key=>ipcRenderer.invoke('photo:credential','remove',key)});
 let host, root, state={phase:'idle'}, hidden=false;
 const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text)n.textContent=text;if(cls)n.className=cls;return n;};
 const shortVersion=version=>String(version);
 const mb=n=>Number.isFinite(n)?(n/1048576).toFixed(1)+' MB':'—';
 function render(){
   if(!root)return;
   const existing=root.querySelector('.overlay');
   if(existing && state.phase==='downloading' && existing.dataset.phase==='downloading' && !hidden){const percent=Math.max(0,Math.min(100,Number(state.percent)||0));existing.querySelector('progress').value=percent;existing.querySelector('.stats span').textContent=mb(state.transferred)+' / '+mb(state.total);existing.querySelector('.stats strong').textContent=Math.floor(percent)+'%';existing.querySelector('.speed').textContent=mb(state.speed)+'/s';return;}
   existing?.remove();
   if(state.phase==='idle'||hidden)return;
   const overlay=el('div','','overlay'), panel=el('section','','panel');
   overlay.dataset.phase=state.phase;
   panel.append(el('div',({checking:'↻',available:'↓',downloading:'↓',ready:'✓',current:'✓',error:'!'})[state.phase]||'↻','symbol'+(['checking','downloading'].includes(state.phase)?' active':'')));
   panel.setAttribute('role','dialog');panel.setAttribute('aria-modal','true');panel.setAttribute('aria-label','Ažuriranje aplikacije');
   const headings={checking:'Provera ažuriranja',available:'Novo ažuriranje je dostupno',downloading:'Preuzimanje ažuriranja',ready:'Ažuriranje je spremno',current:'Imate najnoviju verziju',error:'Ažuriranje nije uspelo'};
   panel.append(el('div','MOTORCOREOS / AŽURIRANJE','brand'),el('h2',headings[state.phase]||'Ažuriranje'));
   const messages={checking:'Proveravamo dostupnost nove verzije…',available:'Dostupan je novi desktop build '+shortVersion(state.version)+'.',downloading:'Desktop build '+shortVersion(state.version)+' se preuzima.',ready:'Sačuvajte otvoreni rad pre ponovnog pokretanja aplikacije.',current:'Nema dostupnih novih ažuriranja.',error:state.detail||'Pokušajte ponovo kasnije.'};
   panel.append(el('p',messages[state.phase]));
   if(state.phase==='downloading'){
     const percent=Math.max(0,Math.min(100,Number(state.percent)||0));
     const line=el('div','','stats');line.append(el('span',mb(state.transferred)+' / '+mb(state.total)),el('strong',Math.floor(percent)+'%'));panel.append(line);
     const bar=el('progress');bar.max=100;bar.value=percent;bar.setAttribute('aria-label','Napredak preuzimanja');panel.append(bar,el('p',mb(state.speed)+'/s','speed'));
   }
   const actions=el('div','','actions');
   const button=(label,action,primary=false)=>{const b=el('button',label,primary?'primary':'');b.onclick=()=>{if(action==='hide'){hidden=true;render();}else ipcRenderer.send('update:action',action);};actions.append(b);};
   if(state.phase==='available'){button('Kasnije','dismiss');button(state.portable?'Otvori preuzimanje':'Preuzmi','download',true);}
   else if(state.phase==='ready'){button('Kasnije','hide');button('Restartuj i instaliraj','install',true);}
   else if(['current','error'].includes(state.phase))button('Zatvori','dismiss',true);
   panel.append(actions);overlay.append(panel);root.append(overlay);
 }
 ipcRenderer.on('update:state',(_e,next)=>{if(next.phase!==state.phase||next.phase==='ready')hidden=false;state=next;render();});
 window.addEventListener('DOMContentLoaded',()=>{
   ipcRenderer.invoke('app:version').then(version=>{
     const label=document.getElementById('appVersion');
     if(label&&version){label.textContent=shortVersion(version);label.hidden=false;}
   }).catch(e=>console.warn('App version:',e.message));
   host=document.createElement('div');host.style.cssText='position:fixed;inset:0;z-index:2147483647;pointer-events:none';root=host.attachShadow({mode:'closed'});
   const css=el('style');css.textContent=` :host{font-family:var(--f-body,system-ui,sans-serif)}.overlay{position:absolute;inset:0;display:grid;place-items:center;background:#05070dcc;pointer-events:auto;box-sizing:border-box;padding:max(16px,env(safe-area-inset-top)) max(16px,env(safe-area-inset-right)) max(16px,env(safe-area-inset-bottom)) max(16px,env(safe-area-inset-left));overflow:auto}.panel{box-sizing:border-box;width:min(100%,440px);min-width:0;max-height:100%;overflow:auto;background:var(--card,#0d111b);color:var(--text,#f4f5f7);border:1px solid var(--line-strong,#303541);border-radius:var(--ui-radius,8px);padding:clamp(16px,5vw,26px);box-shadow:0 20px 60px #0009}.brand{font-size:10px;letter-spacing:.15em;color:var(--gold,#ffba08);font-weight:700}h2{font:700 26px/1.1 var(--f-display,system-ui,sans-serif);margin:12px 0;color:inherit}p{font-size:14px;line-height:1.5;color:var(--muted,#9da4b2);overflow-wrap:anywhere}.stats,.actions{display:flex;flex-wrap:wrap;justify-content:space-between;gap:10px;align-items:center}.stats{font-size:13px;margin-top:16px}progress{width:100%;height:12px;accent-color:var(--gold,#ffba08);margin-top:8px}.speed{font-size:12px;margin-top:6px}.actions{justify-content:flex-end;margin-top:18px}button{font:700 14px var(--f-body,system-ui,sans-serif);min-height:44px;padding:10px 15px;border-radius:var(--ui-radius,8px);border:1px solid var(--line-strong,#303541);background:var(--card-hi,#141925);color:var(--text,#f4f5f7);cursor:pointer}button.primary{background:var(--gold,#ffba08);border-color:var(--gold,#ffba08);color:#101015}button:focus-visible{outline:2px solid var(--gold,#ffba08);outline-offset:3px}@media(max-width:420px){.actions{display:grid;grid-template-columns:1fr;width:100%}.actions:empty{display:none}button{width:100%}}
.overlay{background:#080a10a8;backdrop-filter:blur(7px);animation:fade .2s ease-out}.panel{position:relative;overflow:auto;border-radius:var(--ui-radius,8px);padding:28px;box-shadow:0 24px 80px #0008;animation:enter .32s cubic-bezier(.2,.8,.2,1)}.panel::before{content:'';position:absolute;inset:0 0 auto;height:3px;background:var(--site-accent-line,linear-gradient(90deg,#9d0208,#f48c06,#ffcf4a))}.symbol{width:56px;height:56px;display:grid;place-items:center;border:1px solid var(--line-strong);border-radius:14px;background:var(--card-hi);color:var(--gold);font-size:29px;margin-bottom:18px}.symbol.active{animation:pulse 1.8s ease-in-out infinite}.brand{color:var(--gold);letter-spacing:.14em}h2{font-size:30px}p{margin:10px 0 18px}.stats{font-variant-numeric:tabular-nums}.stats strong{font-size:22px;color:var(--gold)}progress{appearance:none;border:0;border-radius:20px;overflow:hidden;background:var(--line,#303541);height:9px}progress::-webkit-progress-bar{background:var(--line,#303541);border-radius:20px}progress::-webkit-progress-value{background:var(--site-accent-line,linear-gradient(90deg,#9d0208,#f48c06,#ffcf4a));border-radius:20px;transition:width .35s ease}progress:indeterminate{animation:pulse 1.5s infinite}button{transition:transform .15s,filter .15s}button:hover{filter:brightness(1.12);transform:translateY(-1px)}button:active{transform:translateY(1px)}button.primary{background:var(--accent,#b91e2c);border-color:var(--accent,#b91e2c);color:#fff}@keyframes fade{from{opacity:0}to{opacity:1}}@keyframes enter{from{opacity:0;transform:translateY(12px) scale(.97)}to{opacity:1;transform:none}}@keyframes pulse{50%{opacity:.65;transform:scale(.96)}}@media(prefers-reduced-motion:reduce){*,*::before{animation:none!important;transition:none!important}}@media(max-height:450px){.panel{max-height:100%;overflow:auto}}
/* Unified update glass: one blurred backdrop, one translucent surface. */
.overlay{background:rgba(8,10,16,.28);backdrop-filter:blur(24px);-webkit-backdrop-filter:blur(24px)}
.panel{background:color-mix(in srgb,var(--text,#f4f5f7) 5%,transparent);border:1px solid color-mix(in srgb,var(--text,#f4f5f7) 15%,transparent);box-shadow:none;border-radius:14px;padding:clamp(18px,5vw,28px)}
.panel::before{display:none}.symbol{background:transparent;border:0;color:var(--accent,#c92c40);margin-bottom:8px}.brand{color:var(--muted,#9da4b2)}.mc-brand-core{color:var(--accent,#c92c40)}
.stats strong{color:inherit}progress{height:4px;background:color-mix(in srgb,var(--text,#f4f5f7) 15%,transparent);accent-color:var(--accent,#c92c40)}progress::-webkit-progress-bar{background:transparent}progress::-webkit-progress-value{background:var(--accent,#c92c40)}progress::-moz-progress-bar{background:var(--accent,#c92c40)}
button{background:color-mix(in srgb,var(--text,#f4f5f7) 4%,transparent);border-color:color-mix(in srgb,var(--text,#f4f5f7) 16%,transparent)}button.primary{background:color-mix(in srgb,var(--accent,#c92c40) 26%,transparent);border-color:var(--accent,#c92c40);color:var(--text,#f4f5f7)}button:focus-visible{outline-color:var(--accent,#c92c40)}
@supports not (backdrop-filter:blur(24px)){.panel{background:var(--card,#20232a)}}

`;
   root.append(css);document.body.append(host);render();ipcRenderer.send('update:request');
 });
}
