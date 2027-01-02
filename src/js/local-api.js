'use strict';
function compareDocumentNumbers(a, b) {
  const key = row => {
    const match = /^(?:RN|PN|RA)-(\d+)(?:\/(\d{4}|\d{2})(?=$|-)|$)/i.exec(String(row.order_number || row.number || ''));
    const date = String(row.date || '');
    const year = match?.[2] ? Number(match[2]) + (match[2].length === 2 ? 2000 : 0) : Number(date.slice(0, 4)) || 0;
    return {year, seq: match ? Number(match[1]) : -1, date};
  };
  const x = key(a), y = key(b);
  return y.year - x.year || y.seq - x.seq || y.date.localeCompare(x.date) || String(b.id || '').localeCompare(String(a.id || ''), 'en', {numeric:true});
}

/*
 * "API" koji aplikacija koristi nad Firestore bazom (GitHub Pages izdanje nema server).
 *  - Evidencija se čuva lokalno kao JSON, a u Firestore-u kao pojedinačni zapisi sa revizijama.
 *  - Fotografije su zasebni dokumenti, smanjeni u pregledaču pre slanja.
 *  - Izmena uvek prvo proverava verziju u oblaku (jedno čitanje) i čuva se samo ako se verzija poklapa.
 *  - IndexedDB čuva lokalne izmene i osnovu za spajanje sa oblakom nakon povratka veze.
 */
