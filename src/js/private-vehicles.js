'use strict';
/*
 * Lična vozila — zasebna celina aplikacije (nije vezana za radionicu).
 *
 * Raspored u bazi (potpuno odvojen od autodesk_users/{uid}):
 *   autodesk_private/{uid}/vehicles/{id}  -> { name, registration, year, vin, notes, created }
 *   autodesk_private/{uid}/entries/{id}   -> { vehicle_id, date, km, type, title, notes, amount, currency, created }
 *
 * Svaki unos je poseban dokument (nema pravljenja verzija / delova kao kod evidencije radionice),
 * pa izmena jednog unosa ne dira ništa drugo. Uvoz i izvoz koriste isti JSON format:
 *   [{ "Datum", "Kilometraža", "Tip", "Naslov", "Opis / beleške", "Iznos", "Valuta" }]
 */
const PrivateVehicles = (() => {
    const TYPES = ['Redovan servis', 'Delovi', 'Popravka', 'Gorivo', 'Registracija', 'Osiguranje', 'Ostalo'];
    const CURRENCIES = ['RSD', 'EUR', 'USD', 'CHF', 'GBP', 'BAM'];
    const pv = { vehicles: [], entries: [], selected: '', q: '', type: '' };

    const vcol = () => CloudSync.privateRoot().collection('vehicles');
    const ecol = () => CloudSync.privateRoot().collection('entries');

    const fdate = iso => {
        const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
        return m ? `${m[3]}.${m[2]}.${m[1]}` : (iso || '');
    };
    const money = (n, c) => new Intl.NumberFormat('sr-Latn-RS', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(n) || 0) + ' ' + (c || 'RSD');
    const km = n => (n || n === 0) ? new Intl.NumberFormat('sr-Latn-RS').format(n) + ' km' : '—';
    const byDate = (a, b) => (b.date || '').localeCompare(a.date || '') || (b.km || 0) - (a.km || 0);

    // Firestore Timestamp, Date, numeric and ISO values are all supported.
    // Missing legacy timestamps stay stable in their existing cache order.
    const createdValue = value => {
        if (value == null) return null;
        if (typeof value.toMillis === 'function') return value.toMillis();
        if (typeof value.toDate === 'function') return value.toDate().getTime();
        if (value instanceof Date) return value.getTime();
        if (typeof value === 'number') return value;
        if (typeof value === 'string') { const n = Date.parse(value); return Number.isFinite(n) ? n : null; }
        if (Number.isFinite(value.seconds)) return value.seconds * 1000 + (value.nanoseconds || 0) / 1e6;
        return null;
    };
    function vehicleInsertionOrder(a, b) {
        const at = createdValue(a.created), bt = createdValue(b.created);
        if (at !== null && bt !== null && at !== bt) return at - bt;
        // Firestore auto IDs are not chronological. Keep stable cache order for
        // legacy records without a usable created field instead of alphabetizing.
        return 0;
    }

    async function load() {
        const c = PrivateCache.load();   // čita se samo lokalna kopija; Firebase tek na „Sinhronizuj“
        pv.vehicles = c.vehicles.slice().sort(vehicleInsertionOrder);
        pv.entries = c.entries.slice();
        if (!pv.vehicles.some(x => x.id === pv.selected)) pv.selected = pv.vehicles[0]?.id || '';
    }

    const current = () => pv.vehicles.find(v => v.id === pv.selected);
    const entriesOf = id => pv.entries.filter(e => e.vehicle_id === id).sort(byDate);

    /* ---------- prikaz ---------- */

    const glyph = name => `<svg class="pvIcon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${({speed:'<path d="M3 18a9 9 0 1 1 18 0M12 14l4-5M5 12l2 1m10 0 2-1M12 5v2"/><circle cx="12" cy="15" r="1"/>',layers:'<path d="m12 3 10 5-10 5L2 8zM2 12l10 5 10-5M2 16l10 5 10-5"/>',coins:'<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v5c0 4 16 4 16 0V5M4 10v5c0 4 16 4 16 0v-5M4 15v4c0 4 16 4 16 0v-4"/>',calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18"/>',edit:'<path d="m15 5 4 4M4 20l5-1L21 7l-4-4L5 15z"/>',trash:'<path d="M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7"/>',file:'<path d="M5 3h9l5 5v13H5zM14 3v6h5M8 14h8m-8 3h8"/>',code:'<path d="m8 6-6 6 6 6m8-12 6 6-6 6m-3-15-2 18"/>',wrench:'<path d="M21 4l-5 5-3-3 5-5a7 7 0 0 0-9 9L3 16a3 3 0 0 0 4 4l6-6a7 7 0 0 0 8-10z"/>',search:'<circle cx="10" cy="10" r="6"/><path d="m15 15 6 6"/>'})[name] || ''}</svg>`;
    const metric = (icon,label,value) => `<div>${glyph(icon)}<span><small>${label}</small><strong>${value}</strong></span></div>`;

    let filterOwner;
    function filterKey(){return 'autodesk.private.filter.'+(CloudSync.currentUser()?.uid || 'local');}
    async function render() {
        const key=filterKey();if(filterOwner!==key){filterOwner=key;pv.type='';try{const v=localStorage.getItem(key);if(TYPES.includes(v))pv.type=v;}catch{}}
        await PrivateCache.ensureFirst('service');
        await load();
        const v = current();
        const tabs = pv.vehicles.map(x => `<button class="${x.id === pv.selected ? 'active' : ''}" aria-pressed="${x.id === pv.selected}" data-pvtab="${esc(x.id)}">${VehicleBrandLogos.html(x.name,true)}<span class="pvTabText"><strong>${esc(x.name)}</strong><small> · ${esc(x.registration || x.year || "Bez registracije")}</small></span></button>`).join('');

        let body;
        if (!v) {
            body = `<section class="panel"><div class="empty">Još nema ličnih vozila.<br>Dodajte vozilo, uvezite JSON ili pritisnite „Sinhronizuj“.</div></section>`;
        } else {
            const list = entriesOf(v.id);
            const totals = {};
            list.forEach(e => { totals[e.currency || 'RSD'] = (totals[e.currency || 'RSD'] || 0) + (Number(e.amount) || 0); });
            const lastKm = list.find(e => e.km !== null && e.km !== undefined && e.km !== "")?.km;
            const totalsHtml = Object.keys(totals).length
                ? Object.entries(totals).map(([c, sum]) => metric('coins', `Ukupno (${esc(c)})`, money(sum,c))).join('')
                : metric('coins','Ukupni troškovi','—');
            body = `<section class="panel pvPanel pvOverview">
                <div class="pvSummary">
                    <div class="pvBrandHero">${VehicleBrandLogos.html(v.name,true)}</div>
                    <div class="pvDetails">
                        <h3 class="pvVehicleTitle">${esc(v.name)}</h3>
                        <div class="pvSpecs">${[v.registration,v.year,v.vin ? 'VIN '+v.vin : ''].filter(Boolean).map(esc).join(' · ')}</div>
                        ${v.notes ? `<div class="pvNotes">${esc(v.notes)}</div>` : ''}
                        <div class="pvStats">${metric('speed','Poslednja kilometraža',km(lastKm ?? null))}${metric('layers','Broj unosa',list.length)}${totalsHtml}${metric('calendar','Poslednji unos',esc(fdate(list[0]?.date) || '—'))}</div>
                    </div>
                    <div class="pvActions">
                        <button class="secondary" id="pvEditVehicle">${glyph('edit')} Izmeni vozilo</button>
                        <button class="danger" id="pvDeleteVehicle">${glyph('trash')} Obriši vozilo</button>
                        
                        
                    </div>
                </div>
            </section>
            <section class="panel pvPanel"><div class="pvHistoryHead"><h3>${glyph('wrench')} Istorija servisa</h3><select id="pvType"><option value="">Svi tipovi</option>${TYPES.map(t => `<option ${pv.type === t ? "selected" : ""}>${esc(t)}</option>`).join("")}</select></div><div id="pvTable"></div></section>`;
        }

        prepareContentMotion('private', true);
        $('#content').innerHTML = `
            <div class="mc-record-page mc-service-page">
            <div class="toolbar pvToolbar">
                <div class="search-wrapper"><input class="search" id="pvSearch" placeholder="Pretraži servise, delove ili napomene…" value="${esc(pv.q)}"></div>
                <div style="display:flex; gap:8px; flex-wrap:wrap;">
                    
                    <button class="secondary" id="pvAddVehicle">+ Vozilo</button>
                    <button class="primary" id="pvAddEntry" ${v ? '' : 'disabled'}>+ Unos servisa</button>
                </div>
            </div>
            ${PrivateCache.bar('service')}
            <input type="file" id="pvFile" accept="application/json,.json" class="hidden">
            ${tabs ? `<div class="pvTabs">${tabs}</div>` : ''}
            ${body}
            <section class="panel adDataPanel"><h3>Uvoz i izvoz</h3><div class="adDataActions"><button class="secondary" id="pvImport">Uvezi JSON</button>${v ? `<button class="secondary" id="pvPdf">${glyph('file')} Izvezi PDF</button><button class="secondary" id="pvExport">${glyph('code')} Izvezi JSON</button>` : ''}</div></section></div>`;

        PrivateCache.bind(render, 'service');
        document.querySelectorAll('[data-pvtab]').forEach(b => b.onclick = () => { pv.selected = b.dataset.pvtab; pv.q = ''; render().catch(e => toast(e.message)); });
        $('#pvAddVehicle').onclick = () => vehicleForm();
        $('#pvAddEntry').onclick = () => entryForm();
        $('#pvImport').onclick = () => $('#pvFile').click();
        $('#pvFile').onchange = onFile;
        $('#pvSearch').oninput = e => { pv.q = e.target.value; renderTable(); };
        if (v) {
            $('#pvType').onchange = e => { pv.type = e.target.value; try{localStorage.setItem(filterKey(),pv.type);}catch{} renderTable(); };
            $('#pvEditVehicle').onclick = () => vehicleForm(v);
            $('#pvPdf').onclick = () => { try { AutoDeskPrint.previewPrivate(v, entriesOf(v.id)); } catch (e) { toast(e.message); } };
            $('#pvExport').onclick = () => exportJson(v);
            $('#pvDeleteVehicle').onclick = () => deleteVehicle(v);
            renderTable();
        }
    }

    function renderTable() {
        const v = current(), box = $('#pvTable');
        if (!v || !box) return;
        const q = pv.q.toLowerCase().trim();
        const rows = entriesOf(v.id).filter(e => (!pv.type || e.type === pv.type) && (!q || [e.title, e.notes, e.type, e.date].some(x => String(x || '').toLowerCase().includes(q))));
        box.innerHTML = rows.length
            ? `<div class="tableWrap cards"><table class="pvTbl"><thead><tr><th>Datum</th><th>Kilometraža</th><th>Tip</th><th>Naslov i beleške</th><th>Iznos</th><th></th></tr></thead><tbody>${rows.map(e => {
                const long = (e.notes || '').split('\n').length > 3 || (e.notes || '').length > 160;
                return `<tr>
                <td class="cDate">${glyph('calendar')} ${esc(fdate(e.date))}</td>
                <td class="cKm">${glyph('speed')} ${km(e.km)}</td>
                <td class="cType"><span class="pvTypeBadge" data-type="${esc(e.type)}">${esc(e.type)}</span></td>
                <td class="cTitle"><strong>${esc(e.title)}</strong>
                    <div class="pvMeta">${[fdate(e.date), e.km || e.km === 0 ? km(e.km) : '', e.type].filter(Boolean).map(esc).join(' · ')}</div>
                    ${e.notes ? `<div class="pvNotes ${long ? 'clamp' : ''}">${esc(e.notes).split(/\r?\n/).filter(Boolean).map(line => `<span class="pvNoteLine">${line}</span>`).join('')}</div>${long ? '<button type="button" class="pvToggle">Prikaži više</button>' : ''}` : ''}</td>
                <td class="cAmount">${Number(e.amount) ? money(e.amount, e.currency) : '<span class="pvDash">—</span>'}</td>
                <td class="cAct"><button class="secondary" data-pvedit="${esc(e.id)}" title="Izmeni" aria-label="Izmeni">${glyph('edit')}</button><button class="danger" data-pvdel="${esc(e.id)}" title="Obriši" aria-label="Obriši">${glyph('trash')}</button></td>
            </tr>`; }).join('')}</tbody></table></div>`
            : `<div class="empty">${q || pv.type ? 'Nema rezultata pretrage.' : 'Za ovo vozilo još nema unosa.'}</div>`;
        box.querySelectorAll('.pvToggle').forEach(b => b.onclick = () => {
            const n = b.previousElementSibling, open = n.classList.toggle('clamp');
            b.textContent = open ? 'Prikaži više' : 'Prikaži manje';
        });
        box.querySelectorAll('[data-pvedit]').forEach(b => b.onclick = () => entryForm(pv.entries.find(x => x.id === b.dataset.pvedit)));
        box.querySelectorAll('[data-pvdel]').forEach(b => b.onclick = async () => {
            if (!await confirmInApp('Obrisati ovaj unos?')) return;
            try { PrivateCache.edit('entries', b.dataset.pvdel, null); await render(); toast('Unos je obrisan.'); } catch (e) { toast(e.message); }
        });
    }

    /* ---------- forme ---------- */

    function vehicleForm(item = {}) {
        modal(item.id ? 'Izmena vozila' : 'Novo lično vozilo', '');
        formShell(
            field('Naziv (npr. Ford Focus 1.6)', 'name', item.name, 'text', true, 'full') +
            field('Registracija', 'registration', item.registration) +
            field('Godište', 'year', item.year) +
            field('VIN', 'vin', item.vin, 'text', false, 'full') +
            textArea('Beleške', 'notes', item.notes),
            async b => {
                const name = (b.name || '').trim();
                if (!name) throw Error('Unesite naziv vozila.');
                const data = { name, registration: (b.registration || '').trim(), year: (b.year || '').trim(), vin: (b.vin || '').trim(), notes: (b.notes || '').trim() };
                if (item.id) { PrivateCache.edit('vehicles', item.id, data); }
                else { const ref = {id: PrivateCache.create('vehicles', { ...data, created: Date.now() })}; pv.selected = ref.id; }
            }
        );
    }

    function entryForm(item = {}) {
        const v = current();
        modal(item.id ? 'Izmena unosa' : 'Novi unos servisa', '');
        const typeField = `<div class="field"><label for="f_type">Tip</label><input id="f_type" name="type" list="pvTypes" value="${esc(item.type || 'Redovan servis')}" required><datalist id="pvTypes">${TYPES.map(t => `<option value="${esc(t)}">`).join('')}</datalist></div>`;
        const curField = `<div class="field"><label for="f_currency">Valuta</label><select id="f_currency" name="currency">${CURRENCIES.map(c => `<option ${((item.currency || 'RSD') === c) ? 'selected' : ''}>${c}</option>`).join('')}</select></div>`;
        formShell(
            selectField('Vozilo', 'vehicle_id', pv.vehicles.map(x => ({ id: x.id, label: x.name })), item.vehicle_id || v?.id || '') +
            field('Datum', 'date', item.date || today(), 'date', true) +
            field('Kilometraža', 'km', item.km ?? '', 'number') +
            typeField +
            field('Naslov', 'title', item.title, 'text', true, 'full') +
            field('Iznos', 'amount', item.amount ?? '', 'number') +
            curField +
            textArea('Opis / beleške', 'notes', item.notes),
            async b => {
                if (!b.vehicle_id) throw Error('Izaberite vozilo.');
                if (!/^\d{4}-\d{2}-\d{2}$/.test(b.date || '')) throw Error('Unesite ispravan datum.');
                const title = (b.title || '').trim();
                if (!title) throw Error('Unesite naslov.');
                const data = {
                    vehicle_id: b.vehicle_id, date: b.date,
                    km: b.km === '' ? null : Math.round(Number(b.km)),
                    type: (b.type || '').trim() || 'Ostalo', title,
                    notes: (b.notes || '').trim(),
                    amount: b.amount === '' ? 0 : Math.round(Number(b.amount) * 100) / 100,
                    currency: CURRENCIES.includes(b.currency) ? b.currency : 'RSD'
                };
                if (item.id) { PrivateCache.edit('entries', item.id, data); }
                else { const ref = {id: PrivateCache.create('entries', data)}; }
                pv.selected = b.vehicle_id;
            }
        );
    }

    async function deleteVehicle(v) {
        const n = entriesOf(v.id).length;
        if (!await confirmInApp(`Obrisati vozilo „${v.name}“ i svih ${n} unosa servisa? Ovo se ne može poništiti.\nPreporuka: prvo izvezite JSON.`)) return;
        try {
            PrivateCache.needOnline();
            await CloudSync.privateBatchDelete(entriesOf(v.id).map(e => ecol().doc(e.id)));
            await vcol().doc(v.id).delete();
            PrivateCache.removeWhere('entries', e => e.vehicle_id === v.id);
            PrivateCache.remove('vehicles', v.id);
            pv.selected = '';
            await render();
            toast('Vozilo je obrisano.');
        } catch (e) { toast(e.message); }
    }

    /* ---------- izvoz / uvoz (isti JSON format) ---------- */

    function exportJson(v) {
        const out = entriesOf(v.id).slice().reverse().map(e => {
            const o = { 'Datum': e.date, 'Kilometraža': e.km ?? 0, 'Tip': e.type, 'Naslov': e.title };
            if (e.notes) o['Opis / beleške'] = e.notes.replace(/\n/g, '\r\n');
            o['Iznos'] = (Number(e.amount) || 0).toFixed(2);
            o['Valuta'] = e.currency || 'RSD';
            return o;
        });
        const d = new Date(), p = n => String(n).padStart(2, '0');
        const slug = (v.registration || v.name || 'vozilo').replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '') || 'vozilo';
        const name = `vehicle-export-${slug}-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}.json`;
        NativeBridge.saveFile(name, new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' })).catch(e => toast(e.message));
    }

    const parseRows = text => {
        const data = JSON.parse(text);
        if (!Array.isArray(data)) throw Error('JSON mora biti lista unosa.');
        const rows = data.map(r => ({
            date: String(r['Datum'] || '').slice(0, 10),
            km: r['Kilometraža'] === undefined || r['Kilometraža'] === null || r['Kilometraža'] === '' ? null : Math.round(Number(r['Kilometraža'])),
            type: String(r['Tip'] || 'Ostalo').trim(),
            title: String(r['Naslov'] || '').trim(),
            notes: String(r['Opis / beleške'] || '').replace(/\r\n/g, '\n').trim(),
            amount: Math.round((parseFloat(String(r['Iznos'] ?? '0').replace(',', '.')) || 0) * 100) / 100,
            currency: CURRENCIES.includes(r['Valuta']) ? r['Valuta'] : 'RSD'
        })).filter(r => /^\d{4}-\d{2}-\d{2}$/.test(r.date) && r.title);
        if (!rows.length) throw Error('U fajlu nema ispravnih unosa (potrebni su Datum i Naslov).');
        return rows;
    };

    async function onFile(e) {
        const file = e.target.files[0];
        e.target.value = '';
        if (!file) return;
        let rows;
        try { rows = parseRows(await file.text()); } catch (err) { toast('Uvoz nije moguć: ' + err.message); return; }

        modal('Uvoz servisa iz JSON-a', '');
        const opts = pv.vehicles.map(x => `<option value="${esc(x.id)}" ${x.id === pv.selected ? 'selected' : ''}>${esc(x.name)}</option>`).join('');
        $('#modalBody').innerHTML = `<form id="editForm"><p class="subtle">U fajlu je pronađeno <strong>${rows.length}</strong> unosa. Izaberite vozilo kojem pripadaju. Unosi koji već postoje (isti datum, kilometraža, naslov i iznos) biće preskočeni.</p>
            <div class="formGrid">
                <div class="field full"><label for="f_target">Vozilo</label><select id="f_target" name="target"><option value="">+ Novo vozilo</option>${opts}</select></div>
                <div class="field full" id="newNameBox"><label for="f_newname">Naziv novog vozila</label><input id="f_newname" name="newname" placeholder="npr. Ford Focus 1.6"></div>
            </div>
            <div class="formActions"><button type="button" class="secondary" id="cancelForm">Otkaži</button><button class="primary" type="submit">Uvezi</button></div></form>`;
        const sync = () => $('#newNameBox').classList.toggle('hidden', !!$('#f_target').value);
        $('#f_target').onchange = sync;
        sync();
        $('#cancelForm').onclick = closeModal;
        $('#editForm').onsubmit = async ev => {
            ev.preventDefault();
            const btn = ev.target.querySelector('button.primary');
            btn.disabled = true;
            try {
                PrivateCache.needOnline();
                let id = $('#f_target').value;
                if (!id) {
                    const name = $('#f_newname').value.trim();
                    if (!name) throw Error('Unesite naziv novog vozila.');
                    id = (await vcol().add({ name, registration: '', year: '', vin: '', notes: '', created: CloudSync.privateStamp() })).id;
                    PrivateCache.upsert('vehicles', { id, name, registration: '', year: '', vin: '', notes: '', created: Date.now() });
                }
                const key = r => [r.date, r.km ?? '', r.title, r.amount].join('|');
                const have = new Set(pv.entries.filter(x => x.vehicle_id === id).map(key));
                const fresh = rows.filter(r => { const k = key(r); if (have.has(k)) return false; have.add(k); return true; });
                const db = CloudSync.privateDb();
                for (let i = 0; i < fresh.length; i += 400) {
                    const b = db.batch(), added = [];
                    fresh.slice(i, i + 400).forEach(r => { const ref = ecol().doc(); b.set(ref, { ...r, vehicle_id: id, created: CloudSync.privateStamp() }); added.push({ id: ref.id, ...r, vehicle_id: id }); });
                    await b.commit();
                    added.forEach(x => PrivateCache.upsert('entries', x));
                }
                pv.selected = id;
                PitPolish.saved(ev.target);
                closeModal();
                toast(`Uvezeno: ${fresh.length}, preskočeno: ${rows.length - fresh.length}.`);
                await refresh();
            } catch (err) { toast(err.message); btn.disabled = false; }
        };
    }

    return { render };
})();

window.PrivateVehicles = PrivateVehicles;
