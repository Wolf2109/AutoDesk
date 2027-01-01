'use strict';
const VehicleSearch = (() => {
  const srCount = (n, one, few, many) => { const v = Math.abs(Number(n)); return v % 100 >= 11 && v % 100 <= 14 ? many : v % 10 === 1 ? one : v % 10 >= 2 && v % 10 <= 4 ? few : many; };
  let pending, outsideMenuController;
  globalThis.addEventListener?.('autodesk-catalog-sync', () => {pending=null;});
  const collator=new Intl.Collator('sr-Latn',{numeric:true});
  // Display order shared by Flex and FoxFlash; keep original mode labels.
  const modeOrder=['OBD','OBD_FULL','BENCH','BOOT','BOOT_GLITCH','EMFI'];
  const modeRank=m=>{const i=modeOrder.indexOf(m);return i<0?modeOrder.length:i;};
  const orderedModes=value=>[...new Set(String(value||'').split(',').map(x=>x.trim().toUpperCase()).map(x=>x==='OBD2'?'OBD':x).filter(Boolean))].sort((a,b)=>modeRank(a)-modeRank(b)||collator.compare(a,b));
  const validCatalog = r=>Array.isArray(r)&&r.length>0&&!!r[0].brand_name;
  const year = v=>/^\d{4}$/.test(String(v??''))&&Number(v)>0?Number(v):null;
  const normalizeRow = r=>({ ...r, Brand:r.brand_name, Model:r.model_name, Version:r.version_name, Type:r.vehicle_type, Engine:r.engine_model, 'Engine type':r.engine_code, Fuel:r.fuel, 'Power(PS)':r.engine_power_ps, 'Power(KW)':r.engine_power_kw, 'Ecu maker':r.ecu_maker, 'Ecu model':r.ecu_name, 'MCU Type':r.type_of_ecu, 'Connection mode':r.working_modes, 'FoxFlash mode':r.FoxFlash_Connection, 'FoxFlash confirmed':r.FoxFlash_Confirmed, ProductionStart:year(r.produced_from_year), ProductionEnd:year(r.produced_to_year), ProductionOngoing:null });
  const load = () => pending ||= (async () => {
    if(globalThis.loadAutoDeskCatalog) return (await globalThis.loadAutoDeskCatalog('vehicles-database.json', validCatalog)).map(normalizeRow);
    const url = globalThis.VEHICLE_DATABASE_URL;
    let response;
    try { response = await fetch(url, {credentials:'omit'}); }
    catch (_) { throw Error('Mrežna greška ili CORS zabrana: ' + url); }
    if (!response.ok) throw Error('HTTP ' + response.status + ': ' + url);
    let rows;
    try { rows = await response.json(); }
    catch (_) { throw Error('Server nije vratio validan JSON: ' + url); }
    if (!validCatalog(rows)) throw Error('Neispravan format baze: ' + url);
    return rows.map(normalizeRow);
  })().catch(e=>{pending=null;throw e;});
  const unique = (rows,key) => [...new Set(rows.map(r=>r[key] || ''))].sort(collator.compare);
  function generationPeriod(rows, version){
    const matches=rows.filter(r=>(r.Version||'')===version && Number.isFinite(r.ProductionStart));
    if(!matches.length)return {ProductionStart:null,ProductionEnd:null,ProductionOngoing:null};
    return {ProductionStart:Math.min(...matches.map(r=>r.ProductionStart)),ProductionEnd:matches.some(r=>r.ProductionEnd==null)?null:Math.max(...matches.map(r=>r.ProductionEnd)),ProductionOngoing:null};
  }
  function generationOptions(rows){
    const periods=new Map();
    for(const r of rows){const v=r.Version||'';if(!periods.has(v))periods.set(v,Infinity);if(Number.isFinite(r.ProductionStart))periods.set(v,Math.min(periods.get(v),r.ProductionStart));}
    return [...periods.keys()].sort((a,b)=>periods.get(a)-periods.get(b)||collator.compare(a,b));
  }
  const period = r => r.ProductionStart == null ? (r.ProductionEnd == null ? '' : `→ - ${r.ProductionEnd}`) : r.ProductionEnd == null || r.ProductionOngoing === true ? `${r.ProductionStart} →` : r.ProductionStart === r.ProductionEnd ? String(r.ProductionStart) : `${r.ProductionStart}–${r.ProductionEnd}`;
  const name = v => !v || /^-+$/.test(v) ? 'Nije navedena' : v;
  const el = (tag,cls,txt) => {const n=document.createElement(tag); if(cls)n.className=cls;if(txt!=null)n.textContent=txt;return n;};
  // Optional Flex usage percentages; missing values are not zero.
  function usageEntries(row){
    const raw=row.usage_stats;
    if(!raw||typeof raw!=='object')return [];
    return ['OBD','BENCH','BOOT'].filter(m=>typeof raw[m]==='number'&&Number.isFinite(raw[m])&&raw[m]>=0&&raw[m]<=100).map(m=>[m,raw[m]]);
  }
  function showUsage(host, row, entries, trigger){
    host.querySelector('.vs-usage-dialog')?.remove();
    const dialog=el('dialog','pitDialog vs-usage-dialog');
    dialog.setAttribute('aria-labelledby','vs-usage-title');
    const head=el('div','pitDialogHead'), title=el('div');
    const h=el('h2','','Statistika korišćenja');h.id='vs-usage-title';
    title.append(el('span','vs-card-kicker','MAGICMOTORSPORT FLEX'),h);
    const close=el('button','pitClose');close.innerHTML='<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6L18 18M18 6L6 18"/></svg>';close.type='button';close.setAttribute('aria-label','Zatvori statistiku');close.onclick=()=>dialog.close();
    head.append(title,close);
    const body=el('div','pitDialogBody vs-usage-body');
    const identity=el('div','vs-usage-identity'); identity.append(el('span','vs-card-kicker','ECU / RAČUNAR'),el('strong','vs-usage-ecu',[row['Ecu maker'],row['Ecu model']].filter(Boolean).join(' '))); body.append(identity); body.append(el('span','vs-usage-section-label','Načini povezivanja')); 
    const format=n=>n.toLocaleString('sr-Latn',{maximumFractionDigits:2})+'%';
    for(const [mode,value] of [...entries].sort((a,b)=>b[1]-a[1])){
      const item=el('div','vs-usage-item'), label=el('div','vs-usage-label');
      label.append(el('strong','vs-usage-mode',mode),el('strong','vs-usage-percent',format(value)));
      const track=el('div','vs-usage-track'), fill=el('span','vs-usage-fill');fill.style.width=value+'%';track.setAttribute('aria-hidden','true');track.append(fill);item.append(label,track);body.append(item);
    }
    dialog.append(head,body);host.append(dialog);
    dialog.addEventListener('close',()=>{dialog.remove();if(trigger.isConnected)trigger.focus();});
    dialog.addEventListener('click',e=>{if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();}});
    dialog.showModal();close.focus();
  }
  function picker(parent,label,items,display,choose,initial=null,logoFor=null){
    const wrap=el('div','vs-picker field'), lab=el('label','',label), input=el('input'), list=el('div','vs-options'), toggle=el('button','vs-toggle');
    toggle.innerHTML='<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
    const objectLabel=({Marka:'marku',Generacija:'generaciju'})[label]||label.toLocaleLowerCase();
    const id='vs-'+label; input.id=id;lab.htmlFor=id;input.type='search';input.placeholder='Izaberi ili pretraži '+objectLabel;input.autocomplete='off';input.setAttribute('role','combobox');input.setAttribute('aria-autocomplete','list');input.setAttribute('aria-controls',id+'-options');input.setAttribute('aria-expanded','false');toggle.type='button';toggle.setAttribute('aria-label','Prikaži '+objectLabel);toggle.setAttribute('aria-expanded','false');toggle.setAttribute('aria-controls',id+'-options');list.id=id+'-options';list.setAttribute('role','listbox');list.hidden=true;
    const selectedLogo=el('span','vs-selected-logo');selectedLogo.hidden=true;
    function updateLogo(){selectedLogo.replaceChildren();const img=logoFor&&committed!==null?logoFor(committed):null;selectedLogo.hidden=!img;if(img)selectedLogo.append(img);}
    let active=-1, matches=[], committed=initial, open=false;
    const normalize=v=>String(v).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase();
    function close(){open=false;wrap.classList.remove('is-open');input.setAttribute('aria-expanded','false');toggle.setAttribute('aria-expanded','false');input.removeAttribute('aria-activedescendant');list.hidden=true;input.value=committed===null?'':display(committed);updateLogo();}
    function select(v){committed=v;close();if(wrap.contains(document.activeElement))document.activeElement.blur();choose(v);}
    function show(q='',restoreSelection=true){for(const other of parent.querySelectorAll('.vs-picker.is-open'))if(other!==wrap)other.vsClose?.();matches=items.filter(v=>normalize(display(v)).includes(normalize(q)));active=-1;input.removeAttribute('aria-activedescendant');list.replaceChildren();for(const [i,v] of matches.entries()){const b=el('button','vs-option');const img=logoFor?.(v);if(img)b.append(img);b.append(el('span','',display(v)));b.id=id+'-option-'+i;b.type='button';b.tabIndex=-1;b.setAttribute('role','option');b.setAttribute('aria-selected',String(v===committed));b.onpointerdown=e=>{if(e.pointerType==='mouse')e.preventDefault();};b.onclick=()=>select(v);list.append(b);}if(!matches.length)list.append(el('p','subtle','Nema rezultata'));list.scrollTop=0;if(!open){open=true;list.hidden=false;wrap.classList.add('is-open');input.setAttribute('aria-expanded','true');toggle.setAttribute('aria-expanded','true');}const rect=wrap.getBoundingClientRect();wrap.classList.toggle('opens-up',window.innerHeight-rect.bottom<210&&rect.top>window.innerHeight-rect.bottom);list.style.setProperty('--vs-available',Math.max(90,Math.min(280,(wrap.classList.contains('opens-up')?rect.top:window.innerHeight-rect.bottom)-12))+'px');
      // Restore the committed option only when opening the full list, not while filtering.
      if(restoreSelection){
        const index=matches.indexOf(committed);
        const option=index>=0?list.children[index]:null;
        if(option){
          active=index;
          option.classList.add('vs-active');
          input.setAttribute('aria-activedescendant',option.id);
          const bounds=list.getBoundingClientRect(), item=option.getBoundingClientRect();
          list.scrollTop=Math.max(0,list.scrollTop+item.top-bounds.top-list.clientTop-(list.clientHeight-option.offsetHeight)/2);
        }
      }
    }
    input.onfocus=()=>{if(!open)show('');if(committed!==null)input.select();};
    input.onclick=()=>{if(!open)show('');};input.oninput=()=>show(input.value,false);
    // Desktop: opening the list also activates typing. On touch/mobile keep the
    // existing list-only arrow so opening it does not summon the keyboard.
    const desktopTyping=()=>window.matchMedia('(min-width: 761px) and (hover: hover) and (pointer: fine)').matches;
    toggle.onpointerdown=e=>{if(e.pointerType==='mouse')e.preventDefault();};
    toggle.onclick=()=>{
      if(open){if(document.activeElement===input)input.blur();close();return;}
      if(desktopTyping()){
        show('');
        input.focus({preventScroll:true});
        input.select();
      }else{
        if(document.activeElement===input)input.blur();
        show('');
      }
    };
    wrap.addEventListener('focusout',e=>{if(e.relatedTarget&&!wrap.contains(e.relatedTarget))close();});
    wrap.addEventListener('pointerdown',()=>{for(const other of parent.querySelectorAll('.vs-picker.is-open'))if(other!==wrap)other.vsClose?.();});
    wrap.vsClose=close;
    // Sledeći korak: na računaru se odmah može kucati, na telefonu se samo otvara lista.
    wrap.vsOpen=(focusInput=true)=>{show('');if(focusInput&&desktopTyping())input.focus({preventScroll:true});};
    wrap.vsType=()=>{if(desktopTyping())wrap.vsOpen();};
    input.onkeydown=e=>{if(e.key==='Escape'){e.preventDefault();close();return;}if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();if(!open)show('');if(!matches.length)return;active=active<0?(e.key==='ArrowDown'?0:matches.length-1):Math.max(0,Math.min(matches.length-1,active+(e.key==='ArrowDown'?1:-1)));[...list.children].forEach((b,i)=>b.classList.toggle('vs-active',i===active));input.setAttribute('aria-activedescendant',list.children[active].id);list.children[active]?.scrollIntoView({block:'nearest'});}if(e.key==='Enter'&&open){e.preventDefault();if(active>=0)select(matches[active]);else if(matches.length===1)select(matches[0]);}};
    const line=el('div','vs-input');line.append(selectedLogo,input,toggle);wrap.append(lab,line,list);parent.append(wrap);input.value=committed===null?'':display(committed);updateLogo();return wrap;
  }
  function groupECU(rows){
    const norm=v=>String(v??'').trim().replace(/\s+/g,' ').toUpperCase();
    const groups=new Map();
    for(const [i,row] of rows.entries()){
      const fields=['Ecu maker','Ecu model','MCU Type'].map(k=>norm(row[k]));
      const key=JSON.stringify(fields.every(v=>v&&!/^-+$/.test(v))?fields:[...fields,i]);
      if(!groups.has(key))groups.set(key,{rows:[],map:new Map()});
      const g=groups.get(key);g.rows.push(row);
      // Merge engine codes only when the engine, power, fuel and support are identical.
      const mode=orderedModes(row['Connection mode']).join(', ');
      const foxMode=orderedModes(row['FoxFlash mode']).join(', ');
      const foxConfirmed=row['FoxFlash confirmed'];
       const usage=usageEntries(row);
      const sig=JSON.stringify([norm(mode),norm(foxMode),foxConfirmed,row.ProductionStart,row.ProductionEnd,usage.length?row.ecu_type_id:null,usage]);
      if(!g.map.has(sig))g.map.set(sig,{row,codes:new Set(),support:[{mode,foxMode,foxConfirmed,usage,usageRow:row}]});
      const code=String(row['Engine type']||'').trim();if(known(engineCode(code))&&![...g.map.get(sig).codes].some(c=>engineCode(c)===engineCode(code)))g.map.get(sig).codes.add(code);
    }
    return [...groups.values()].map(g=>({rows:g.rows,engines:[...g.map.values()].map(e=>({...e,codes:[...e.codes].sort()}))}));
  }
  // Match engine aliases by rated PS and normalized engine code or name, within a vehicle.
  const engineNorm=v=>String(v??'').trim().toUpperCase();
  const engineCode=v=>engineNorm(v).replace(/[\s.\-]/g,'');
  const engineName=v=>engineNorm(v).replace(/\s+/g,'').replace(/(\d)\.(\d)/g,'$1.$2');
  const known=v=>v&&!/^(?:[-–—]+|0|N\/?A|UNKNOWN|NONE|NULL)$/.test(v);
  function groupEngines(rows){
    const parent=rows.map((_,i)=>i), index=new Map();
    function root(i){while(parent[i]!==i){parent[i]=parent[parent[i]];i=parent[i];}return i;}
    function join(a,b){a=root(a);b=root(b);if(a!==b)parent[b]=a;}
    rows.forEach((row,i)=>{
      const ps=Number(String(row['Power(PS)']??'').replace(',','.'));
      if(!Number.isFinite(ps)||ps<=0)return;
      const scope=JSON.stringify(['Brand','Model','Version','Type'].map(k=>String(row[k]??'')).concat(fuelGroup(row),ps,row.ProductionStart,row.ProductionEnd));
      const code=engineCode(row['Engine type']), name=engineName(row.Engine);
      for(const [kind,value] of [['code',code],['name',name]]){
        if(!known(value))continue;
        const key=JSON.stringify([scope,kind,value]);
        if(index.has(key))join(index.get(key),i);else index.set(key,i);
      }
    });
    const groups=new Map();
    rows.forEach((row,i)=>{
      const key=root(i);
      if(!groups.has(key))groups.set(key,{row,rows:[],codes:new Map(),kw:new Set(),fuels:new Set()});
      const g=groups.get(key);g.rows.push(row);
      const code=engineCode(row['Engine type']);if(known(code)&&!g.codes.has(code))g.codes.set(code,String(row['Engine type']).trim());
      const kw=Number(String(row['Power(KW)']??'').replace(',','.'));if(kw>0)g.kw.add(kw);
      if(row.Fuel)g.fuels.add(row.Fuel);
    });
    return [...groups.values()].map(g=>({...g,codes:[...g.codes.values()],modules:groupECU(g.rows)})).sort((a,b)=>collator.compare(String(a.row.Engine||''),String(b.row.Engine||''))||Number(a.row['Power(PS)'])-Number(b.row['Power(PS)']));
  }
  // Combine engine variants with exactly the same complete module set.
  function groupModuleSets(rows){
    const merged=new Map();
    for(const variant of groupEngines(rows)){
      const a=variant.row;
      const ids=variant.modules.map(m=>['Ecu maker','Ecu model','MCU Type'].map(k=>engineNorm(m.rows[0][k]).replace(/\s+/g,' ')));
      const valid=ids.length&&ids.every(id=>id.every(known));
      const key=JSON.stringify([a.Brand,a.Model,a.Version,a.Type,fuelGroup(a),ids.map(id=>JSON.stringify(id)).sort(),valid?null:merged.size]);
      if(!merged.has(key))merged.set(key,{row:a,variants:[],rows:[]});
      const g=merged.get(key);g.variants.push(variant);g.rows.push(...variant.rows);
    }
    return [...merged.values()].map(g=>({...g,modules:groupECU(g.rows)}));
  }
  const moduleRows=(rows,type)=>rows.filter(r=>String(r['MCU Type']).trim().toUpperCase()===(type==='ECU'?'ECM':type));
  const fuelGroup=r=>String(r.Fuel||'').trim()||'Unknown';
  const fuelLabels={Diesel:'Dizel',Petrol:'Benzin',Hybrid:'Hibrid',Electric:'Električni',Cng:'CNG',Lpg:'LPG',Bi_Fuel:'Dva goriva',Other_Fuel:'Ostalo',Ethanol:'Etanol',Unknown:'Nepoznato'};
  function brandLogo(id){if(!/^\d+$/.test(String(id??'')))return null;const img=el('img','vs-brand-logo');img.src='./brands/'+id+'.png';img.alt='';img.loading='lazy';img.onerror=()=>img.remove();return img;}
  // Tekst za pretragu se gradi samo jednom po zapisu (ranije: za svih ~17.000 redova na svaki taster).
  const SEARCH_KEYS=['Brand','Model','Version','Engine','Engine type','Ecu maker','Ecu model','Power(PS)','Power(KW)','Fuel','Connection mode','Tool','ProductionStart','ProductionEnd'];
  const haystacks=new WeakMap();
  const haystack=r=>{let h=haystacks.get(r);if(h===undefined){h=SEARCH_KEYS.map(k=>r[k]??'').join(' ').toLowerCase();haystacks.set(r,h);}return h;};
  const searchRows=(rows,query)=>{const terms=query.trim().toLowerCase().split(/\s+/).filter(Boolean);return rows.filter(r=>{const text=haystack(r);return terms.every(t=>text.includes(t));});};
  const categories=[['cars','Automobili i kombiji'],['trucks','Kamioni i autobusi'],['heavy','Teška mehanizacija'],['other','Ostala vozila']];
  function vehicleCategory(r){
    const t=String(r.Type||'').trim().toLowerCase();
    if(['car','lcv'].includes(t))return 'cars';
    if(['truck','bus'].includes(t))return 'trucks';
    if(t==='tractor')return 'heavy';
    if(t==='other' && !/^(argo|can-am|hisun|kymco|linhai|masai|polaris|segway|ski-doo)$/i.test(String(r.Brand||'').trim()))return 'heavy';
    return 'other';
  }
  async function render(){
    const content=document.querySelector('#content'); const host=el('section','vs-host mc-catalog-page mc-vehicle-catalog');const heading=el('h3','','Pretraga vozila');const info=el('p','subtle','Učitavanje baze vozila…');const filters=el('div','vs-filters');const results=el('div','vs-results');results.setAttribute('aria-label','Rezultati pretrage vozila');host.append(heading,info,filters,results);content.replaceChildren(host);prepareContentMotion('vehicle-search');
    let rows;
    try { rows=await load(); }
    catch(e) {
      if(!host.isConnected)return;
      info.textContent='Baza vozila nije dostupna. '+e.message;
      const retry=el('button','btn','Pokušaj ponovo');retry.type='button';retry.onclick=()=>{if(host.isConnected)render();};filters.append(retry);return;
    }
    if(!host.isConnected)return;info.textContent=`${unique(rows,'Brand').length} ${srCount(unique(rows,'Brand').length,'marka','marke','marki')} · ${rows.length.toLocaleString('sr-Latn')} ${srCount(rows.length,'zapis','zapisa','zapisa')} · baza vozila`;
    const tabs=el('div','vs-module-tabs'), search=el('input','vs-result-search'), searchLabel=el('label','vs-search-label','Pretraga ECU / TCM');
    search.type='search';search.id='vs-result-query';searchLabel.htmlFor=search.id;search.placeholder='Model ECU, oznaka motora, marka, model…';
    host.insertBefore(tabs,filters);host.insertBefore(searchLabel,filters);host.insertBefore(search,filters);
    let category='cars', type='ECU', brand=null, model=null, version=null, fuel=null, modelWrap,versionWrap;
    const categoryTabs=el('div','vs-category-tabs');host.insertBefore(categoryTabs,tabs);
    const cleanTab=b=>{for(const [k,v] of Object.entries({'background':'transparent','background-image':'none','border-color':'transparent','box-shadow':'none','filter':'none'}))b.style.setProperty(k,v,'important');return b;};
    const categoryButtons=categories.map(([id,label])=>{const b=el('button','vs-module-tab',label);b.type='button';b.onclick=()=>{if(category===id)return;category=id;brand=model=version=fuel=null;modelWrap=versionWrap=null;filters.replaceChildren();updateCategories();setup();};categoryTabs.append(cleanTab(b));return b;});
    function updateCategories(){categoryButtons.forEach((b,i)=>{const active=categories[i][0]===category;b.classList.toggle('is-active',active);b.setAttribute('aria-pressed',String(active));});const scoped=rows.filter(r=>vehicleCategory(r)===category);info.textContent=`${unique(scoped,'Brand').length} ${srCount(unique(scoped,'Brand').length,'marka','marke','marki')} · ${scoped.length.toLocaleString('sr-Latn')} ${srCount(scoped.length,'zapis','zapisa','zapisa')} · ${categories.find(c=>c[0]===category)[1]}`;}
    updateCategories();
    const moduleTypes=['ECU','TCM','ACM','OTHER'];
    const buttons=moduleTypes.map(t=>{const b=el('button','vs-module-tab',t==='OTHER'?'OSTALO':t);b.type='button';b.onclick=()=>{if(type!==t){type=t;updateModuleTabs();refresh();}};tabs.append(cleanTab(b));return b;});
    function updateModuleTabs(){buttons.forEach((b,i)=>{const active=moduleTypes[i]===type;b.classList.toggle('is-active',active);b.setAttribute('aria-pressed',String(active));});}
    const fuelTabs=el('div','vs-fuel-tabs');fuelTabs.hidden=true;host.insertBefore(fuelTabs,results);

    const intro=el('div','gain-start vehicle-start'), metrics=el('div','gain-inline-metrics'), guides=el('div','gain-guide-grid');
    for(const [title,description,path] of [
      ['Izbor vozila','Izaberi kategoriju, marku, model i generaciju vozila.','<path d="m5 17-1-5 2-5h12l2 5-1 5M4 12h16M7 17v2m10-2v2M7 15h2m6 0h2"/>'],
      ['Pretraga računara','Izaberi tip računara ili unesi oznaku motora, model ECU ili TCM računara.','<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 3v3m6-3v3M9 18v3m6-3v3M3 9h3m-3 6h3m12-6h3m-3 6h3"/>']]){
      const item=el('div','gain-guide-item'),icon=el('span','gain-guide-icon');
      icon.innerHTML='<svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+path+'</svg>';
      item.append(icon,el('h4','',title),el('p','subtle',description));guides.append(item);
    }
    intro.append(metrics,guides);host.insertBefore(intro,fuelTabs);info.hidden=true;
    function updateLanding(idle){
      const changed=host.classList.contains('vehicle-idle')!==idle;
      host.classList.toggle('vehicle-idle',idle);intro.hidden=!idle;results.hidden=idle;
      if(idle){const scoped=rows.filter(r=>vehicleCategory(r)===category);metrics.replaceChildren();for(const [n,label] of [[unique(scoped,'Brand').length,srCount(unique(scoped,'Brand').length,'marka','marke','marki')],[scoped.length,srCount(scoped.length,'zapis','zapisa','zapisa')]]){const metric=el('span');metric.append(el('strong','',n.toLocaleString('sr-Latn')),document.createTextNode(' '+label));metrics.append(metric);}}
      if(changed&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches){const target=idle?intro:results;target.animate?.([{opacity:0,transform:'translateY(6px)'},{opacity:1,transform:'none'}],{duration:280,easing:'ease-out'});}
    }
    function vehicleRows(){return rows.filter(r=>vehicleCategory(r)===category&&(brand===null||(r.Brand||'')===brand)&&(model===null||(r.Model||'')===model)&&(version===null||(r.Version||'')===version));}
    const MIN_QUERY=2, PAGE_SIZE=30, DEBOUNCE_MS=250;
    let timer=null, cache={key:null,found:null,groups:null};
    function computeGroups(q){
      // Grupisanje je najskuplji korak, pa se radi samo jednom i pamti dok se upit/filter ne promene.
      const key=JSON.stringify([category,type,brand,model,version,q]);
      if(cache.key!==key){const found=searchRows(moduleRows(vehicleRows(),type),q);cache={key,found,groups:groupModuleSets(found)};}
      return cache;
    }
    function refresh(){
      clearTimeout(timer);
      const q=search.value.trim(), complete=version!==null;
      updateLanding(!complete&&!q);
      if(!complete&&!q){fuelTabs.hidden=true;results.replaceChildren();return;}
      if(!complete&&q.length<MIN_QUERY){fuelTabs.hidden=true;results.replaceChildren(el('p','subtle',`Unesi bar ${MIN_QUERY} znaka.`));return;}
      fuelTabs.hidden=false;
      const {groups}=computeGroups(q);
      // Svaka grupa ima tačno jedno gorivo, pa se brojači po gorivu dobijaju iz istog grupisanja.
      const counts=new Map();for(const g of groups){const f=fuelGroup(g.row);counts.set(f,(counts.get(f)||0)+1);}
      const fuels=[...counts.keys()].sort((a,b)=>a.localeCompare(b));
      if(fuel!==null&&!fuels.includes(fuel))fuel=null;
      fuelTabs.replaceChildren();
      for(const f of fuels){const b=el('button','vs-module-tab vs-fuel-tab',(fuelLabels[f]||f)+' ('+counts.get(f)+')');b.type='button';b.classList.toggle('is-active',fuel===f);b.setAttribute('aria-pressed',String(fuel===f));b.onclick=()=>{fuel=fuel===f?null:f;refresh();};fuelTabs.append(b);}
      showResults(fuel===null?groups:groups.filter(g=>fuelGroup(g.row)===fuel));
    }
    // Pretraga se pokreće tek kad korisnik na trenutak prestane da kuca.
    search.oninput=()=>{clearTimeout(timer);timer=setTimeout(refresh,DEBOUNCE_MS);};
    search.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();refresh();}};
    outsideMenuController?.abort();outsideMenuController=new AbortController();
    document.addEventListener('pointerdown',e=>{if(!host.isConnected){outsideMenuController?.abort();return;}for(const wrap of filters.querySelectorAll('.vs-picker.is-open'))if(!wrap.contains(e.target))wrap.vsClose?.();},{signal:outsideMenuController.signal});
    function showResults(groups){
      results.replaceChildren();
      const stats=el('div','vs-result-stats');stats.setAttribute('role','status');for(const [count,label] of [[groups.length,srCount(groups.length,'Grupa računara','Grupe računara','Grupa računara')],[groups.reduce((n,g)=>n+g.variants.length,0),srCount(groups.reduce((n,g)=>n+g.variants.length,0),'Varijanta motora','Varijante motora','Varijanti motora')],[groups.reduce((n,g)=>n+g.rows.length,0),srCount(groups.reduce((n,g)=>n+g.rows.length,0),'Zapis','Zapisa','Zapisa')]]){const stat=el('div','vs-result-stat');stat.append(el('strong','',count.toLocaleString('sr-Latn')),el('span','',label));stats.append(stat);}results.append(stats);
      if(!groups.length){results.append(el('p','subtle','Nema rezultata za ovu pretragu.'));return;}
      // Prikazuje se samo prvih PAGE_SIZE kartica; ostale na zahtev (hiljade DOM kartica su usporavale prikaz).
      const list=el('div','vs-result-list');results.append(list);
      let shown=0, more=null;
      function renderMore(){
        const fragment=document.createDocumentFragment();
        groups.slice(shown,shown+PAGE_SIZE).forEach((g)=>{const card=groupCard(g);fragment.append(card);});list.append(fragment);
        shown=Math.min(groups.length,shown+PAGE_SIZE);
        more?.remove();more=null;
        if(shown<groups.length){more=el('button','btn',`Prikaži još (${groups.length-shown})`);more.type='button';more.onclick=renderMore;results.append(more);}
      }
      renderMore();
    }
    function groupCard(g){
      const detail=(grid,label,value,icon='')=>{const d=el('div',icon?`vs-detail-card ${icon}`:'vs-detail-card');if(icon.includes('vs-icon-connection')){const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('class','mc-connection-glyph');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');svg.innerHTML='<path d="M4 8h15l-4-4m4 4-4 4M20 16H5l4-4m-4 4 4 4" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>';d.append(svg);}d.append(el('dt','',label),el('dd','',value||'—'));grid.append(d);};
      const moduleState=module=>/\blocked\b/i.test(String(module.rows[0]['Ecu model']||''))?'locked':'normal';
      {
        const a=g.row,card=el('article','vs-card vs-engine-card');
        const head=el('div','vs-vehicle-header'), logo=brandLogo(a.brand_id), identity=el('div','vs-vehicle-identity');
        if(logo)head.append(logo);
        identity.append(el('span','vs-card-kicker',a.Brand||'Vozilo'),el('h4','',a.Model||'Model nije naveden'),el('span','vs-vehicle-generation',name(a.Version)));
        head.append(identity);
        const counts=el('div','vs-card-counts');
        counts.append(el('span','vs-card-chip vs-card-chip-primary',`${g.variants.length} ${srCount(g.variants.length,'varijanta motora','varijante motora','varijanti motora')} • ${g.modules.length} ${type.toLowerCase()} ${srCount(g.modules.length,'računar','računara','računara')}`));
        head.append(counts);
        card.append(head);

        const variants=el('div','vs-variant-grid');card.append(variants);
        for(const v of g.variants){
          const line=el('section','vs-variant-line');
          const lineTop=el('div','vs-engine-card-head');
          const titleWrap=el('div','vs-engine-title-wrap');
          titleWrap.append(el('strong','',v.row.Engine||'Motor nije naveden'));
          const powerText=[v.row['Power(PS)']&&v.row['Power(PS)']+' KS',[...v.kw].map(k=>k+' kW').join(' / ')].filter(Boolean).join(' • ');
          lineTop.append(titleWrap,el('span','vs-power-pill',powerText||'Snaga nije navedena'));
          line.append(lineTop);
          const meta=el('dl','vs-details vs-engine-meta');
          detail(meta,'Gorivo',[...v.fuels].map(f=>fuelLabels[f]||f).join(' / '),'vs-icon-fuel');
          detail(meta,'Oznake motora',v.codes.join(' / '),'vs-icon-engine');
          detail(meta,'Godište',period(v.row),'vs-icon-year');
          line.append(meta);
          variants.append(line);
        }

        const moduleHeading=el('div','vs-section-heading');
        moduleHeading.append(el('h5','vs-engine-heading',`${type} računari (${g.modules.length})`),el('span','subtle','Izaberi računar za detalje'));
        card.append(moduleHeading);

        const modules=el('div','vs-module-list');
        for(const mod of g.modules){
          const m=mod.rows[0], state=moduleState(mod), block=el('details',`vs-module-entry ${state!=='normal'?'vs-module-'+state:''}`), summary=el('summary','vs-module-summary');
          const moduleIdentity=el('span','vs-module-identity');
          moduleIdentity.append(el('span','vs-card-kicker',m['Ecu maker']||'Proizvođač nije naveden'),el('strong','vs-module-model',m['Ecu model']||'Računar nije naveden'));
          const metaLine=el('span','vs-module-meta');
          if(state==='locked')metaLine.textContent='';
          else if(m['MCU Type'])metaLine.textContent=String(m['MCU Type']);
          if(metaLine.textContent)moduleIdentity.append(metaLine);
          const logos=typeof EcuBrandLogos!=='undefined'?EcuBrandLogos.create(m['Ecu maker']):null;
          if(logos)summary.append(logos);
          summary.append(moduleIdentity);
          const actions=el('span','vs-module-actions');
          if(state==='locked'){const lock=el('span','vs-module-lock','');lock.setAttribute('aria-hidden','true');actions.append(lock);}
          actions.append(el('span','vs-module-chevron',''));
          summary.append(actions);
          // One expanded computer across all vehicle search results (including paginated results).
          block.setAttribute('name','autodesk-vehicle-computer');
          // Fallback for older Android WebViews without native details grouping.
          summary.addEventListener('click',()=>{
            if(!block.open)for(const other of results.querySelectorAll('.vs-module-entry[open]'))if(other!==block)other.open=false;
          });
          block.addEventListener('toggle',()=>{
            if(block.open)for(const other of results.querySelectorAll('.vs-module-entry[open]'))if(other!==block)other.open=false;
          });
          block.append(summary);

          const body=el('div','vs-module-body');
          const connections=new Map();
          for(const v of g.variants){
            const matching=v.modules.find(x=>['Ecu maker','Ecu model','MCU Type'].every(k=>engineNorm(x.rows[0][k]).replace(/\s+/g,' ')===engineNorm(m[k]).replace(/\s+/g,' ')));
            if(!matching)continue;
            for(const e of matching.engines){
              for(const support of e.support){
                const modes=orderedModes(support.mode);
                const foxModes=orderedModes(support.foxMode);
                const key=JSON.stringify([modes,foxModes,support.foxConfirmed,support.usage.length?support.usageRow.ecu_type_id:null,support.usage]);
                if(!connections.has(key))connections.set(key,{mode:modes.join(', '),foxMode:foxModes.join(', '),foxConfirmed:support.foxConfirmed,usage:support.usage,usageRow:support.usageRow,variants:new Set()});
                connections.get(key).variants.add([v.row.Engine||'Motor',v.row['Power(PS)']?v.row['Power(PS)']+' KS':'',period(e.row),e.codes.join(' / ')].filter(Boolean).join(' · '));
              }
            }
          }
          for(const connection of connections.values()){
            const grid=el('dl','vs-details vs-module-details');
            detail(grid,'Flex',connection.mode||'Nije navedeno','vs-icon-connection');
            if(connection.foxMode)detail(grid,'FoxFlash',connection.foxMode,connection.foxConfirmed===false?'vs-icon-connection vs-foxflash-unconfirmed':'vs-icon-connection');
            if(connections.size>1)detail(grid,'Varijante motora',[...connection.variants].join(' | '),'vs-icon-list');
            if(connection.usage.length){
              const d=el('div','vs-detail-card vs-usage-action');
              const b=el('button','vs-usage-button');b.type='button';b.setAttribute('aria-haspopup','dialog');
              const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');svg.innerHTML='<path d="M4 20V10m8 10V4m8 16v-7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>';
              b.append(svg,el('span','','Statistika korišćenja'),el('span','vs-usage-arrow','›'));
              b.onclick=()=>showUsage(host,connection.usageRow,connection.usage,b);
              const dd=el('dd');dd.append(b);d.append(el('dt','','Flex statistika'),dd);grid.append(d);
            }
            body.append(grid);
          }
          block.append(body);modules.append(block);
        }
        card.append(modules);
        // Equal summary heights, without clipping long model names or stretching open details.
        const summaries=[...modules.querySelectorAll('summary')];
        const equalize=()=>{
          if(!modules.isConnected)return;
          let height=86;
          for(const summary of summaries){
            const style=getComputedStyle(summary);
            const content=Math.max(0,...[...summary.children].map(n=>n.offsetHeight));
            height=Math.max(height,Math.ceil(content+parseFloat(style.paddingTop)+parseFloat(style.paddingBottom)+2));
          }
          const value=height+'px';
          if(modules.style.getPropertyValue('--ecu-summary-height')!==value)modules.style.setProperty('--ecu-summary-height',value);
        };
        if(typeof ResizeObserver!=='undefined'){
          const observer=new ResizeObserver(()=>{if(!modules.isConnected){observer.disconnect();return;}equalize();});
          for(const summary of summaries)for(const child of summary.children)observer.observe(child);
        }
        requestAnimationFrame(equalize);
        return card;
      }
    }
    function openNext(wrap){wrap.vsOpen(false);}
    function setup(){
      updateModuleTabs();
      const brandIds=new Map(vehicleRows().map(r=>[r.Brand,r.brand_id]));
      picker(filters,'Marka',unique(vehicleRows(),'Brand'),name,b=>{
        if(brand===b&&modelWrap){openNext(modelWrap);return;}
        brand=b;model=version=null;fuel=null;modelWrap?.remove();versionWrap?.remove();versionWrap=null;
        const br=vehicleRows();
        modelWrap=picker(filters,'Model',unique(br,'Model'),name,m=>{
          if(model===m&&versionWrap){openNext(versionWrap);return;}
          model=m;version=null;fuel=null;versionWrap?.remove();
          const mr=vehicleRows();
          const versionLabel=v=>[name(v),period(generationPeriod(mr,v))].filter(Boolean).join(' · ');
          versionWrap=picker(filters,'Generacija',generationOptions(mr),versionLabel,v=>{version=v;fuel=null;refresh();});
          refresh();openNext(versionWrap);
        });
        refresh();openNext(modelWrap);
      },null,b=>brandLogo(brandIds.get(b)));
      refresh();
    }
    setup();
  }
  return {render,picker,usageEntries,normalizeRow,validCatalog,unique,period,generationOptions,generationPeriod,groupECU,groupEngines,groupModuleSets,moduleRows,searchRows,fuelGroup,vehicleCategory};
})();
if(typeof module!=='undefined')module.exports=VehicleSearch;
