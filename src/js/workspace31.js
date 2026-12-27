'use strict';
// Presentation module; existing API and record formats remain unchanged.
const Workspace31 = (() => {
  async function bindVehicleFiles(root, orders) {
    const section=root.querySelector('[data-profile-files]');if(!section)return;
    const list=section.querySelector('[data-files-list]'), status=section.querySelector('[data-files-status]'), count=section.querySelector('[data-files-count]'), refresh=section.querySelector('[data-files-refresh]');
    const owner=CloudSync.currentUser()?.uid;
    const alive=()=>section.isConnected&&!pitClientModeOn()&&CloudSync.currentUser()?.uid===owner;
    const labels={'original-flash':'ORI Flash','original-eeprom':'ORI EEPROM','original-fullbackup':'ORI FullBackup','mod-flash':'MOD Flash','mod-eeprom':'MOD EEPROM',original:'Original',mod:'Mod'};
    let busy=false, loaded=false;
    async function load(){
      if(busy||!alive())return;busy=true;refresh.disabled=true;list.replaceChildren();count.textContent='';status.textContent='Učitavanje fajlova…';
      try{
        if(!orders.length){status.textContent='Nema fajlova za ovo vozilo.';count.textContent='0';loaded=true;return;}
        const archive=await CloudSync.orderFileRequest(orders[0],'ARCHIVE');if(!alive())return;
        let total=0, errors=[];
        for(const o of orders){
          if(!alive())return;
          const folder=String(o.id)+'_'+String(o.created_at||o.date||'').replace(/[^a-zA-Z0-9-]/g,'_');
          let files;try{files=archive===null?await CloudSync.orderFileRequest(o,'LIST'):archive.filter(x=>x.folder===folder);}catch(e){errors.push(e.message);continue;}
          if(!alive())return;if(!files.length)continue;
          const group=document.createElement('div');group.className='ad31-file-group';
          const heading=document.createElement('small');heading.textContent=fd(o.date)+' · '+o.order_number;group.append(heading);
          for(const family of ['original','mod']){
          const items=files.filter(x=>x.name.split('--')[0].startsWith(family));if(!items.length)continue;
          const category=document.createElement('details');category.className='pit-archive-file-group ad31-ecu-family';category.dataset.group=family;category.innerHTML=`<summary><span class="pit5-ecu-group-name">${family==='original'?'ORI · Original':'MOD'}</span><small>${items.length}</small></summary>`;const contents=document.createElement('div');contents.className='pit-archive-file-group-content';category.append(contents);group.append(category);
          for(const x of items){
            const [kind,,...parts]=x.name.split('--'), name=parts.join('--');
            const row=document.createElement('div');row.className='ad31-file-row';
            const info=document.createElement('div'), title=document.createElement('strong'), meta=document.createElement('small');title.textContent=name;meta.textContent=(labels[kind]||kind)+' · '+Math.ceil(x.size/1024)+' KB';info.append(title,meta);
            const button=document.createElement('button');button.className='secondary';button.type='button';button.textContent='Preuzmi';button.onclick=async()=>{if(!alive())return;button.disabled=true;try{const blob=await CloudSync.orderFileRequest(o,'GET',x);if(alive())await NativeBridge.saveFile(name,blob,'application/octet-stream');}catch(e){if(alive())toast(e.message);}finally{button.disabled=false;}};
            row.append(info,button);contents.append(row);total++;
          }}list.append(group);
        }
        count.textContent=String(total);status.textContent=errors.length?'Lista je nepotpuna: '+errors[0]:total?'':'Nema fajlova za ovo vozilo.';loaded=!errors.length;
      }catch(e){if(alive())status.textContent=e.message;}finally{busy=false;refresh.disabled=false;}
    }
    refresh.onclick=load;section.addEventListener('toggle',()=>{if(section.open&&!loaded)load();});if(section.open)load();
  }
  async function clientProfile(id, stacked=false) {
    try{
      const client=state.clients.find(x=>String(x.id)===String(id)) || (await api('/clients')).find(x=>String(x.id)===String(id));
      if(!client){toast('Klijent nije pronađen.');return;}
      const allVehicles=state.vehicles?.length?state.vehicles:await api('/vehicles');
      const vehicles=sortVehiclesByInsertion(allVehicles.filter(v=>String(v.client_id)===String(id))).reverse();
      const orders=await api('/orders?client_id='+encodeURIComponent(id));
      const totalCharged=orders.reduce((n,o)=>n+Number(o.charged_amount||0),0);
      const lastVisit=orders.slice().sort((a,b)=>String(b.date||'').localeCompare(String(a.date||'')))[0]?.date;
      const readonly=pitClientModeOn();
      const stat=(label,value,meta='')=>`<div><small>${esc(label)}</small><strong>${esc(value??'—')||'—'}</strong>${meta?`<span class="ad31-card-meta">${esc(meta)}</span>`:''}</div>`;
      const body=`<section class="ad31-profile ad31-client-profile"><div class="ad31-profile-head ad31-client-head"><div class="ad31-avatar" aria-hidden="true">${esc((client.name||'?').trim().split(/\s+/).filter(Boolean).slice(0,2).map(x=>x[0]).join('').toUpperCase()||'?')}</div><div><h2>${esc(client.name||'Klijent')}</h2><p>${readonly?'':([client.phone,client.email].filter(Boolean).map(esc).join(' · ')||'Kontakt podaci nisu upisani.')}</p><span class="ad31-registration">${vehicles.length} ${vehicles.length===1?'vozilo':'vozila'}</span></div></div><div class="ad31-profile-grid">${readonly?'':stat('Telefon',client.phone||'—')+stat('Email',client.email||'—')}${stat('Broj vozila',vehicles.length)}${stat('Broj naloga',orders.length)}${stat('Naplaćeno',fmt(totalCharged))}${stat('Poslednji dolazak',lastVisit?fd(lastVisit):'—')}</div><div class="ad31-actions"><button class="secondary" id="ad31ClientOrders">Svi nalozi</button>${readonly?'':`<button class="secondary" id="ad31ClientEdit">Izmeni klijenta</button>`}</div><details class="ad31-related ad31-client-fold" open><summary><span>Vozila</span><small>${vehicles.length}</small></summary><div class="ad31-related-list">${vehicles.map(v=>`<article class="ad31-related-card"><div class="ad31-related-vehicle">${VehicleBrandLogos.html(v.make)}<div><strong>${esc([v.make,v.model].filter(Boolean).join(' ')||'Vozilo')}</strong>${(()=>{const info=[v.registration,v.vin,v.engine,PowerUnits.format(v.power)].map(x=>String(x??'').trim()).filter(Boolean).join(' · ');return info?`<p>${esc(info)}</p>`:'';})()}</div></div><button type="button" class="secondary" data-client-vehicle="${v.id}">Profil vozila</button></article>`).join('')||'<p class="subtle">Klijent nema upisana vozila.</p>'}</div></details><details class="ad31-related ad31-client-fold" open><summary><span>Poslednji radni nalozi</span><small>${orders.length}</small></summary><div class="ad31-timeline">${orders.slice().sort((a,b)=>String(b.date||'').localeCompare(String(a.date||''))).slice(0,8).map(o=>`<article><small>${esc(fd(o.date))} · ${esc(o.order_number)}</small>${badge(o.status)}<strong>${esc(o.vehicle_name||'Vozilo')}</strong><p>${esc(o.description||'Bez opisa')}</p><button class="linkBtn" data-client-order="${o.id}">Detalji naloga</button></article>`).join('')||'<p class="subtle">Nema radnih naloga.</p>'}</div></details></section>`;
      let root,popup;
      if(stacked){
        if(document.querySelector('.ad31-profile-popup[open]'))return;
        popup=document.createElement('dialog');popup.className='ad31-profile-popup';popup.setAttribute('aria-label','Profil klijenta');
        popup.innerHTML='<header class="ad31-popup-header"><h2>Profil klijenta</h2><button type="button" class="secondary ad31-popup-close" aria-label="Zatvori profil">✕</button></header>'+body;
        document.body.append(popup);popup.addEventListener('close',()=>popup.remove(),{once:true});popup.querySelector('.ad31-popup-close').onclick=()=>popup.close();popup.showModal();root=popup;
      }else{modal('Profil klijenta',body);root=$('#modalBody');}
      const find=sel=>root.querySelector(sel);
      const leave=()=>{if(popup)popup.close();};
      const canReplace=async()=>!stacked||await PitPolish.allowLeave($('#modal'));
      find('#ad31ClientOrders').onclick=async()=>{leave();if(await closeModal()===false)return;navigate('orders',false,false,{client_id:id});};
      if(find('#ad31ClientEdit'))find('#ad31ClientEdit').onclick=async()=>{if(!await canReplace())return;leave();entityForm('clients',client);};
      root.querySelectorAll('[data-client-vehicle]').forEach(b=>b.onclick=async()=>{if(!await canReplace())return;leave();Workspace31.vehicleProfile(b.dataset.clientVehicle,false,id);});
      root.querySelectorAll('[data-client-order]').forEach(b=>b.onclick=async()=>{if(!await canReplace())return;leave();viewOrder(+b.dataset.clientOrder,id);});
    }catch(e){toast(e.message);}
  }

  async function vehicleProfile(id, stacked=false, returnClient=null, returnOrder=null) {
    try{
    const v=state.vehicles.find(x=>String(x.id)===String(id)) || (await api('/vehicles')).find(x=>String(x.id)===String(id));if(!v){toast('Vozilo nije pronađeno.');return;}
      const orders=(await api('/orders?vehicle_id='+encodeURIComponent(id))).slice().sort((a,b)=>String(b.date).localeCompare(String(a.date))); 
      const readonly=pitClientModeOn();
      const field=(label,value)=>`<div><small>${esc(label)}</small><strong>${esc(value??'—')||'—'}</strong></div>`;
      const body=`<section class="ad31-profile">${returnOrder==null?'':'<button type="button" class="secondary ad31-back" data-back-order>← Nazad na nalog</button>'}${returnClient==null?'':'<button type="button" class="secondary ad31-back" data-back-client>← Nazad na profil klijenta</button>'}<div class="ad31-profile-head">${VehicleBrandLogos.html(v.make)}<div><h2>${esc([v.make,v.model].join(' '))}</h2><p>${esc([v.year,v.engine,PowerUnits.format(v.power),v.fuel].filter(Boolean).join(' · '))}</p><span class="ad31-registration">${esc(v.registration||'Bez registracije')}</span></div></div><div class="ad31-profile-grid">${field('Vlasnik',state.clients.find(c=>c.id===v.client_id)?.name)}${(vin=>`<div><small>VIN</small><strong${/^[A-Za-z0-9]{17}$/.test(String(vin).replace(/[\s-]+/g,''))||!String(vin).trim()?'':' class="vin-invalid" title="VIN mora imati tačno 17 karaktera."'}>${esc(vin||'—')}</strong></div>`)(v.vin??'')}${field('Kilometraža',v.mileage==null?null:nf(v.mileage)+' km')}${field('Broj naloga',orders.length)}${field('Poslednja poseta',orders[0]?.date?fd(orders[0].date):null)}${field('Naplaćeno',fmt(orders.reduce((n,o)=>n+Number(o.charged_amount||0),0)))}${readonly?'':field('Razlika',fmt(orders.reduce((n,o)=>n+Number(o.difference||0),0)))}</div>${!readonly&&v.notes?`<p class="ad31-notes">${esc(v.notes)}</p>`:''}<div class="ad31-actions"><button class="secondary" id="ad31History">Svi nalozi</button><button class="secondary" id="ad31VehiclePdf">Servisna istorija PDF</button>${readonly?'':'<button class="primary" id="ad31NewOrder">Novi nalog</button><button class="secondary" id="ad31VehicleEdit">Izmeni vozilo</button>'}</div><h3 class="ad31-history-title">Servisna istorija <span>${orders.length}</span></h3><div class="ad31-timeline ad31-service-timeline">${orders.map(o=>`<article data-service-status="${esc(o.status)}"><button type="button" class="ad31-service-card" data-profile-order="${esc(o.id)}"><span class="ad31-service-top"><span class="ad31-service-number">${esc(o.order_number)}</span>${badge(o.status)}</span><strong>${esc(o.description||'Bez opisa')}</strong><span class="ad31-service-meta"><span class="ad31-date-label"><svg class="ad31-date-icon" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M16 3v4M8 3v4M3 10h18M8 14h2m4 0h2m-8 3h2"/></svg><span>${esc(fd(o.date))}</span></span>${o.mileage==null?'':` · ${esc(nf(o.mileage))} km`}</span>${o.dtc_codes?`<span class="ad31-service-meta">${esc(o.dtc_codes)}</span>`:''}<span class="ad31-service-footer"><span>Detalji naloga / fotografije</span><span aria-hidden="true">›</span></span></button></article>`).join('')||'<p class="subtle">Nema servisnih naloga.</p>'}</div>${readonly?'':`<details class="ad31-profile-files" data-profile-files><summary>ECU fajlovi <span data-files-count></span></summary><div class="ad31-files-body"><div class="ad31-files-toolbar"><p class="subtle" data-files-status>Otvorite za pregled fajlova svih naloga ovog vozila.</p><button type="button" class="secondary" data-files-refresh>Osveži</button></div><div data-files-list></div></div></details>`}</section>`;
      let root, popup;
      if(stacked){
        if(document.querySelector('.ad31-profile-popup[open]'))return;
        popup=document.createElement('dialog');popup.className='ad31-profile-popup';popup.setAttribute('aria-label','Profil vozila');
        popup.innerHTML='<header class="ad31-popup-header"><h2>Profil vozila</h2><button type="button" class="secondary ad31-popup-close" aria-label="Zatvori profil">✕</button></header>'+body;
        document.body.append(popup);popup.addEventListener('close',()=>popup.remove(),{once:true});popup.querySelector('.ad31-popup-close').onclick=()=>popup.close();popup.showModal();root=popup;
      }else{modal('Profil vozila',body);root=$('#modalBody');}
      if(!readonly)bindVehicleFiles(root,orders);
      const copyBar=document.createElement('div');copyBar.className='ad31-actions';for(const [label,value] of [['VIN',v.vin],['Registraciju',v.registration]])if(value){const b=document.createElement('button');b.className='secondary';b.textContent='Kopiraj '+label;b.onclick=async()=>{try{await navigator.clipboard.writeText(String(value));toast('Kopirano.');}catch{toast('Kopiranje nije dostupno.');}};copyBar.append(b);}root.querySelector('.ad31-profile-grid').after(copyBar);
      const find=sel=>root.querySelector(sel);
      const leave=()=>{if(popup)popup.close();};
      const canReplace=async()=>!stacked||await PitPolish.allowLeave($('#modal'));
      if(find('[data-back-order]'))find('[data-back-order]').onclick=()=>leave();
      if(find('[data-back-client]'))find('[data-back-client]').onclick=async()=>{if(await canReplace()){leave();clientProfile(returnClient);}};
      find('#ad31History').onclick=async()=>{leave();if(await closeModal()===false)return;navigate('orders',false,false,{vehicle_id:id});};
      find('#ad31VehiclePdf').onclick=()=>download('/vehicles/'+id+'/history.pdf','servisna-istorija.pdf');
      if(find('#ad31NewOrder'))find('#ad31NewOrder').onclick=async()=>{if(!await canReplace())return;leave();orderForm({client_id:v.client_id,vehicle_id:v.id});};
      if(find('#ad31VehicleEdit'))find('#ad31VehicleEdit').onclick=async()=>{if(!await canReplace())return;leave();entityForm('vehicles',v);};
      root.querySelectorAll('[data-profile-order]').forEach(b=>b.onclick=async()=>{if(!await canReplace())return;leave();viewOrder(+b.dataset.profileOrder,returnClient,id);});
    }catch(e){toast(e.message);}
  }
  return {vehicleProfile,clientProfile};
})();
