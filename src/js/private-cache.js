'use strict';
/*
 * Lokalna kopija podataka za „Lična vozila“ i „Gorivo“ (rad bez interneta + štednja Firebase limita).
 *
 * - Stranice čitaju ISKLJUČIVO iz lokalne kopije (localStorage), pa ne troše Firestore čitanja.
 * - Podaci se povlače iz Firebase-a samo ručno, dugmetom „Sinhronizuj“ (i automatski jednom, ako kopija još ne postoji).
 * - Izmene (dodavanje, izmena, brisanje, uvoz) se upisuju u Firebase i odmah u lokalnu kopiju, bez ponovnog čitanja.
 * - Bez interneta se podaci samo pregledaju; izmene su moguće kada je veza tu.
 */
const PrivateCache = (() => {
  const srCount = (n, one, few, many) => { const v = Math.abs(Number(n)); return v % 100 >= 11 && v % 100 <= 14 ? many : v % 10 === 1 ? one : v % 10 >= 2 && v % 10 <= 4 ? few : many; };
    const KEY = 'autodesk_private_cache_v1';
    // Dve odvojene grupe: 'service' (vozila + servisi) i 'fuel' (gorivo), svaka sa svojom sinhronizacijom.
    const GROUPS = { service: ['vehicles', 'entries'], fuel: ['fuel'], tools: ['tools'] };
    const empty = () => ({ vehicles: [], entries: [], fuel: [], tools: [], syncedAt: { service: 0, fuel: 0, tools: 0 } });
    const syncing = new Map();
    let mem = null, flushing = null, rerender = null, barKind = 'fuel';

    const withoutLegacyPhoto = (kind, item) => {
        if (kind !== "vehicles" || !item) return item;
        const {photo, ...rest} = item; return rest;
    };
    function load() {
        if (mem) return mem;
        try { mem = { ...empty(), ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch (e) { mem = empty(); }
        // stara kopija je imala jedno vreme sinhronizacije za sve
        if (typeof mem.syncedAt === 'number') mem.syncedAt = { service: mem.syncedAt, fuel: mem.syncedAt, tools: 0 };
        mem.syncedAt = { service: 0, fuel: 0, tools: 0, ...mem.syncedAt };
        mem.vehicles = mem.vehicles.map(v => withoutLegacyPhoto("vehicles", v));
        return mem;
    }
    function save() { localStorage.setItem(KEY, JSON.stringify(mem)); window.dispatchEvent(new Event('autodesk-private-sync')); }

    // Keep creation metadata: vehicle tabs must retain the original insertion order
    // after a Firebase sync/restart, including older records with Firestore Timestamps.
    const strip = d => ({ id: d.id, ...d.data() });

    /** Povlači samo jednu grupu iz Firebase-a; druga ostaje netaknuta. */
    function sync(kind) {
        if (syncing.has(kind)) return syncing.get(kind);
        const task = syncGroup(kind).finally(() => syncing.delete(kind));
        syncing.set(kind, task);
        return task;
    }
    async function syncGroup(kind) {
        if (!GROUPS[kind]) throw Error('Nepoznata grupa podataka.');
        if (!navigator.onLine) throw Error('Nema internet veze.');
        await flush();
        if (pendingCount()) throw Error('Lokalne izmene čekaju sinhronizaciju.');
        const root = CloudSync.privateRoot(), c = load();
        const snaps = await Promise.all(GROUPS[kind].map(n => root.collection(n).get({source:'server'})));
        if (pendingCount()) throw Error('Lokalne izmene su nastale tokom sinhronizacije. Ponovite.');
        GROUPS[kind].forEach((n, i) => { c[n] = snaps[i].docs.map(d => withoutLegacyPhoto(n, strip(d))); });
        c.syncedAt[kind] = Date.now();
        save();
        return c;
    }

    /** Prvo otvaranje (nema kopije): jednom povuci podatke automatski, ako ima interneta. */
    async function ensureFirst(kind) {
        if (load().syncedAt[kind] || !navigator.onLine) return;
        try { await sync(kind); } catch (e) { console.warn('Prva sinhronizacija nije uspela:', e.message); }
    }

    function upsert(kind, item) {
        const c = load(), i = c[kind].findIndex(x => x.id === item.id);
        if (i < 0) c[kind].push(item); else c[kind][i] = { ...c[kind][i], ...item };
        save();
    }
    function remove(kind, id) { load()[kind] = load()[kind].filter(x => x.id !== id); save(); }
    function removeWhere(kind, fn) { load()[kind] = load()[kind].filter(x => !fn(x)); save(); }
    function needOnline() { if (pendingCount()) throw Error('Prvo sinhronizujte lokalne izmene.'); if (!navigator.onLine) throw Error('Nema internet veze. Izmene su moguće samo kada ste online.'); }

    const pendingCount = () => (load().queue || []).length;
    async function flush() {
        if (flushing) return flushing;
        if (!navigator.onLine || !pendingCount()) return;
        flushing = (async () => {
            const c = load();
            while (c.queue?.length) {
                const op = c.queue[0], ref = CloudSync.privateRoot().collection(op.kind).doc(op.id);
                await CloudSync.privateDb().runTransaction(async tx => {
                    const doc = await tx.get(ref), current = doc.exists ? strip(doc) : null;
                    const canonical = o => o == null ? 'null' : JSON.stringify(Object.keys(o).sort().map(k => [k,o[k]]));
                    const clean = v => withoutLegacyPhoto(op.kind, v);
                    const before = clean(op.before), after = clean(op.after), remote = clean(current);
                    const legacyPhotoOnly = op.kind === 'vehicles' && op.before && op.after && canonical(before) === canonical(after);
                    if (!legacyPhotoOnly && canonical(remote) !== canonical(after) && canonical(remote) !== canonical(before)) throw Error('Sukob izmena u ' + op.kind + '. Lokalni zapis je zadržan.');
                    if (legacyPhotoOnly || canonical(remote) === canonical(after)) {
                        if (current && op.kind === 'vehicles' && Object.prototype.hasOwnProperty.call(current, 'photo')) { const {id,...data} = remote; tx.set(ref,data); }
                        return;
                    }
                    if (after) { const {id,...data} = after; if (op.kind === 'vehicles' && current && Object.prototype.hasOwnProperty.call(current,'photo')) { const {id:remoteId,...existing} = remote; tx.set(ref,{...existing,...data}); } else tx.set(ref,data,{merge:true}); } else tx.delete(ref);
                });
                c.queue.shift(); save();
            }
        })().finally(() => { flushing = null; });
        return flushing;
    }
    function edit(kind,id,data) {
        const c = load(), previous = JSON.stringify(c);
        const before = c[kind].find(x => x.id === id) || null, after = data ? {...before,...data,id} : null;
        c.queue ||= []; c.queue.push({kind,id,before,after});
        c[kind] = c[kind].filter(x => x.id !== id); if (after) c[kind].push(after);
        try { save(); } catch(e) { mem = JSON.parse(previous); throw e; }
        flush().catch(e => { console.warn(e.message); if (typeof toast === 'function') toast(e.message); });
        return id;
    }
    const create = (kind,data) => edit(kind, CloudSync.privateRoot().collection(kind).doc().id,data);
    window.addEventListener('online', () => flush().catch(e => toast(e.message)));

    /* ---------- traka sa dugmetom „Sinhronizuj“ ---------- */

    const when = ms => new Date(ms).toLocaleString('sr-Latn-RS', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });

    function bar(kind = barKind) {
        const t = load().syncedAt[kind], on = navigator.onLine;
        return `<section class="syncBar"><div class="syncInfo"><i class="syncDot ${on ? 'on' : 'off'}"></i><div class="syncCopy"><strong>Sinhronizacija <small>· ${on ? 'Na mreži' : 'Bez interneta'}</small></strong><span>${t ? 'Poslednja: ' + when(t) : 'Još nije sinhronizovano'}${pendingCount() ? ' · Na čekanju: ' + pendingCount() : ''}</span></div></div>` +
            `<button class="secondary" id="syncBtn" ${on ? '' : 'disabled'}>⟳ Sinhronizuj</button></section>`;
    }

    function bind(fn, kind) {
        rerender = fn; barKind = kind;
        const b = document.getElementById('syncBtn');
        if (!b) return;
        b.onclick = async () => {
            b.disabled = true; b.textContent = 'Sinhronizacija…';
            try {
                const c = await sync(kind);
                toast(kind === 'tools' ? `Alati sinhronizovani: ${c.tools.length} ${srCount(c.tools.length,'uređaj','uređaja','uređaja')}.` : kind === 'fuel' ? `Gorivo sinhronizovano: ${c.fuel.length} ${srCount(c.fuel.length,'unos','unosa','unosa')}.` : `Servisi sinhronizovani: ${c.vehicles.length} ${srCount(c.vehicles.length,'vozilo','vozila','vozila')}, ${c.entries.length} unosa.`);
                await rerender();
            } catch (e) {
                toast('Sinhronizacija nije uspela: ' + e.message);
                b.disabled = !navigator.onLine; b.textContent = '⟳ Sinhronizuj';
            }
        };
    }

    // Kada veza nestane ili se vrati, osveži samo traku (ne celu stranicu).
    const refreshBar = () => {
        const el = document.querySelector('.syncBar');
        if (!el || !rerender) return;
        el.outerHTML = bar(barKind);
        bind(rerender, barKind);
    };
    window.addEventListener('online', refreshBar);
    window.addEventListener('offline', refreshBar);

    return { load, sync, ensureFirst, upsert, remove, removeWhere, needOnline, bar, bind, edit, create, flush, pendingCount };
})();

window.PrivateCache = PrivateCache;
