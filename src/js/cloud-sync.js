'use strict';
/*
 * Firebase Cloud Firestore sinhronizacija (jedan vlasnik).
 *
 * Raspored u bazi (autodesk_users/{uid}/...):
 *   sync/meta                 -> { version, prefix, count }   (pokazivač na trenutnu verziju evidencije)
 *   sync/{prefix}{i}          -> { text }                     (JSON evidencije podeljen u delove; bez fotografija)
 *   photos/{id}               -> { order_id, data }           (jedna smanjena fotografija = jedan dokument)
 *   backups/{name}            -> { kind, ts, count, size }    + backups/{name}/chunks/{i} -> { text }
 *
 * Male izmene menjaju samo zahvaćene delove u jednoj transakciji sa meta dokumentom.
 * Velike izmene koriste nov prefiks; čitanje proverava verziju pre i posle.
 */
const CloudSync = (() => {
  const cfg = window.AUTODESK_FIREBASE_CONFIG || {};
  const sdk = typeof firebase !== 'undefined';
  const ready = !!(sdk && cfg.apiKey && cfg.projectId && cfg.appId && cfg.ownerUid && !cfg.apiKey.includes('OVDE'));
  const CHUNK = 250000;      // znakova po dokumentu (Firestore ograničenje je 1 MiB)
  const PHOTO_MAX = 900000;  // najveća dozvoljena dužina jedne fotografije (data URL)
  let auth, db, cached = null;
  if (ready) {
    firebase.initializeApp(cfg);
    auth = firebase.auth();
    db = firebase.firestore();
  }

  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const token = () => Math.random().toString(36).slice(2, 10);
  const stamp = () => firebase.firestore.FieldValue.serverTimestamp();
  const user = () => {
    const u = auth?.currentUser;
    if (!u || u.uid !== cfg.ownerUid) throw Error('Prijavite se vlasničkim nalogom.');
    return u;
  };
  const base = () => db.collection('autodesk_users').doc(user().uid);
  const syncCol = () => base().collection('sync');
  const split = text => {
    const parts = [];
    for (let i = 0; i < text.length; i += CHUNK) parts.push(text.slice(i, i + CHUNK));
    return parts.length ? parts : [''];
  };
  async function batchDelete(refs) {
    for (let i = 0; i < refs.length; i += 400) {
      const b = db.batch();
      refs.slice(i, i + 400).forEach(r => b.delete(r));
      await b.commit();
    }
  }

  /* ---------- evidencija ---------- */

  const GROUPS = ['clients', 'vehicles', 'services', 'orders', 'photo_metadata'];
  const keys = ['clients', 'vehicles', 'services', 'orders', 'photos'];
  const colFor = (generation, group) => base().collection('record_sets').doc(generation).collection(group);
  const rawMeta = async () => {
    const d = await syncCol().doc('meta').get({source:'server'});
    return d.exists ? d.data() : null;
  };
  const conflict = () => Object.assign(Error('Podaci su izmenjeni na drugom uređaju.'), {code:'conflict'});
  const restOf = state => Object.fromEntries(Object.entries(state).filter(([k]) => !keys.includes(k)));
  const rowMap = (state, k) => {
    const map = new Map();
    for (const row of state[k] || []) {
      const id = String(row.id);
      if (!id || id === 'undefined' || id.includes('/') || map.has(id)) throw Error('Neispravan ili dupliran ID: '+k);
      const payload = JSON.stringify(row);
      if (new TextEncoder().encode(payload).length > 900000) throw Error('Zapis je prevelik: '+k);
      map.set(id,payload);
    }
    return map;
  };
  async function readChunks(meta) {
    if (!Number.isSafeInteger(meta.count) || meta.count < 1 || meta.count > 2000) throw Error('Neispravna stara evidencija.');
    const docs = await Promise.all(Array.from({length:meta.count}, (_,i) => syncCol().doc((meta.prefix || 'chunk_')+i).get({source:'server'})));
    if (docs.some(d => !d.exists)) throw Error('Nedostaje deo stare evidencije.');
    return JSON.parse(docs.map(d=>d.data().text).join(''));
  }
  // A fresh generation is invisible until its pointer commits. Never delete the legacy data.
  async function publishGeneration(state, expected, legacy = null) {
    const generation = db.collection('autodesk_users').doc().id, version = expected + 1;
    const payload = JSON.stringify(restOf(state));
    if (new TextEncoder().encode(payload).length > 900000) throw Error('Podešavanja su prevelika.');
    const records = keys.flatMap((k,i) => [...rowMap(state,k)].map(([id,payload]) => ({ref:colFor(generation,GROUPS[i]).doc(id),payload})));
    for (let i=0;i<records.length;i+=8) {
      const batch=db.batch();
      records.slice(i,i+8).forEach(r=>batch.set(r.ref,{payload:r.payload,revision:version,deleted:false}));
      await batch.commit();
    }
    const meta = {schema:2,generation,version,payload,groupVersions:Object.fromEntries(GROUPS.map(g=>[g,version]))};
    await db.runTransaction(async tx=>{
      const ref=syncCol().doc('meta'), d=await tx.get(ref), m=d.exists?d.data():null;
      if ((m?.version || 0)!==expected || (legacy && m?.schema===2)) throw conflict();
      tx.set(ref,{...meta,updatedAt:stamp(), ...(legacy?{legacy:{version:legacy.version,prefix:legacy.prefix||'chunk_',count:legacy.count}}:m?.legacy?{legacy:m.legacy}:{})});
    });
    cached={meta,state:JSON.stringify(state)};
    return meta;
  }
  async function getMeta() {
    for(let attempt=0;attempt<3;attempt++) {
      const meta=await rawMeta();
      if (!meta || meta.schema===2) return meta;
      const state=await readChunks(meta);
      try { return await publishGeneration(state,meta.version||0,meta); }
      catch(e) { if(e.code!=='conflict') throw e; }
    }
    throw conflict();
  }
  async function loadState(firstMeta) {
    for(let attempt=0;attempt<4;attempt++) {
      const meta=attempt===0 && firstMeta ? firstMeta : await getMeta();
      if(!meta) return {meta:null,state:null};
      if(meta.schema!==2) throw Error('Nepodržan format baze.');
      const previous=cached && cached.meta.schema===2 && cached.meta.generation===meta.generation && cached.meta.version<=meta.version ? cached : null;
      if(previous?.meta.version===meta.version) return {meta,state:JSON.parse(previous.state)};
      const state=JSON.parse(meta.payload);
      const old=previous ? JSON.parse(previous.state) : {};
      for(let i=0;i<keys.length;i++) {
        const k=keys[i], col=colFor(meta.generation,GROUPS[i]);
        const map=new Map((old[k]||[]).map(r=>[String(r.id),r]));
        if(previous && meta.groupVersions?.[GROUPS[i]] <= previous.meta.version) { state[k]=[...map.values()]; continue; }
        let q=previous ? col.where('revision','>',previous.meta.version) : col;
        // Bounded network pages; first sync still builds the complete offline copy.
        q=q.orderBy(previous?'revision':firebase.firestore.FieldPath.documentId()).limit(250);
        while(true) {
          const page=await q.get({source:'server'});
          for(const d of page.docs) {
            const r=d.data();
            if(r.deleted) map.delete(d.id); else map.set(d.id,JSON.parse(r.payload));
          }
          if(page.docs.length<250) break;
          q=q.startAfter(page.docs[page.docs.length-1]);
        }
        state[k]=[...map.values()].sort((a,b)=>Number(a.id)-Number(b.id));
      }
      const check=await rawMeta();
      if(check?.version===meta.version && check.generation===meta.generation) {
        cached={meta,state:JSON.stringify(state)}; return {meta,state};
      }
      await sleep(200*(attempt+1));
    }
    throw Error('Podaci se trenutno menjaju. Ponovite sinhronizaciju.');
  }
  async function saveState(state, baseVersion) {
    if(!cached || cached.meta.version!==baseVersion || cached.meta.schema!==2) {
      const meta=await getMeta();
      if((meta?.version||0)!==baseVersion) throw conflict();
      if(!meta) return (await publishGeneration(state,baseVersion)).version;
      await loadState(meta);
    }
    const previous=JSON.parse(cached.state), meta=cached.meta, version=baseVersion+1, changes=[];
    const payload=JSON.stringify(restOf(state));
    if(new TextEncoder().encode(payload).length>900000) throw Error('Podešavanja su prevelika.');
    keys.forEach((k,i)=>{
      const before=rowMap(previous,k), after=rowMap(state,k), col=colFor(meta.generation,GROUPS[i]);
      for(const [id,p] of after) if(before.get(id)!==p) changes.push({group:GROUPS[i],ref:col.doc(id),data:{payload:p,revision:version,deleted:false}});
      for(const id of before.keys()) if(!after.has(id)) changes.push({group:GROUPS[i],ref:col.doc(id),data:{revision:version,deleted:true}});
    });
    if(!changes.length && payload===meta.payload) return baseVersion;
    const bytes=changes.reduce((n,r)=>n+new TextEncoder().encode(r.data.payload||'').length+1024,0);
    if(changes.length>400 || bytes>7000000) return (await publishGeneration(state,baseVersion)).version;
    const groupVersions={...meta.groupVersions};
    for(const r of changes) groupVersions[r.group]=version;
    const next={...meta,version,payload,groupVersions};
    await db.runTransaction(async tx=>{
      const ref=syncCol().doc('meta'), d=await tx.get(ref);
      if(!d.exists || d.data().version!==baseVersion || d.data().generation!==meta.generation) throw conflict();
      changes.forEach(r=>tx.set(r.ref,r.data));
      tx.set(ref,{...next,updatedAt:stamp()});
    });
    cached={meta:next,state:JSON.stringify(state)}; return version;
  }
  const cacheMeta = () => cached?.meta || null;
  function primeCache(meta,state) {
    if(meta?.schema===2 && state && (!cached || cached.meta.version<=meta.version)) cached={meta,state:JSON.stringify(state)};
  }

  /* ---------- fotografije ---------- */

  // Token is device-local, never included in Firebase or exported records.
  const tokenKey = () => 'autodesk.photo.token.v1:' + user().uid + ':' + (window.AUTODESK_PHOTO_REPOSITORY || '');
  function tokenStore() {
    if (window.AutoDeskCredentials) return window.AutoDeskCredentials;
    const c = window.Capacitor;
    if (c?.isNativePlatform?.()) {
      const p = c.Plugins?.PhotoCredentials || c.registerPlugin?.('PhotoCredentials');
      if (!p) throw Error('Ažurirajte Android aplikaciju.');
      return {get: async key => (await p.get({key})).value || '', set: (key,value) => p.set({key,value}), remove: key => p.remove({key})};
    }
    return {get: async key => localStorage.getItem(key) || '', set: async (key,value) => localStorage.setItem(key,value), remove: async key => localStorage.removeItem(key)};
  }
  async function hasPhotoToken() { return !!(await tokenStore().get(tokenKey())); }
  async function setPhotoToken(value) {
    value = String(value || '').trim();
    if (!value || value.length > 512 || /\s/.test(value)) throw Error('Unesite ispravan GitHub token.');
    await tokenStore().set(tokenKey(),value);
    globalThis.dispatchEvent?.(new Event("pit-ecu-archive-changed"));
  }
  async function clearPhotoToken() { await tokenStore().remove(tokenKey()); globalThis.dispatchEvent?.(new Event('pit-ecu-archive-changed')); }
  async function askPhotoToken() {
    return new Promise(resolve => {
      const d = document.createElement('dialog');
      d.style.cssText = 'width:min(90vw,420px);padding:24px;background:var(--card,#171717);color:var(--text,#eee);border:1px solid var(--line,#777);border-radius:8px';
      d.innerHTML = '<form method="dialog"><h3>GitHub fotografije</h3><p>Unesite token jednom. Biće sačuvan na ovom uređaju.</p><input type="password" aria-label="GitHub token" autocomplete="off" required maxlength="512"><div class="formActions"><button value="cancel" formnovalidate>Otkaži</button><button class="primary" value="save">Sačuvaj</button></div></form>';
      document.body.append(d);
      d.addEventListener('close', () => { const value = d.returnValue === 'save' ? d.querySelector('input').value.trim() : ''; d.remove(); resolve(value); }, {once:true});
      d.showModal();
    });
  }
  // AutoDesk 5: isolated GitHub data; no Firestore reads/writes or schema changes.
  async function workshopRequest(method, snapshot) {
    if (localStorage.getItem('pitClientMode') === '1') throw Error('Režim za klijente je samo za pregled.');
    const owner = user(), repo = window.AUTODESK_PHOTO_REPOSITORY || '';
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw Error('Nije podešen GitHub repozitorijum.');
    const store = tokenStore(), key = tokenKey();
    const token = await store.get(key);
    if (!token) throw Error('U Podešavanjima unesite postojeći GitHub token za fotografije.');
    const baseUrl = 'https://api.github.com/repos/' + repo;
    const request = async (url, verb = 'GET', payload) => {
      if (auth.currentUser?.uid !== owner.uid || localStorage.getItem('pitClientMode') === '1') throw Error('Pristup više nije dozvoljen.');
      const r = await fetch(url, {method:verb,cache:'no-store',headers:{Authorization:'Bearer '+token,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28',...(payload?{'Content-Type':'application/json'}:{})},...(payload?{body:JSON.stringify(payload)}:{})});
      if (auth.currentUser?.uid !== owner.uid || localStorage.getItem('pitClientMode') === '1') throw Error('Pristup više nije dozvoljen.');
      if (r.status === 401 && await store.get(key) === token) await store.remove(key);
      return r;
    };
    const check = await request(baseUrl);
    if (!check.ok) throw Error('GitHub repozitorijum nije dostupan (HTTP '+check.status+').');
    if ((await check.json()).private !== true) throw Error('Dodatni podaci zahtevaju PRIVATAN GitHub repozitorijum.');
    const url = baseUrl + '/contents/workshop-data/' + encodeURIComponent(owner.uid) + '/workspace-v1.json';
    if (method === 'GET') {
      const r = await request(url);
      if (r.status === 404) return {sha:null,data:null};
      if (!r.ok) throw Error('GitHub: HTTP '+r.status);
      const f = await r.json();
      if (f.type !== 'file' || !f.sha || f.encoding !== 'base64' || typeof f.content !== 'string') throw Error('Neispravan format dodatne evidencije.');
      const bytes = Uint8Array.from(atob(f.content.replace(/\s/g,'')), c=>c.charCodeAt(0));
      return {sha:f.sha,data:JSON.parse(new TextDecoder().decode(bytes))};
    }
    if (method !== 'PUT' || !snapshot || !(snapshot.sha === null || /^[a-f0-9]{40,64}$/i.test(snapshot.sha))) throw Error('Neispravna verzija evidencije.');
    const bytes = new TextEncoder().encode(JSON.stringify(snapshot.data));
    if (bytes.length > 700000) throw Error('Dodatna evidencija je dostigla ograničenje od 700 KB. Izvezite kopiju; potrebno je proširenje skladišta.');
    let binary = ''; for(let i=0;i<bytes.length;i+=8192) binary += String.fromCharCode(...bytes.subarray(i,i+8192));
    const r = await request(url,'PUT',{message:'Update workshop records',content:btoa(binary),...(snapshot.sha?{sha:snapshot.sha}:{})});
    if ([409,422].includes(r.status)) throw Error('GitHub nije prihvatio ovu verziju. Osvežite evidenciju i ponovite izmenu.');
    if (!r.ok) throw Error('GitHub: HTTP '+r.status);
    const result=await r.json();
    if (!result.content?.sha) throw Error('GitHub nije potvrdio novu verziju. Osvežite evidenciju.');
    return {sha:result.content.sha,data:snapshot.data};
  }
  const workshopRead = () => workshopRequest('GET');
  const workshopWrite = snapshot => workshopRequest('PUT',snapshot);
  // Opaque binary attachments, isolated from the calendar JSON and Firestore.
  // Git "blob" otisak (isti kao `git hash-object`): služi da se utvrdi da GitHub čuva tačno iste bajtove koje smo poslali.
  async function gitBlobSha(bytes) {
    const head = new TextEncoder().encode('blob ' + bytes.length + '\0'), all = new Uint8Array(head.length + bytes.length);
    all.set(head); all.set(bytes, head.length);
    return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-1', all)), b => b.toString(16).padStart(2, '0')).join('');
  }
  async function orderFileRequest(order, method, entry, file) {
    if (method==='DELETE' && !window.AutoDeskCredentials && (window.Capacitor?.isNativePlatform?.() || /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent) || (navigator.platform==='MacIntel' && navigator.maxTouchPoints>1))) throw Error('Izmene fajlova su dostupne samo na računaru.');
    if (localStorage.getItem('pitClientMode') === '1') throw Error('Režim za klijente je samo za pregled.');
    const owner = user(), repo = window.AUTODESK_PHOTO_REPOSITORY || '';
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo) || !/^\d+$/.test(String(order.id))) throw Error('Neispravan repozitorijum ili nalog.');
    const store = tokenStore(), key = tokenKey(), token = await store.get(key);
    if (!token) throw Error('U Podešavanjima unesite postojeći GitHub token za fotografije.');
    const base = 'https://api.github.com/repos/' + repo;
    const guard = () => { if (auth.currentUser?.uid !== owner.uid || localStorage.getItem('pitClientMode') === '1') throw Error('Pristup više nije dozvoljen.'); };
    const request = async (url, verb='GET', payload, raw=false) => {
      guard(); const r = await fetch(url,{method:verb,cache:'no-store',headers:{Authorization:'Bearer '+token,Accept:raw?'application/vnd.github.raw+json':'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28',...(payload?{'Content-Type':'application/json'}:{})},...(payload?{body:JSON.stringify(payload)}:{})}); guard();
      if(r.status===401 && await store.get(key)===token) await store.remove(key); return r;
    };
    const check=await request(base); if(!check.ok)throw Error('GitHub repozitorijum: HTTP '+check.status); const repoInfo=await check.json(); if(repoInfo.private!==true) throw Error('Fajlovi zahtevaju dostupan PRIVATAN GitHub repozitorijum.');
    const folder=base+'/contents/order-files/'+encodeURIComponent(owner.uid)+'/'+encodeURIComponent(String(order.id)+'_'+String(order.created_at||order.date||'').replace(/[^a-zA-Z0-9-]/g,'_'));
    const pattern=/^(original(?:-flash|-eeprom|-fullbackup)?|mod(?:-flash|-eeprom)?)--[a-f0-9]{32}--[\p{L}\p{N} _()-][\p{L}\p{N} ._()-]{0,139}$/u;
    if(method==='ARCHIVE') {
      // Enumerate the existing repository tree once; never create duplicate files.
      const r=await request(base+'/git/trees/'+encodeURIComponent(repoInfo.default_branch||'main')+'?recursive=1');
      if(r.status===409)return [];
      if(!r.ok)throw Error('GitHub: HTTP '+r.status);
      const tree=await r.json();if(tree.truncated)return null;
      if(!Array.isArray(tree.tree))throw Error('Neispravna arhiva fajlova.');
      const prefix='order-files/'+owner.uid+'/';
      return tree.tree.filter(x=>x.type==='blob'&&x.path.startsWith(prefix)).flatMap(x=>{const [folder,name,...rest]=x.path.slice(prefix.length).split('/');return !rest.length&&pattern.test(name||'')?[{folder,name,sha:x.sha,size:x.size}]:[];});
    }
    if(method==='LIST') { const r=await request(folder); if(r.status===404)return []; if(!r.ok)throw Error('GitHub: HTTP '+r.status); const items=await r.json(); if(!Array.isArray(items))throw Error('Neispravna lista fajlova.'); return items.filter(x=>x.type==='file'&&pattern.test(x.name)).map(x=>({name:x.name,sha:x.sha,size:x.size})); }
    let name=entry?.name;
    if(method==='PUT') {
      if(!['original-flash','original-eeprom','original-fullbackup','mod-flash','mod-eeprom'].includes(entry?.kind)||!file||file.size<1||file.size>20*1024*1024)throw Error('Izaberite fajl veličine do 20 MB.');
      const safe=String(file.name).replace(/[^\p{L}\p{N} ._()-]/gu,'_').slice(0,140).replace(/^\.+/,'_');
      if(!safe)throw Error('Neispravan naziv fajla.');
      const random=Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('');
      name=entry.kind+'--'+random+'--'+safe;
    }
    if(!pattern.test(name||''))throw Error('Neispravan naziv priloga.');
    const url=folder+'/'+encodeURIComponent(name); let r;
    if(method==='GET' && /^[a-f0-9]{40}$/i.test(entry?.sha||'')) {
      // Primarni put: Git Blobs API (JSON/base64) vraća tačne bajtove blob-a; ne zavisi od toga kako GitHub opisuje tip sadržaja.
      const want=entry.sha.toLowerCase();
      try {
        const b=await request(base+'/git/blobs/'+want), j=b.ok?await b.json().catch(()=>null):null;
        if(j?.encoding==='base64'&&typeof j.content==='string') {
          const bin=atob(j.content.replace(/\s/g,'')), bytes=new Uint8Array(bin.length); for(let i=0;i<bin.length;i++)bytes[i]=bin.charCodeAt(i);
          if(await gitBlobSha(bytes)===want) return new Blob([bytes],{type:'application/octet-stream'});
        }
      } catch {}
    }
    let localSha=null;
    if(method==='PUT') { const bytes=new Uint8Array(await file.arrayBuffer()); localSha=await gitBlobSha(bytes); let binary=''; for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192)); r=await request(url,'PUT',{message:'Add order attachment',content:btoa(binary)}); }
    else if(method==='GET') r=await request(url,'GET',undefined,true);
    else if(method==='DELETE' && /^[a-f0-9]{40,64}$/i.test(entry.sha||'')) r=await request(url,'DELETE',{message:'Remove order attachment',sha:entry.sha});
    else throw Error('Neispravna operacija.');
    if(!r.ok)throw Error('GitHub: HTTP '+r.status);
    if(method==='PUT') {
      // Provera integriteta: ako GitHub vrati drugačiji otisak, fajl je izmenjen pri upisu. Uklanjamo ga da se ne bi koristio pokvaren.
      const saved=await r.json().catch(()=>null), remoteSha=saved?.content?.sha;
      if(remoteSha && remoteSha!==localSha) { await request(url,'DELETE',{message:'Remove corrupted attachment',sha:remoteSha}).catch(()=>{}); throw Error('GitHub je izmenio sadržaj fajla pri upisu. Fajl nije sačuvan.'); }
    }
    if(method==='PUT'||method==='DELETE'){globalThis.dispatchEvent?.(new Event('pit-ecu-archive-changed'));globalThis.dispatchEvent?.(new CustomEvent('pit-order-tool-changed',{detail:{id:order.id,owner:owner.uid}}));}
    if(method!=='GET')return true;
    const buf=await r.arrayBuffer(), want=/^[a-f0-9]{40}$/i.test(entry?.sha||'')?entry.sha.toLowerCase():'';
    if(want && await gitBlobSha(new Uint8Array(buf))!==want) {
      // Drugi put do istog blob-a (Git Blobs API, base64). Ako se poklapa sa otiskom, fajl je ispravan.
      try {
        const b=await request(base+'/git/blobs/'+want), j=b.ok?await b.json().catch(()=>null):null;
        if(j?.encoding==='base64'&&typeof j.content==='string') {
          const alt=Uint8Array.from(atob(j.content.replace(/\s/g,'')),c=>c.charCodeAt(0));
          if(await gitBlobSha(alt)===want) return new Blob([alt],{type:'application/octet-stream'});
        }
      } catch {}
      const got=new Uint8Array(buf); let bad=0; for(let i=0;i+2<got.length;i++) if(got[i]===0xEF&&got[i+1]===0xBF&&got[i+2]===0xBD)bad++;
      throw Error('Preuzeti fajl se ne poklapa sa onim na GitHub-u (očekivano '+(entry?.size??'?')+' B, dobijeno '+got.length+' B, EF BF BD: '+bad+'). Ako je „EF BF BD“ veći od 0, fajl je već pokvaren na GitHub-u i treba ga ponovo poslati iz originala.');
    }
    return new Blob([buf],{type:'application/octet-stream'});
  }
  let photoQueue = Promise.resolve();
  async function githubPhoto(id, method, body) {
    const owner = user();
    const repo = window.AUTODESK_PHOTO_REPOSITORY || '';
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) throw Error('Podesite GitHub repozitorijum za fotografije.');
    if (!/^\d+$/.test(String(id))) throw Error('Neispravan ID fotografije.');
    const key = tokenKey(), store = tokenStore();
    let photoToken = await store.get(key);
    if (!photoToken) {
      photoToken = await askPhotoToken();
      if (!photoToken) throw Error('GitHub token nije unet.');
      if (auth.currentUser?.uid !== owner.uid) throw Error('Nalog je promenjen.');
      await setPhotoToken(photoToken);
    }
    if (auth.currentUser?.uid !== owner.uid) throw Error('Nalog je promenjen.');
    const url = 'https://api.github.com/repos/' + repo + '/contents/photos/' + encodeURIComponent(owner.uid) + '/' + id + '.jpg';
    const request = async (verb, payload) => {
      const r = await fetch(url, {method:verb, cache:'no-store', headers:{Authorization:'Bearer '+photoToken, Accept:'application/vnd.github+json', 'X-GitHub-Api-Version':'2022-11-28', ...(payload ? {'Content-Type':'application/json'} : {})}, ...(payload ? {body:JSON.stringify(payload)} : {})});
      if (r.status === 401 && await store.get(key) === photoToken) await store.remove(key);
      return r;
    };
    const old = await request('GET');
    if (!old.ok && old.status !== 404) throw Error('GitHub: HTTP '+old.status);
    const existing = old.ok ? await old.json() : null;
    if (method === 'GET') return existing ? {data:(existing.content.replace(/\s/g,'').startsWith('JVBERi0')?'data:application/pdf;base64,':'data:image/jpeg;base64,')+existing.content.replace(/\s/g,'')} : null;
    if (method === 'DELETE' && !existing) return {ok:true};
    if (method === 'PUT' && !/^data:(?:image\/jpeg|application\/pdf);base64,[A-Za-z0-9+/]+={0,2}$/.test(body.data)) throw Error('Prilog mora biti JPEG ili PDF.');
    const payload = method === 'PUT' ? {message:'Store photo '+id, content:body.data.split(',')[1], ...(existing ? {sha:existing.sha} : {})} : {message:'Remove photo '+id, sha:existing.sha};
    const result = await request(method,payload);
    if (!result.ok) throw Error('GitHub: HTTP '+result.status);
    return {ok:true};
  }
  function photoRequest(id, method, body) {
    const task = photoQueue.then(() => githubPhoto(id,method,body));
    photoQueue = task.catch(() => {});
    return task;
  }
  async function putPhoto(id, dataUrl, orderId) {
    if (String(dataUrl).length > (String(dataUrl).startsWith('data:application/pdf;') ? 1050000 : PHOTO_MAX)) throw Error('Fotografija je prevelika čak i posle smanjivanja.');
    await photoRequest(id, 'PUT', {data:dataUrl, orderId});
  }
  async function getPhoto(id) {
    if (window.AUTODESK_PHOTO_REPOSITORY) {
      const photo = await photoRequest(id, 'GET');
      if (photo) return photo.data;
    }
    // Read-only compatibility for old photos until explicitly migrated.
    const d = await base().collection('photos').doc(String(id)).get();
    if (!d.exists) throw Error('Fotografija nije pronađena.');
    return d.data().data;
  }
  async function deletePhotos(ids) {
    for (const id of ids) await photoRequest(id, 'DELETE');
    await batchDelete(ids.map(id => base().collection('photos').doc(String(id))));
  }
  async function migratePhotos() {
    const snapshot = await base().collection('photos').get({source:'server'});
    let count=0;
    for (const doc of snapshot.docs) {
      const old=doc.data();
      const existing=await photoRequest(doc.id,'GET');
      if (existing && existing.data!==old.data) throw Error('Sukob fotografije '+doc.id+'; stara kopija je zadržana.');
      if (!existing) await putPhoto(doc.id,old.data,old.order_id);
      const verified=await photoRequest(doc.id,'GET');
      if (verified?.data!==old.data) throw Error('Provera fotografije nije uspela.');
      await doc.ref.delete();count++;
    }
    return count;
  }

  /* ---------- rezervne kopije ---------- */

  async function putBackup(name, text, kind = 'manual') {
    const ref = base().collection('backups').doc(name), chunks = split(text), col = ref.collection('chunks');
    for (let i = 0; i < chunks.length; i += 10) {
      const b = db.batch();
      chunks.slice(i, i + 10).forEach((t, j) => b.set(col.doc(String(i + j)), { text: t }));
      await b.commit();
    }
    await ref.set({ kind, ts: Date.now(), count: chunks.length, size: text.length });
  }
  async function listBackups() {
    const snap = await base().collection('backups').get();
    return snap.docs.map(d => ({ name: d.id, kind: d.data().kind || 'manual', ts: d.data().ts || 0, size: d.data().size || 0 })).sort((a, b) => b.ts - a.ts);
  }
  async function getBackup(name) {
    const ref = base().collection('backups').doc(name), meta = await ref.get();
    if (!meta.exists) throw Error('Kopija nije pronađena.');
    const docs = await Promise.all(Array.from({ length: meta.data().count }, (_, i) => ref.collection('chunks').doc(String(i)).get()));
    if (docs.some(d => !d.exists)) throw Error('Kopija je oštećena.');
    return docs.map(d => d.data().text).join('');
  }
  async function deleteBackup(name) {
    const ref = base().collection('backups').doc(name), meta = await ref.get();
    if (!meta.exists) return;
    await batchDelete(Array.from({ length: meta.data().count }, (_, i) => ref.collection('chunks').doc(String(i))));
    await ref.delete();
  }

  /* ---------- prijava ---------- */

  async function login(email, password) {
    if (!ready) throw Error('Firebase nije dostupan. Proverite internet vezu i config/firebase-config.js.');
    const result = await auth.signInWithEmailAndPassword(email, password);
    if (result.user.uid !== cfg.ownerUid) { await auth.signOut(); throw Error('Ovaj nalog nema pristup.'); }
    return result;
  }
  async function resetPassword(email) {
    if (!ready) throw Error('Firebase nije dostupan.');
    if (!email) throw Error('Unesite email adresu.');
    await auth.sendPasswordResetEmail(email);
  }
  async function changePassword(current, next) {
    const u = user();
    if (!current || !next || next.length < 6) throw Error('Unesite postojeću i novu lozinku (min. 6 znakova).');
    await u.reauthenticateWithCredential(firebase.auth.EmailAuthProvider.credential(u.email, current));
    await u.updatePassword(next);
  }

  /* ---------- lična vozila (zasebna celina) ----------
   * Potpuno odvojen koren u bazi: autodesk_private/{uid}/vehicles i /entries.
   * Ne dodiruje autodesk_users/{uid} (radni nalozi, klijenti, fotografije, kopije). */
  const privateRoot = () => db.collection('autodesk_private').doc(user().uid);

  return {
    privateRoot, privateDb: () => db, privateBatchDelete: batchDelete, privateStamp: stamp,
    ready, getMeta, loadState, saveState, primeCache, cacheMeta, putPhoto, getPhoto, deletePhotos, migratePhotos,
    putBackup, listBackups, getBackup, deleteBackup, login, resetPassword, changePassword,
    hasPhotoToken, setPhotoToken, clearPhotoToken, workshopRead, workshopWrite, orderFileRequest,
    logout: () => auth?.signOut(),
    currentUser: () => auth?.currentUser,
    waitForAuth: () => new Promise(resolve => {
      if (!ready) return resolve(null);
      const off = auth.onAuthStateChanged(u => { off(); resolve(u); }, () => resolve(null));
    })
  };
})();

window.CloudSync = CloudSync;
