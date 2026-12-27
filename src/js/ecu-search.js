'use strict';
const EcuSearch = (() => {
  const srCount = (n, one, few, many) => { const v = Math.abs(Number(n)); return v % 100 >= 11 && v % 100 <= 14 ? many : v % 10 === 1 ? one : v % 10 >= 2 && v % 10 <= 4 ? few : many; };
  let pending;
  const normalize = v => String(v ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const present = v => v && !/^(UNKNOWN|N\/A|-+)$/i.test(String(v).trim());
  const index = rows => rows.map(row => ({row, catalog: present(row.catalog_number) ? normalize(row.catalog_number) : '', bosch: present(row.bosch_number) ? normalize(row.bosch_number) : ''}));
  function search(rows, query) {
    const q = normalize(query);
    if (!q) return [];
    const exact = [], partial = [];
    for (const r of rows) {
      if (r.catalog === q || r.bosch === q) exact.push(r.row);
      else if (r.catalog.includes(q) || r.bosch.includes(q)) partial.push(r.row);
    }
    return exact.concat(partial);
  }
  globalThis.addEventListener?.('autodesk-catalog-sync', () => {pending=null;});
  const load = () => pending ||= (async () => {
    if(globalThis.loadAutoDeskCatalog) return index(await globalThis.loadAutoDeskCatalog('ecu_database.json',r=>Array.isArray(r)&&r.length>0&&'bosch_number' in r[0]));
    const response = await fetch(new URL('./data/ecu_database.json', document.baseURI), {credentials:'omit'});
    if (!response.ok) throw Error('HTTP ' + response.status);
    const rows = await response.json();
    if (!Array.isArray(rows) || !rows.length || !('bosch_number' in rows[0])) throw Error('Neispravan format baze');
    return index(rows);
  })().catch(e => {pending = null; throw e;});
  const el = (tag, cls, text) => {const n = document.createElement(tag); if(cls) n.className=cls; if(text != null)n.textContent=text; return n;};
  // Keep each Bosch number and ECU designation separate; preserve catalog-to-make links.
  function groupResults(rows) {
    const groups=new Map();
    for(const row of rows){
      const key=JSON.stringify([normalize(row.bosch_number),String(row.ecu_name??'').replace(/\s+/g,'').toUpperCase()]);
      if(!groups.has(key))groups.set(key,{...row,catalogs:new Map()});
      const g=groups.get(key), catalog=present(row.catalog_number)?normalize(row.catalog_number):'';
      if(!g.catalogs.has(catalog))g.catalogs.set(catalog,{number:row.catalog_number,makes:new Map()});
      const c=g.catalogs.get(catalog);c.makes.set(String(row.vehicle_make??'').trim().toUpperCase(),row.vehicle_make);
    }
    return [...groups.values()];
  }
  function card(row) {
    const item = el('article','vs-card ecu-result-card');
    const head=el('div','vs-vehicle-header');
    const mark=(typeof EcuBrandLogos!=='undefined' && EcuBrandLogos.create)
      ? EcuBrandLogos.create('BOSCH')
      : el('span','vs-ecu-mark','B');
    mark?.classList?.add('vs-ecu-mark');
    if(mark && mark.tagName==='IMG') mark.alt='Bosch';
    const identity=el('div','vs-vehicle-identity');
    identity.append(el('span','vs-card-kicker','Bosch ECU'),el('h4','',present(row.ecu_name)?row.ecu_name:'Naziv nije naveden'));
    const counts=el('div','vs-card-counts');
    counts.append(el('span','vs-card-chip vs-card-chip-primary',`${row.catalogs.size} ${srCount(row.catalogs.size,'kataloški broj','kataloška broja','kataloških brojeva')}`));
    head.append(mark,identity,counts);item.append(head);
    const details=el('dl','vs-details vs-bosch-number');
    const block=el('div');block.append(el('dt','','Bosch broj'),el('dd','',present(row.bosch_number)?row.bosch_number:'Nije navedeno'));details.append(block);
    item.append(details);
    const list=el('div','ecu-catalog-list');
    for(const c of row.catalogs.values()){
      const d=el('dl','vs-details');
      for(const [label,value] of [['Kataloški broj',c.number],['Marka',[...c.makes.values()].filter(present).join(' / ')]]){
        const b=el('div');b.append(el('dt','',label),el('dd','',present(value)?value:'Nije navedeno'));d.append(b);
      }
      list.append(d);
    }
    item.append(list);return item;
  }
  async function render() {
    const host=el('section','vs-host ecu-search-host mc-catalog-page'), info=el('p','subtle','Učitavanje baze računara…'), label=el('label','vs-search-label','Kataloški ili Bosch broj'), input=el('input','vs-result-search'), status=el('p','subtle ecu-search-status'), results=el('div','vs-results'), more=el('button','btn ecu-more','Prikaži još');
    input.type='search';input.id='ecu-number-query';label.htmlFor=input.id;input.placeholder='Npr. 0281010001 ili 038 906 018 FB';input.autocomplete='off';input.spellcheck=false;input.disabled=true;status.setAttribute('role','status');more.type='button';more.hidden=true;
    const hero=el('div','ecu-search-hero');
    hero.hidden=true;
    host.classList.add('ecu-search-idle');host.append(hero,info,label,input,status,results,more);document.querySelector('#content').replaceChildren(host);prepareContentMotion('ecu-search');
    let rows;
    try {rows=await load();} catch(e){if(!host.isConnected)return;info.textContent='Baza računara nije dostupna. '+e.message;const retry=el('button','btn','Pokušaj ponovo');retry.onclick=()=>{if(host.isConnected)render();};host.append(retry);return;}
    if(!host.isConnected)return;
    info.textContent=rows.length.toLocaleString('sr-Latn')+' '+srCount(rows.length,'zapis','zapisa','zapisa')+' · baza računara';input.disabled=false;
    const overview=el('section','ecu-start-overview');
    const metrics=el('div','ecu-start-metrics');
    const unique=key=>new Set(rows.map(r=>normalize(r.row[key])).filter(v=>v&&v!=='UNKNOWN'&&v!=='NA')).size;
    for(const [name,count] of [['zapisa',rows.length],['Bosch brojeva',unique('bosch_number')],['kataloških brojeva',unique('catalog_number')]]){
      const metric=el('span','ecu-inline-metric');metric.append(el('strong','',count.toLocaleString('sr-Latn')),document.createTextNode(' '+name));metrics.append(metric);
    }
    const guides=el('div','ecu-start-guides');
    for(const [name,description,path] of [['Ručna pretraga','Unesi ceo broj ili njegov deo. Razmaci i crtice nisu obavezni.','<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M7 10h1m3 0h1m3 0h1M7 14h10"/>'],['Skeniranje barkoda','Koristi ikonicu u polju za pretragu za kameru ili fotografiju oznake.','<path d="M3 8V4h4m10 0h4v4M3 16v4h4m10 0h4v-4M7 8v8m3-8v8m4-8v8m3-8v8"/>']]){
      const guide=el('div','ecu-start-guide'),icon=el('span','ecu-guide-icon');icon.innerHTML='<svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true">'+path+'</svg>';guide.append(icon,el('h4','',name),el('p','subtle',description));guides.append(guide);
    }
    overview.append(metrics,guides);status.after(overview);info.hidden=true;
    let found=[], shown=0, timer, lastQuery='', initialized=false;
    const reduced=()=>globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const animate=(node,frames,options)=>{if(!reduced()&&node?.animate) return node.animate(frames,options);};
    const moving=new Map();
    function morph(nodes,change){
      const before=nodes.map(n=>[n,n.getBoundingClientRect()]);
      for(const n of nodes){moving.get(n)?.cancel();moving.delete(n);}
      change();
      for(const [n,a] of before){const b=n.getBoundingClientRect();if(!a.width||!b.width)continue;
        const dx=a.left-b.left,dy=a.top-b.top,sx=a.width/b.width;
        if(Math.abs(dx)+Math.abs(dy)+Math.abs(sx-1)<.01)continue;
        const motion=animate(n,[{transformOrigin:'top left',transform:`translate(${dx}px,${dy}px) scaleX(${sx})`},{transformOrigin:'top left',transform:'none'}],{duration:440,easing:'cubic-bezier(.22,1,.36,1)'});
        if(motion){moving.set(n,motion);motion.onfinish=()=>{if(moving.get(n)===motion)moving.delete(n);};}
      }
    }
    const reveals=new Map();
    function reveal(n,delay=0){reveals.get(n)?.cancel();const a=animate(n,[{opacity:0,transform:'translateY(8px)'},{opacity:1,transform:'none'}],{duration:460,delay,easing:'cubic-bezier(.22,1,.36,1)',fill:'both'});if(a){reveals.set(n,a);a.onfinish=()=>{if(reveals.get(n)===a){reveals.delete(n);a.cancel();}};}}
    function clearReveals(){for(const a of reveals.values())a.cancel();reveals.clear();host.querySelectorAll('.ecu-motion-ghost').forEach(n=>n.remove());}
    function dismiss(n){if(reduced()||n.hidden||!n.animate)return;const r=n.getBoundingClientRect();if(!r.width||!r.height)return;
      const ghost=n.cloneNode(true);ghost.setAttribute('aria-hidden','true');ghost.inert=true;ghost.classList.add('ecu-motion-ghost');Object.assign(ghost.style,{position:'fixed',left:r.left+'px',top:r.top+'px',width:r.width+'px',height:r.height+'px',margin:'0',pointerEvents:'none',zIndex:'2'});host.append(ghost);
      const a=animate(ghost,[{opacity:1,transform:'none'},{opacity:0,transform:'translateY(-8px)'}],{duration:160,easing:'ease-in',fill:'forwards'});if(a){a.onfinish=()=>ghost.remove();a.oncancel=()=>ghost.remove();}else ghost.remove();
    }
    function next(){const fragment=document.createDocumentFragment();found.slice(shown,shown+80).forEach((row,i)=>{const item=card(row);if(i<8){item.classList.add('ecu-result-motion');item.style.setProperty('--vs-delay',`${i*35}ms`);}fragment.append(item);});results.append(fragment);shown=Math.min(shown+80,found.length);more.hidden=shown>=found.length;more.textContent=`Prikaži još (${found.length-shown})`;}
    function refresh(){
      const q=normalize(input.value);if(initialized&&q===lastQuery)return;
      const switched=initialized&&!!q!==!!lastQuery;
      if(switched){clearReveals();if(q){dismiss(hero);dismiss(overview);}}
      const change=()=>{overview.hidden=!!q;hero.hidden=true;host.classList.toggle('ecu-search-idle',!q);status.hidden=!q;};
      if(switched&&!reduced())morph([label,input.closest('.ecu-query-wrap')||input],change);else change();
      results.replaceChildren();shown=0;more.hidden=true;lastQuery=q;initialized=true;
      if(!q){status.textContent='';found=[];if(switched||!q){reveal(hero,120);reveal(overview,180);}return;}
      found=groupResults(search(rows,q));status.textContent=found.length?`${found.length.toLocaleString('sr-Latn')} ${srCount(found.length,'pronađen računar','pronađena računara','pronađenih računara')}`:'Nema pronađenih računara.';if(switched)reveal(status,65);next();
    }
    input.addEventListener('input',()=>{clearTimeout(timer);timer=setTimeout(()=>{if(host.isConnected)refresh();},450);});input.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();clearTimeout(timer);if(host.isConnected)refresh();}});more.onclick=next;const tools=EcuLabel.controls(host,{rows,onResult:value=>{clearTimeout(timer);input.value=value;refresh();}});refresh();
  }
  return {render, index, search, groupResults, lookup:async q=>search(await load(),q).filter(r=>normalize(r.bosch_number)===normalize(q))};
})();
if(typeof module !== 'undefined' && module.exports) module.exports=EcuSearch;