const LocalAPI = (() => {
  const DBNAME = 'autodesk-pages-v1';
  const STATUSES = ['received', 'in_progress', 'waiting', 'done', 'delivered'];
  const ACTIVE = ['received', 'in_progress', 'waiting'];
  const RECHECK_MS = 600000;
  const EUR_RATE = 120;
  const BACKUP_DAYS = [1, 7, 15, 30];

  /* ---------- lokalna kopija (IndexedDB) ---------- */
  let connection;
  function open() {
    if (connection) return connection;
    connection = new Promise((resolve, reject) => {
      const r = indexedDB.open(DBNAME, 1);
      r.onupgradeneeded = () => r.result.createObjectStore('state');
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
    return connection;
  }
  const emptyState = () => ({ clients: [], vehicles: [], services: [], orders: [], photos: [], settings: { currency: 'RSD' }, seq: 0, ids: {} });
  async function localRead() {
    const db = await open();
    return new Promise((resolve, reject) => {
      const r = db.transaction('state', 'readonly').objectStore('state').get('main');
      r.onsuccess = () => resolve(r.result || emptyState());
      r.onerror = () => reject(r.error);
    });
  }
  async function localWrite(s) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const t = db.transaction('state', 'readwrite');
      t.objectStore('state').put(s, 'main');
      t.oncomplete = resolve;
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error || Error("Lokalno čuvanje je prekinuto."));
    });
  }

  /* ---------- pomoćne ---------- */
  const err = m => { throw Error(m); };
  const num = x => Number(x) || 0;
  const stamp = () => new Date().toISOString();
  function recordOrderStatus(o, status, at, initial=false) {
    const previous = initial ? null : (o.status || 'done');
    if (!initial && previous === status) return;
    o.statusHistory = [...(Array.isArray(o.statusHistory) ? o.statusHistory : []), {status, at, previous}];
    o.status = status;
  }
  const clone = x => structuredClone(x);
  const text = (x, max) => String(x ?? '').trim().slice(0, max);
  const intOrNull = (x, label) => {
    if (x === '' || x == null) return null;
    const n = Number(x);
    if (!Number.isFinite(n) || n < 0) err('Neispravna vrednost: ' + label + '.');
    return Math.round(n);
  };
  const money = x => Math.max(0, Math.round(num(x)));
  const dateOrNull = x => {
    if (!x) return null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(x) || Number.isNaN(Date.parse(x))) err('Neispravan datum.');
    return x;
  };
  const localToday = (offset = 0) => {
    const d = new Date(); d.setDate(d.getDate() + offset);
    const p = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  };
  const vehicleLabel = v => v ? [[v.make, v.model].filter(Boolean).join(' '), v.registration].filter(Boolean).join(' · ') : '';
  const blobToDataURL = blob => new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });

  // Brojač po punoj godini; stari brojevi se računaju prema datumu naloga.
  const orderYear = o => String(o.date || o.created_at || '').slice(0, 4);
  function orderSerial(o) {
    const m = /^RN-(\d+)(?:\/\d{2,4})?(?:-[A-Z0-9]+)?$/i.exec(o.order_number || '');
    return m ? Number(m[1]) : 0;
  }
  const yearKey = year => 'order_seq_' + year;
  const maxOrder = (s, year) => s.orders.reduce((max, o) => orderYear(o) === year ? Math.max(max, orderSerial(o)) : max, 0);
  const nextOrderNumber = (s, year) => Math.max(maxOrder(s, year), Number(s.ids[yearKey(year)]) || 0) + 1;
  function displayOrderNumber(o) {
    const m = /^RN-0*(\d+)(-[A-Z0-9]+)?$/i.exec(o.order_number || '');
    const year = orderYear(o);
    return m && /^\d{4}$/.test(year) ? 'RN-' + Number(m[1]) + '/' + year.slice(-2) + (m[2] || '') : o.order_number;
  }

  // Vehicle ownership is authoritative for all linked work orders.
  function reconcileOwners(s) {
    const clients = new Map(s.clients.map(c => [String(c.id), c.id]));
    const owners = new Map(s.vehicles.map(v => [String(v.id), clients.get(String(v.client_id))]));
    let changed = false;
    for (const o of s.orders) {
      const owner = owners.get(String(o.vehicle_id));
      if (owner != null && o.client_id !== owner) { o.client_id = owner; changed = true; }
    }
    return changed;
  }

  function normalize(s) {
    const out = { ...emptyState(), ...s };
    for (const k of ['clients', 'vehicles', 'services', 'orders', 'photos']) if (!Array.isArray(out[k])) out[k] = [];
    out.settings = { currency: 'RSD', ...(out.settings || {}) };
    out.ids = out.ids || {};
    return out;
  }

  /** Smanjuje fotografiju tako da stane u jedan Firestore dokument. */
  async function compress(blob) {
    const url = URL.createObjectURL(blob);
    try {
      const img = new Image();
      img.src = url;
      try { await img.decode(); } catch { err('Format fotografije nije podržan. Koristite JPG ili PNG.'); }
      let max = 1600, quality = .78;
      for (let i = 0; i < 7; i++) {
        const r = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(img.naturalWidth * r));
        c.height = Math.max(1, Math.round(img.naturalHeight * r));
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, c.width, c.height);
        ctx.drawImage(img, 0, 0, c.width, c.height);
        const out = c.toDataURL('image/jpeg', quality);
        if (out.length <= 750000) return out;
        max = Math.round(max * .8);
        quality = Math.max(.5, quality - .06);
      }
      err('Fotografiju nije moguće dovoljno smanjiti.');
    } finally { URL.revokeObjectURL(url); }
  }

  /** Prebacuje fotografije i rezervne kopije iz starog formata (unutar evidencije) u zasebne dokumente. */
  async function migrate(s) {
    let changed = false;
    for (const p of s.photos) {
      if (!p.blob && !p.data) continue;
      let data = p.data || await blobToDataURL(p.blob);
      if (!data.startsWith('data:application/pdf;') && data.length > 750000) data = await compress(await (await fetch(data)).blob());
      await CloudSync.putPhoto(p.id, data, p.work_order_id);
      delete p.blob; delete p.data;
      changed = true;
    }
    if (s.backups && Object.keys(s.backups).length) {
      for (const [name, snap] of Object.entries(s.backups)) {
        const copy = { ...snap, photos: (snap.photos || []).map(({ id, work_order_id, mime, name }) => ({ id, work_order_id, ...(mime?{mime,name}: {}) })) };
        delete copy.backups;
        await CloudSync.putBackup(name.replace(/\.json$/, ''), JSON.stringify(copy), 'manual');
      }
    }
    if ('backups' in s) { delete s.backups; changed = true; }
    return changed;
  }

  /* ---------- sinhronizacija ---------- */
  let snapshot = null, version = 0, lastCheck = 0, lastSync = 0, offline = false;
  let initial = null, mutex = Promise.resolve();

  let pendingBase = null, conflict = '', hydrated = false;
  const same = (a,b) => JSON.stringify(a) === JSON.stringify(b);
  async function persist(s, base = pendingBase, v = version) {
    const cloud = CloudSync.cacheMeta?.();
    await localWrite({...s, __sync: {base, version: v, cloud: cloud?.version === v ? cloud : null}});
  }
  async function hydrate() {
    if (hydrated) return;
    const raw = await localRead(), meta = raw.__sync;
    delete raw.__sync;
    if (meta || raw.clients.length || raw.orders.length || raw.vehicles.length || raw.services.length) {
      snapshot = normalize(raw); version = meta?.version ?? -1; pendingBase = meta?.base || null;
      if (meta?.cloud?.version === version) CloudSync.primeCache(meta.cloud, pendingBase || snapshot);
    }
    hydrated = true;
  }
  function merge(base, local, remote) {
    const result = clone(remote);
    if ((local.settings.currency !== base.settings.currency && !same(remote,base)) || (remote.settings.currency !== base.settings.currency && !same(local,base))) throw Error('Sukob promene valute. Lokalni podaci su zadržani.');
    const choose = (b,l,r,label) => {
      if (same(l,b)) return r;
      if (same(r,b) || same(l,r)) return l;
      throw Error('Sukob izmena: ' + label + '. Lokalna izmena je zadržana.');
    };
    for (const k of ['clients','vehicles','services','orders','photos']) {
      const maps = [base,local,remote].map(s => new Map(s[k].map(x => [x.id,x])));
      result[k] = [...new Set(maps.flatMap(m => [...m.keys()]))].map(id => choose(...maps.map(m => m.get(id)), k + ' #' + id)).filter(Boolean);
    }
    const creditMaps=[base,local,remote].map(s=>new Map((s.creditPurchases||[]).map(x=>[x.id,x])));
    result.creditPurchases=[...new Set(creditMaps.flatMap(m=>[...m.keys()]))].map(id=>choose(...creditMaps.map(m=>m.get(id)),'kupovina kredita #'+id)).filter(Boolean);
    result.settings = choose(base.settings,local.settings,remote.settings,'podešavanja');
    result.seq = Math.max(local.seq,remote.seq);
    result.ids = {...remote.ids};
    for (const k of Object.keys(local.ids)) {
      if (k.startsWith('order_seq_') && same(remote.ids[k], base.ids[k])) result.ids[k] = local.ids[k];
      else result.ids[k] = Math.max(local.ids[k] || 0,remote.ids[k] || 0);
    }
    reconcileOwners(result);
    if (result.vehicles.some(v => !result.clients.some(c => c.id === v.client_id)) || result.orders.some(o => !result.vehicles.some(v => v.id === o.vehicle_id && v.client_id === o.client_id) || !result.clients.some(c => c.id === o.client_id)) || result.photos.some(p => !result.orders.some(o => o.id === p.work_order_id))) throw Error('Sukob povezanih zapisa. Lokalna izmena je zadržana.');
    if (new Set(result.orders.map(o => o.order_number)).size !== result.orders.length) throw Error('Sukob brojeva naloga. Lokalna izmena je zadržana.');
    return result;
  }
  async function pull() {
    await hydrate();
    if (!navigator.onLine) throw Error('Nema interneta.');
    const meta = await CloudSync.getMeta();
    if (pendingBase) {
      const remote = meta ? (await CloudSync.loadState(meta)) : {meta:null,state:emptyState()};
      let merged;
      try { merged = merge(pendingBase,snapshot,normalize(remote.state)); }
      catch(e) { conflict = e.message; throw e; }
      const v = await CloudSync.saveState(merged,remote.meta?.version || 0);
      await persist(merged,null,v); snapshot = merged; version = v; pendingBase = null; conflict = '';
    } else if (!meta) {
      const local = snapshot || emptyState();
      if (local.clients.length || local.orders.length || local.vehicles.length || local.services.length) {
        await migrate(local); reconcileOwners(local); version = await CloudSync.saveState(local,0); snapshot = local;
      } else { snapshot = emptyState(); version = 0; }
      await persist(snapshot,null,version);
    } else if (!snapshot || meta.version !== version || (CloudSync.cacheMeta?.()?.generation && CloudSync.cacheMeta().generation !== meta.generation)) {
      const {meta:m,state} = await CloudSync.loadState(meta), s = normalize(state);
      version = m.version || 0;
      if ((await migrate(s)) | reconcileOwners(s)) version = await CloudSync.saveState(s,version);
      await persist(s,null,version); snapshot = s;
    }
    if (meta && meta.version === version && !pendingBase) {
      const hadMeta = CloudSync.cacheMeta?.();
      CloudSync.primeCache(meta,snapshot);
      // Repair old local copies missing the generation pointer, even when versions match.
      if (!hadMeta || hadMeta.generation !== meta.generation) await persist(snapshot,null,version);
    }
    if (snapshot && !pendingBase) {
      const repaired = clone(snapshot);
      if (reconcileOwners(repaired)) {
        const v = await CloudSync.saveState(repaired,version);
        await persist(repaired,null,v); snapshot = repaired; version = v;
      }
    }
    lastCheck = lastSync = Date.now(); offline = false;
  }
  async function ensure(fresh) {
    if (!window.CloudSync?.ready) err('Firebase nije dostupan.');
    await hydrate();
    if (!navigator.onLine) { offline = true; if (!snapshot) err('Prvo učitavanje zahteva internet.'); return; }
    if (!snapshot || !lastCheck || (Date.now()-lastCheck > RECHECK_MS && (typeof document === 'undefined' || !document.hidden || fresh)) || (fresh && pendingBase)) {
      try { initial ??= pull().finally(() => { initial = null; }); await initial; }
      catch(e) { offline = true; lastCheck = Date.now(); if (!snapshot) throw e; }
    }
  }
  async function read(fresh = false) { await ensure(fresh); return clone(snapshot); }
  async function write(s) {
    reconcileOwners(s);
    const base = pendingBase || clone(snapshot);
    await persist(s,base,version); snapshot = clone(s); pendingBase = base;
    if (offline || !navigator.onLine) { offline = true; return; }
    try {
      const v = await CloudSync.saveState(s,version);
      await persist(s,null,v); version = v; pendingBase = null; conflict = ''; lastCheck = lastSync = Date.now();
    } catch(e) { offline = true; if(e.code === 'conflict') { try { await pull(); } catch(e) { console.warn(e.message); } } }
  }

  // Serialize across browser tabs when Web Locks are available. Reload persisted
  // pending state inside the lock so a stale tab cannot overwrite another tab.
  const lock = fn => {
    const work = () => navigator.locks?.request ? navigator.locks.request(DBNAME, async () => {
      const previous = snapshot, previousVersion = version, previousBase = pendingBase;
      hydrated = false;
      await hydrate();
      if (previousVersion !== version || !same(previous,snapshot) || !same(previousBase,pendingBase)) { lastCheck = 0; conflict = ''; }
      return fn();
    }) : fn();
    const run = mutex.then(work, work); mutex = run.catch(() => {}); return run;
  };

  /* ---------- fotografije ---------- */
  const photoCache = new Map();
  async function photoData(id) {
    if (photoCache.has(id)) return photoCache.get(id);
    const data = await CloudSync.getPhoto(id);
    photoCache.set(id, data);
    if (photoCache.size > 60) photoCache.delete(photoCache.keys().next().value);
    return data;
  }

  /* ---------- čišćenje unosa ---------- */
  const cleanClient = b => {
    const name = text(b.name, 120);
    if (!name) err('Unesite ime klijenta.');
    return { name, phone: text(b.phone, 40), email: text(b.email, 120), notes: text(b.notes, 2000) };
  };
  const cleanVehicle = (b, s) => {
    const client_id = num(b.client_id);
    if (!s.clients.some(c => c.id === client_id)) err('Klijent ne postoji.');
    const make = text(b.make, 60), model = text(b.model, 60);
    if (!make || !model) err('Marka i model su obavezni.');
    const vin = text(b.vin, 25).replace(/[\s-]+/g, '').toUpperCase();
    if (vin && !/^[A-Z0-9]{17}$/.test(vin)) err('VIN mora imati tačno 17 karaktera (slova i cifre).');
    return {
      client_id, make, model, year: intOrNull(b.year, 'godište'), engine: text(b.engine, 60), power: text(b.power, 40), fuel: text(b.fuel, 40),
      registration: text(b.registration, 20).toUpperCase(), vin, mileage: intOrNull(b.mileage, 'kilometraža'), notes: text(b.notes, 2000)
    };
  };
  const cleanService = b => {
    const name = text(b.name, 120);
    if (!name) err('Naziv usluge je obavezan.');
    return { name, price_amount: money(b.price_amount) };
  };
  const cleanOrder = (b, s) => {
    const client_id = num(b.client_id), vehicle_id = num(b.vehicle_id);
    if (!s.clients.some(c => c.id === client_id)) err('Klijent ne postoji.');
    if (!s.vehicles.some(v => v.id === vehicle_id && v.client_id === client_id)) err('Vozilo ne pripada izabranom klijentu.');
    const description = text(b.description, 5000);
    const status = b.status === 'delivered' ? 'done' : (b.status || 'received');
    if (['done','delivered'].includes(status) && !description) err('Unesite opis izvršenog posla pre završavanja naloga.');
    if (!STATUSES.includes(status)) err('Neispravan status naloga.');
    return {
      date: dateOrNull(b.date) || err('Datum je obavezan.'), client_id, vehicle_id, status,
      complaint: text(b.complaint, 3000), description, dtc_codes: text(b.dtc_codes, 500), dtc_details: text(b.dtc_details, 12000), notes: text(b.notes, 5000),
      mileage: intOrNull(b.mileage, 'kilometraža'), next_service_date: dateOrNull(b.next_service_date), next_service_km: intOrNull(b.next_service_km, 'sledeći servis (km)'),
      spent_amount: money(b.spent_amount), charged_amount: money(b.charged_amount),
      ...(Object.prototype.hasOwnProperty.call(b,'order_parts')?{order_parts:(Array.isArray(b.order_parts)?b.order_parts:[]).map(r=>{const name=text(r.name,250),qty=Number(r.qty),price=Number(r.price);if(!name||!Number.isFinite(qty)||qty<=0||!Number.isSafeInteger(price)||price<0)err('Proverite naziv, količinu i cenu dela.');return {name,catalog:text(r.catalog,160),qty,price};})}:{}),
      ...(Object.prototype.hasOwnProperty.call(b,'order_parts_spent_included')?{order_parts_spent_included:b.order_parts_spent_included===true||b.order_parts_spent_included==='1'}:{}),
      ...(Object.prototype.hasOwnProperty.call(b,'order_labor')?{order_labor:money(b.order_labor)}:{}),
      ...(Object.prototype.hasOwnProperty.call(b,'earning_tool')?{earning_tool:['foxflash','flex','otofix','other','mixed','unknown'].includes(b.earning_tool)?b.earning_tool:'unknown'}:{}),
      ...Object.fromEntries(['ecu_make','ecu_model','ecu_hw','ecu_sw','ecu_notes'].filter(k=>Object.prototype.hasOwnProperty.call(b,k)).map(k=>[k,text(b[k],k==='ecu_notes'?2000:160)]))
    };
  };
  const bumpMileage = (s, vehicle_id, km) => {
    if (km == null) return;
    const v = s.vehicles.find(x => x.id === vehicle_id);
    if (v && km > num(v.mileage)) v.mileage = km;
  };

  /* ---------- prikaz naloga ---------- */
  function rich(s, o) {
    const c = s.clients.find(x => x.id === o.client_id), v = s.vehicles.find(x => x.id === o.vehicle_id);
    return {
      ...o, order_number: displayOrderNumber(o), status: o.status === 'delivered' ? 'done' : (o.status || 'done'), client_name: c?.name || '', client_phone: c?.phone || '', client_email: c?.email || '',
      vehicle_name: vehicleLabel(v), vehicle_make: v?.make || '', vehicle_model: v?.model || '', vehicle_registration: v?.registration || '', vehicle_vin: v?.vin || '',
      vehicle_year: v?.year ?? null, vehicle_engine: v?.engine || '', vehicle_power: v?.power || '', vehicle_fuel: v?.fuel || '', vehicle_mileage: v?.mileage ?? null,
      difference: num(o.charged_amount) - num(o.spent_amount)
    };
  }
  // Najnoviji prvo: datum, pa redni broj naloga (RN-12/26 → 12), pa id.
  const orderSeq = o => { const m = /^RN-0*(\d+)/i.exec(String(o.order_number || '')); return m ? Number(m[1]) : 0; };
  const sortOrders = rows => rows.sort((a, b) => b.date.localeCompare(a.date) || orderSeq(b) - orderSeq(a) || b.id - a.id);
  const inRange = (o, q) => (!q.get('from') || o.date >= q.get('from')) && (!q.get('to') || o.date <= q.get('to'));
  const codesOf = o => [...new Set(String(o.dtc_codes || '').split(/[,;\n]+/).map(x => x.trim().split(/\s+/)[0]?.toUpperCase()).filter(Boolean))];

  const csvField = x => {
    let t = String(x ?? '');
    if (/^[=+\-@\t\r]/.test(t)) t = "'" + t;
    return '"' + t.replace(/"/g, '""') + '"';
  };
  function buildCsv(rows, currency, statusLabels) {
    const cols = [
      ['order_number', 'Nalog'], ['date', 'Datum'], ['status', 'Status'], ['client_name', 'Klijent'], ['vehicle_name', 'Vozilo'], ['mileage', 'Kilometraža'],
      ['complaint', 'Prijavljeni problem'], ['dtc_codes', 'Kodovi grešaka'], ['dtc_details', 'DTC opisi / status'], ['description', 'Opis posla'], ['notes', 'Napomena'],
      ['spent_amount', 'Potrošeno'], ['charged_amount', 'Naplaćeno'], ['difference', 'Razlika']
    ];
    const cell = (o, k) => {
      if (['spent_amount', 'charged_amount', 'difference'].includes(k)) return (num(o[k]) / 100).toFixed(2).replace('.', ',');
      if (k === 'status') return statusLabels[o.status] || o.status;
      return o[k];
    };
    // Tačka-zarez i decimalni zarez: tako se CSV ispravno otvara u srpskom Excelu.
    const head = cols.map(c => csvField(c[1])).concat(csvField('Valuta')).join(';');
    const body = rows.map(o => cols.map(([k]) => csvField(cell(o, k))).concat(csvField(currency)).join(';'));
    return new Blob(['\ufeff' + [head, ...body].join('\r\n')], { type: 'text/csv;charset=utf-8' });
  }
  const STATUS_LABELS = { received: 'Primljeno', in_progress: 'U radu', waiting: 'Čeka deo', done: 'Završeno', delivered: 'Završeno' };

  /* ---------- rezervne kopije ---------- */
  const backupName = kind => kind === 'auto' ? localToday() + '_auto' : stamp().replace(/[:.]/g, '-') + '_' + kind;
  async function snapshotJson(s) { const c = clone(s); delete c.backups; return JSON.stringify(c); }
  async function pruneBackups(all = null) {
    all ||= await CloudSync.listBackups();
    const autos = all.filter(b => b.kind === 'auto'), others = all.filter(b => b.kind !== 'auto');
    // Čuva se poslednjih 10 automatskih i 30 ručnih kopija.
    for (const b of [...autos.slice(10), ...others.slice(30)]) await CloudSync.deleteBackup(b.name).catch(() => {});
  }
  async function makeBackup(kind = 'manual', existing = null) {
    const s = await read(true), name = backupName(kind);
    if (offline || pendingBase) err('Prvo sinhronizujte evidenciju.');
    await CloudSync.putBackup(name, await snapshotJson(s), kind);
    await pruneBackups(existing ? [{name,kind,ts:Date.now()}, ...existing.filter(b => b.name !== name)] : null).catch(() => {});
    return name;
  }
  /** Pravi automatsku kopiju ako je od poslednje prošlo izabrani broj dana (1, 7, 15 ili 30). */
  async function autoBackup() {
    const st = await read(), days = BACKUP_DAYS.includes(Number(st.settings.backup_days)) ? Number(st.settings.backup_days) : 30;
    if (offline || pendingBase) return null;
    const key = 'autodesk_auto_backup_schedule_v2';
    let schedule = {};
    try { schedule = JSON.parse(localStorage.getItem(key) || '{}'); } catch (_) {}
    const now = Date.now(), interval = days * 86400000 - 6 * 3600000;
    if (schedule.last && now - schedule.last < interval) return null;
    const all = await CloudSync.listBackups();
    const last = all.find(b => b.kind === 'auto');
    if (last && now - last.ts < interval) {
      localStorage.setItem(key, JSON.stringify({last:last.ts}));
      return null;
    }
    const name = await makeBackup('auto', all);
    localStorage.setItem(key, JSON.stringify({last:Date.now()}));
    return name;
  }

  async function replaceAll(parsed) {
    if (!['clients', 'vehicles', 'services', 'orders'].every(k => Array.isArray(parsed[k]))) err('Neispravna kopija.');
    {
      const current = await read(true);
      if (offline || pendingBase) err('Prvo sinhronizujte evidenciju.');
      await CloudSync.putBackup(backupName('pre-restore'), await snapshotJson(current), 'pre-restore');
      const next = normalize(parsed);
      delete next.backups;
      next.photos = (parsed.photos || []).map(p => ({ id: p.id, work_order_id: p.work_order_id, ...(p.mime?{mime:p.mime,name:p.name}: {}) }));
      for (const p of parsed.photos || []) {
        if (p.data) {
          let data = p.data;
          if (!data.startsWith('data:application/pdf;') && data.length > 750000) data = await compress(await (await fetch(data)).blob());
          await CloudSync.putPhoto(p.id, data, p.work_order_id);
        }
      }
      const keep = new Set(next.photos.map(p => p.id));
      await write(next);
      const stale = current.photos.filter(p => !keep.has(p.id)).map(p => p.id);
      if (stale.length) await CloudSync.deletePhotos(stale).catch(() => {});
      photoCache.clear();
    }
  }

  /* ---------- glavni ulaz ---------- */
  async function call(url, opt = {}) {
    const method = (opt.method || 'GET').toUpperCase();
    return lock(() => exec(url, opt, method));
  }

  async function exec(url, opt, method) {
    const u = new URL(url, 'https://local.invalid'), parts = u.pathname.split('/').filter(Boolean), table = parts[0], key = Number(parts[1]), q = u.searchParams;
    if (method !== 'GET' && typeof localStorage !== 'undefined' && localStorage.getItem('pitClientMode') === '1') err('Režim za klijente je samo za pregled.');
    if (table === 'health') return { ok: true, offline, lastSync };
    const s = await read(method !== 'GET');
    if (method !== 'GET' && conflict) err(conflict + ' Pre novih izmena izvezite lokalnu kopiju.');
    const body = opt.body instanceof FormData ? opt.body : opt.body ? JSON.parse(opt.body) : {};
    const save = async result => { await write(s); if(typeof ClientPortal!== 'undefined' && table==='orders' && ['PUT','PATCH','DELETE','POST'].includes(method) && parts[2]!=='photos' && (key||parts[1]==='finish-all')) {try {if(method==='DELETE') await ClientPortal.revoke(key); else {for(const o of s.orders.filter(o=>o.id===key||parts[1]==='finish-all')) await ClientPortal.sync(rich(s,o));}}catch(e){if(typeof toast==='function')toast('Portal nije sinhronizovan: '+e.message);}} return result; };
    const next = t => { let id; do { const a = crypto.getRandomValues(new Uint32Array(2)); id = (a[0] & 0xffff) * 4294967296 + a[1]; } while (!id || s[t].some(x => x.id === id)); return id; };
    if (method !== 'GET' && (offline || pendingBase) && (table === 'photos' || table === 'backups' || parts[2] === 'photos' || (table === 'orders' && method === 'DELETE' && s.photos.some(p => p.work_order_id === key)))) err('Za ovu operaciju je potrebna veza i sinhronizovana evidencija.');

    if (table === 'orders' && parts[1] === 'renumber') {
      if (offline || pendingBase || !navigator.onLine || conflict) err('Prvo sinhronizujte evidenciju.');
      const rows = [...s.orders];
      if (rows.some(o => !/^\d{4}-\d{2}-\d{2}$/.test(o.date || '') || !Number.isFinite(Date.parse(o.date)))) err('Svi nalozi moraju imati ispravan datum.');
      rows.sort((a,b) => a.date.localeCompare(b.date) || String(a.created_at||'').localeCompare(String(b.created_at||'')) || a.id-b.id);
      const counts = {}, plan = rows.filter(o=>o.date >= '2026-01-01').map(o=>{const y=orderYear(o);return {id:o.id,date:o.date,old:o.order_number,new:'RN-'+(counts[y]=(counts[y]||0)+1)+'/'+y};});
      if(method==='GET') return {done:!!s.settings.order_renumbered_v2,plan,revision:version};
      if(method!=='POST'||body.confirm!==true||body.revision!==version||JSON.stringify(body.plan)!==JSON.stringify(plan)) err('Evidencija je promenjena. Ponovo otvorite pregled.');
      if(s.settings.order_renumbered_v2) err('Numeracija je već sređena.');
      const backup=backupName('manual');
      await CloudSync.putBackup(backup,await snapshotJson(s),'manual');
      const byId=new Map(plan.map(x=>[x.id,x]));
      for(const o of s.orders){const x=byId.get(o.id);if(x&&x.old!==x.new){o.previous_order_numbers=[...new Set([...(o.previous_order_numbers||[]),x.old])];o.order_number=x.new;}}
      for(const [y,n] of Object.entries(counts)) s.ids[yearKey(y)]=n;
      s.settings.order_renumbered_v2=true;
      const v=await CloudSync.saveState(s,version);
      await persist(s,null,v);snapshot=clone(s);version=v;pendingBase=null;lastCheck=lastSync=Date.now();
      return {count:plan.length,backup};
    }

    if (table === 'credit-purchases') {
      if (typeof localStorage !== 'undefined' && localStorage.getItem('pitClientMode') === '1') err('Interna evidencija nije dostupna.');
      const rows = Array.isArray(s.creditPurchases) ? s.creditPurchases : [];
      if (method === 'GET') return clone(rows);
      const index = rows.findIndex(r => r.id === key);
      if (method === 'DELETE') { if(index<0) err('Kupovina nije pronađena.'); rows.splice(index,1); s.creditPurchases=rows; return save({ok:true}); }
      if (!['POST','PUT'].includes(method)) err('Nepodržana operacija.');
      if (method==='PUT' && index<0) err('Kupovina nije pronađena.');
      const date=dateOrNull(body.date), quantity=Number(body.quantity), cents=Number(body.cents);
      if (!date || new Date(date).toISOString().slice(0,10)!==date || !['bv','stg'].includes(body.provider) || !Number.isSafeInteger(quantity) || quantity<1 || !Number.isSafeInteger(cents) || cents<0) err('Proverite datum, količinu i iznos.');
      s.creditPurchases=rows;
      const row={id:method==='POST'?next('creditPurchases'):key,date,provider:body.provider,quantity,cents};
      if(method==='POST') rows.push(row); else rows[index]=row;
      return save(row);
    }

    if (table === 'settings') {
      if (method === 'GET') return { ...clone(s.settings), next_order_number: nextOrderNumber(s, localToday().slice(0, 4)), order_year: localToday().slice(0, 4) };
      if ('next_order_number' in body) {
        if (offline || pendingBase) err('Za promenu broja naloga potrebna je sinhronizovana evidencija.');
        const year = localToday().slice(0, 4), n = Number(body.next_order_number);
        if (String(body.order_year) !== year) err('Godina se promenila. Ponovo otvorite podešavanja.');
        if (!Number.isSafeInteger(n) || n < 1 || n > 999999 || n <= maxOrder(s, year)) err('Broj mora biti veći od najvećeg postojećeg naloga u ovoj godini (' + maxOrder(s, year) + ').');
        s.ids[yearKey(year)] = n - 1;
      }
      const old = s.settings.currency || 'RSD', currency = body.currency || old;
      if (!['RSD', 'EUR'].includes(currency)) err('Nepodržana valuta.');
      if (currency !== old) {
        if (body.confirm_conversion !== true) err('Potvrdite konverziju.');
        const f = old === 'RSD' ? 1 / EUR_RATE : EUR_RATE;
        for (const o of s.orders) { o.spent_amount = Math.round(num(o.spent_amount) * f); o.charged_amount = Math.round(num(o.charged_amount) * f); if(o.order_labor!=null)o.order_labor=Math.round(o.order_labor*f); if(Array.isArray(o.order_parts))o.order_parts.forEach(r=>r.price=Math.round(r.price*f)); }
        for (const x of s.services) x.price_amount = Math.round(num(x.price_amount) * f);
      }
      s.settings.currency = currency;
      if ('workshop_name' in body) s.settings.workshop_name = text(body.workshop_name, 120);
      if ('workshop_info' in body) s.settings.workshop_info = text(body.workshop_info, 1000);
      if (['DD.MM.YYYY', 'YYYY-MM-DD'].includes(body.date_format)) s.settings.date_format = body.date_format;
      if (BACKUP_DAYS.includes(Number(body.backup_days))) s.settings.backup_days = Number(body.backup_days);
      const result = await save({ ok: true, currency, converted: currency !== old });
      return result;
    }

    if (['clients', 'vehicles', 'services'].includes(table)) {
      const a = s[table];
      if (method === 'GET') {
        const search = (q.get('search') || '').toLowerCase();
        let result = clone(a).sort((x, y) => y.id - x.id);
        if (table === 'vehicles') {
          // ID-evi su nasumični, pa se redosled dodavanja ne može čitati iz ID-a.
          // Vozila bez created_at (stara) dobijaju procenu iz prvog naloga; _pos je mesto u lokalnoj evidenciji.
          const first = new Map();
          for (const o of s.orders) {
            const t = String(o.created_at || o.date || '');
            if (t && (!first.has(o.vehicle_id) || t < first.get(o.vehicle_id))) first.set(o.vehicle_id, t);
          }
          const pos = new Map(a.map((v, i) => [v.id, i]));
          result = result.map(v => ({ ...v, added_at: v.created_at || first.get(v.id) || '', _pos: pos.get(v.id) }));
        }
        if (search) result = result.filter(x => Object.values(x).some(v => String(v ?? '').toLowerCase().includes(search)));
        return result;
      }
      if (method === 'DELETE') {
        if (table === 'clients' && (s.vehicles.some(v => v.client_id === key) || s.orders.some(o => o.client_id === key))) err('Klijent ima povezana vozila ili naloge. Istorija je zaštićena.');
        if (table === 'vehicles' && s.orders.some(o => o.vehicle_id === key)) err('Vozilo ima radne naloge. Istorija je zaštićena.');
        const i = a.findIndex(x => x.id === key);
        if (i < 0) err('Zapis nije pronađen.');
        a.splice(i, 1);
        return save({ ok: true });
      }
      const values = table === 'clients' ? cleanClient(body) : table === 'vehicles' ? cleanVehicle(body, s) : cleanService(body);
      if (method === 'POST') { const record = { ...values, id: next(table), ...(table === 'vehicles' ? { created_at: stamp() } : {}) }; a.push(record); return save(clone(record)); }
      if (method === 'PUT') {
        const i = a.findIndex(x => x.id === key);
        if (i < 0) err('Zapis nije pronađen.');
        a[i] = { ...a[i], ...values, id: key };
        return save(clone(a[i]));
      }
    }

    if (table === 'orders') {
      if (parts[1] === 'finish-all' && method === 'POST') {
        if (s.orders.some(o => ACTIVE.includes(o.status) && !String(o.description || '').trim())) err('Neki otvoreni nalozi nemaju opis izvršenog posla. Dopunite ih pre završavanja.');
        let updated = 0;
        for (const o of s.orders) if (ACTIVE.includes(o.status)) { o.updated_at = stamp(); recordOrderStatus(o, 'done', o.updated_at); updated++; }
        return updated ? save({ ok: true, updated }) : { ok: true, updated: 0 };
      }
      if (parts[2] === 'status' && method === 'PATCH') {
        const o = s.orders.find(x => x.id === key);
        if (!o) err('Nalog nije pronađen.');
        if (!STATUSES.includes(body.status)) err('Neispravan status.');
        if (['done','delivered'].includes(body.status) && !String(o.description || '').trim()) err('Unesite opis izvršenog posla pre završavanja naloga.');
        o.updated_at = stamp(); recordOrderStatus(o, body.status === 'delivered' ? 'done' : body.status, o.updated_at);
        return save({ ok: true, status: o.status });
      }
      if (parts[2] === 'photos' && method === 'POST') {
        if (!s.orders.some(o => o.id === key)) err('Nalog nije pronađen.');
        const files = body.getAll('photos');
        if (s.photos.filter(p => p.work_order_id === key).length + files.length > 12) err('Najviše 12 priloga po nalogu.');
        const added = [];
        try {
          for (const f of files) {
            const pdf = f.type === 'application/pdf' || (!f.type && /\.pdf$/i.test(f.name));
            if (!pdf && !f.type.startsWith('image/')) err('Dozvoljene su slike i PDF dokumenti.');
            if (pdf && (f.size > 750 * 1024 || await f.slice(0,5).text() !== '%PDF-')) err('PDF mora biti ispravan i do 750 KB.');
            if (f.size > 25 * 1024 * 1024) err('Fotografija je prevelika (najviše 25 MB).');
            const id = next('photos');
            await CloudSync.putPhoto(id, pdf ? await blobToDataURL(new Blob([f],{type:'application/pdf'})) : await compress(f), key);
            added.push(id);
            s.photos.push({ id, work_order_id: key, ...(pdf?{mime:'application/pdf',name:f.name}: {}) });
          }
          return await save({ ok: true, added: added.length });
        } catch (e) {
          if (added.length && !pendingBase) await CloudSync.deletePhotos(added).catch(() => {});
          throw e;
        }
      }
      if (method === 'GET') {
        if (key) {
          const o = s.orders.find(x => x.id === key);
          if (!o) err('Nalog nije pronađen.');
          return { ...rich(s, o), photos: s.photos.filter(p => p.work_order_id === key).map(p => ({ id: p.id, mime:p.mime, name:p.name })) };
        }
        const st = q.get('status'), search = (q.get('search') || '').toLowerCase();
        let rows = s.orders.filter(o => {
          const status = o.status === 'delivered' ? 'done' : (o.status || 'done');
          return (!st || (st === 'active' ? ACTIVE.includes(status) : status === st)) && inRange(o, q) &&
            (!q.get('client_id') || o.client_id === num(q.get('client_id'))) && (!q.get('vehicle_id') || o.vehicle_id === num(q.get('vehicle_id')));
        }).map(o => rich(s, o));
        if (search) rows = rows.filter(o => [displayOrderNumber(o), o.order_number, o.description, o.complaint, o.dtc_codes, o.dtc_details, o.client_name, o.vehicle_name].some(x => String(x || '').toLowerCase().includes(search)));
        return sortOrders(rows);
      }
      if (method === 'DELETE') {
        const i = s.orders.findIndex(o => o.id === key);
        if (i < 0) err('Nalog nije pronađen.');
        const gone = s.photos.filter(p => p.work_order_id === key).map(p => p.id);
        s.orders.splice(i, 1);
        s.photos = s.photos.filter(p => p.work_order_id !== key);
        const result = await save({ ok: true });
        if (gone.length && !pendingBase) await CloudSync.deletePhotos(gone).catch(() => {});
        return result;
      }
      const values = cleanOrder(body, s);
      bumpMileage(s, values.vehicle_id, values.mileage);
      if (method === 'POST') {
        const year = values.date.slice(0, 4), serial = nextOrderNumber(s, year), id = next('orders');
        s.ids[yearKey(year)] = serial;
        const o = { ...values, id, order_number: 'RN-' + serial + '/' + year + (offline ? '-' + id.toString(36).toUpperCase() : ''), created_at: stamp(), updated_at: stamp() };
        recordOrderStatus(o, o.status, o.created_at, true);
        s.orders.push(o);
        return save(rich(s, o));
      }
      if (method === 'PUT') {
        const i = s.orders.findIndex(o => o.id === key);
        if (i < 0) err('Nalog nije pronađen.');
        if (orderYear(s.orders[i]) !== values.date.slice(0, 4)) err('Godina izdatog radnog naloga ne može se menjati.');
        const at = stamp();
        recordOrderStatus(s.orders[i], values.status, at);
        s.orders[i] = { ...s.orders[i], ...values, id: key, updated_at: at };
        return save(rich(s, s.orders[i]));
      }
    }

    if (table === 'photos') {
      const i = s.photos.findIndex(p => p.id === key);
      if (method === 'GET') return await (await fetch(await photoData(key))).blob();
      if (i < 0) err('Fotografija nije pronađena.');
      if (method === 'DELETE') {
        s.photos.splice(i, 1);
        const result = await save({ ok: true });
        if (!pendingBase) await CloudSync.deletePhotos([key]).catch(() => {});
        photoCache.delete(key);
        return result;
      }
    }

    if (table === 'reminders') {
      const cutoff = localToday(30), latest = new Map();
      for (const o of sortOrders([...s.orders])) if (!latest.has(o.vehicle_id)) latest.set(o.vehicle_id, o);
      const rows = [...latest.values()].map(o => ({ o, v: s.vehicles.find(x => x.id === o.vehicle_id), c: s.clients.find(x => x.id === o.client_id) }))
        .filter(({ o, v }) => (o.next_service_date && o.next_service_date <= cutoff) || (o.next_service_km != null && v && num(v.mileage) >= num(o.next_service_km)))
        .map(({ o, v, c }) => ({
          id: o.id, order_number: displayOrderNumber(o), next_service_date: o.next_service_date || null, next_service_km: o.next_service_km ?? null,
          client_name: c?.name || '', phone: c?.phone || '', vehicle_name: v ? [v.make, v.model].filter(Boolean).join(' ') : '', registration: v?.registration || '', vehicle_mileage: v?.mileage ?? null
        }))
        .sort((a, b) => (a.next_service_date || '9999').localeCompare(b.next_service_date || '9999')).slice(0, 30);
      return { today: localToday(), rows };
    }

    if (table === 'stats') {
      const rows = s.orders.filter(o => inRange(o, q));
      const spent = rows.reduce((a, o) => a + num(o.spent_amount), 0), charged = rows.reduce((a, o) => a + num(o.charged_amount), 0);
      const top = (items, getKeys) => {
        const m = new Map();
        for (const o of items) for (const k of getKeys(o)) if (k) m.set(k, (m.get(k) || 0) + 1);
        return [...m].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count).slice(0, 5);
      };
      const dates = new Map();
      for (const o of rows) {
        const d = dates.get(o.date) || { date: o.date, spent: 0, charged: 0 };
        d.spent += num(o.spent_amount); d.charged += num(o.charged_amount);
        dates.set(o.date, d);
      }
      const first = s.orders.reduce((m, o) => (!m || o.date < m ? o.date : m), '');
      return {
        totals: { count: rows.length, spent, charged, difference: charged - spent, average: rows.length ? Math.round(charged / rows.length) : 0 },
        clients: s.clients.length, vehicles: s.vehicles.length, firstDate: first,
        trend: [...dates.values()].sort((a, b) => a.date.localeCompare(b.date)),
        makes: top(rows, o => [s.vehicles.find(v => v.id === o.vehicle_id)?.make]),
        active: top(rows, o => [s.clients.find(c => c.id === o.client_id)?.name]),
        dtc: top(rows, codesOf),
        recent: sortOrders(s.orders.map(o => rich(s, o))).slice(0, 8)
      };
    }

    if (table === 'export.csv') {
      const rows = sortOrders(s.orders.filter(o => inRange(o, q)).map(o => rich(s, o)));
      return buildCsv(rows, s.settings.currency || 'RSD', STATUS_LABELS);
    }

    if (table === 'backups') {
      if (method === 'GET' && !parts[1]) return CloudSync.listBackups();
      if (method === 'POST' && parts[1] === 'restore') {
        const name = decodeURIComponent(body.name || '');
        return replaceAll(JSON.parse(await CloudSync.getBackup(name))).then(() => ({ ok: true }));
      }
      if (method === 'POST') return { filename: await makeBackup('manual') };
      if (method === 'GET') return new Blob([await CloudSync.getBackup(decodeURIComponent(parts[1]))], { type: 'application/json' });
      if (method === 'DELETE') { await CloudSync.deleteBackup(decodeURIComponent(parts[1])); localStorage.removeItem('autodesk_auto_backup_schedule_v2'); return { ok: true }; }
    }

    err('Nepodržana operacija: ' + method + ' ' + url);
  }

  /* ---------- izvoz / uvoz cele evidencije (sa fotografijama) ---------- */
  async function exportAll() {
    const s = await read(true), out = clone(s);
    if (offline || pendingBase) return new Blob([JSON.stringify(out)], {type:'application/json'});
    out.photos = [];
    for (const p of s.photos) {
      try { out.photos.push({ ...p, data: await photoData(p.id) }); }
      catch { out.photos.push({ ...p }); }
    }
    return new Blob([JSON.stringify(out)], { type: 'application/json' });
  }
  async function restore(file) {
    let parsed;
    try { parsed = JSON.parse(await file.text()); } catch { err('Datoteka nije ispravna JSON kopija.'); }
    await lock(() => replaceAll(parsed));
  }

  return {
    call, restore, exportAll, photoData,
    autoBackup: () => lock(autoBackup),
    status: () => ({ offline, lastSync, pending: !!pendingBase, conflict }),
    refresh: () => lock(() => pull().catch(e => { offline = true; throw e; }))
  };
})();
