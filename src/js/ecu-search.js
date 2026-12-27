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
    counts.append(el('span','vs-card-chip vs-card-chip-primary',`${row.catalogs.size} kataloških brojeva`));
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
    host.append(el('h3','','Pretraga računara'),info,label,input,status,results,more);document.querySelector('#content').replaceChildren(host);prepareContentMotion('ecu-search');
    let rows;
    try {rows=await load();} catch(e){if(!host.isConnected)return;info.textContent='Baza računara nije dostupna. '+e.message;const retry=el('button','btn','Pokušaj ponovo');retry.onclick=()=>{if(host.isConnected)render();};host.append(retry);return;}
    if(!host.isConnected)return;
    info.textContent=rows.length.toLocaleString('sr-Latn')+' '+srCount(rows.length,'zapis','zapisa','zapisa')+' · baza računara';input.disabled=false;
    const overview=el('section','ecu-start-overview');
    const metrics=el('div','ecu-start-metrics');
    const unique=key=>new Set(rows.map(r=>normalize(r.row[key])).filter(v=>v&&v!=='UNKNOWN'&&v!=='NA')).size;
    for(const [name,count] of [['Zapisi u bazi',rows.length],['Bosch brojevi',unique('bosch_number')],['Kataloški brojevi',unique('catalog_number')]]){
      const metric=el('div','stat');metric.append(el('span','subtle',name),el('strong','',count.toLocaleString('sr-Latn')));metrics.append(metric);
    }
    const guide=el('div','ecu-start-guide');guide.append(el('h4','','Brza pretraga'),el('p','subtle','Unesi ceo broj ili njegov deo. Razmaci i crtice nisu obavezni.'));
    const examples=el('div','ecu-start-examples');
    for(const key of ['bosch','catalog']){
      const sample=rows.find(r=>r[key]);if(!sample)continue;
      const value=sample.row[key==='bosch'?'bosch_number':'catalog_number'];
      const b=el('button','secondary',value);b.type='button';b.onclick=()=>{input.value=value;refresh();input.focus();};examples.append(b);
    }
    guide.append(examples);const scanGuide=el('div','ecu-start-guide');scanGuide.append(el('h4','','Pretraga pomoću barkoda'),el('p','subtle','Klikni na ikonicu barkoda u polju za pretragu. Na računaru učitaj fotografiju, a na telefonu koristi kameru ili fotografiju oznake.'));
    const guides=el('div','ecu-start-guides');guides.append(guide,scanGuide);overview.append(metrics,guides);status.after(overview);
    let found=[], shown=0, timer;
    function next(){const fragment=document.createDocumentFragment();found.slice(shown,shown+80).forEach((row,i)=>{const item=card(row);if(i<8){item.classList.add('vs-result-enter');item.style.setProperty('--vs-delay',`${i*24}ms`);}fragment.append(item);});results.append(fragment);shown=Math.min(shown+80,found.length);more.hidden=shown>=found.length;more.textContent=`Prikaži još (${found.length-shown})`;}
    function refresh(){results.replaceChildren();shown=0;more.hidden=true;const q=normalize(input.value);overview.hidden=!!q;status.hidden=!q;if(!q){status.textContent='';return;}found=groupResults(search(rows,q));status.textContent=found.length?`${found.length.toLocaleString('sr-Latn')} ${srCount(found.length,'pronađen računar','pronađena računara','pronađenih računara')}`:'Nema pronađenih računara.';next();}
    input.addEventListener('input',()=>{clearTimeout(timer);timer=setTimeout(()=>{if(host.isConnected)refresh();},120);});more.onclick=next;const tools=EcuLabel.controls(host,{rows,onResult:value=>{input.value=value;refresh();}});refresh();
  }
  return {render, index, search, groupResults, lookup:async q=>search(await load(),q).filter(r=>normalize(r.bosch_number)===normalize(q))};
})();
if(typeof module !== 'undefined' && module.exports) module.exports=EcuSearch;
