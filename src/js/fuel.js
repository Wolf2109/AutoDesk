'use strict';
/*
 * Gorivo — praćenje točenja goriva (zasebna celina, nije vezano za vozila ni za radionicu).
 * Podaci: autodesk_private/{uid}/fuel/{id} -> { date, time, product, liters, price, points }
 * JSON uvoz/izvoz: [{ "Datum":"2023-01-08", "Vreme":"09:40", "Naziv proizvoda", "Litara", "Cena", "Bodovi", "RSD/L" }]
 */
const FuelTracker = (() => {
    const COLORS = ['#FFB81C', '#4DA3FF', '#3DDC97', '#C58AFF', '#FF8A8A'];
    const MONTHS = ['Januar', 'Februar', 'Mart', 'April', 'Maj', 'Jun', 'Jul', 'Avgust', 'Septembar', 'Oktobar', 'Novembar', 'Decembar'];
    const panelKey = 'autodesk.fuel.panels.v1';
    function readPanels() { try { const v = JSON.parse(localStorage.getItem(panelKey)); return Array.isArray(v) ? v : ['history']; } catch (_) { return ['history']; } }
    const st = { all: [], year: '', mYear: '', limit: 30, metric: 'price', expanded: new Set(readPanels()) };
    function savePanels() { try { localStorage.setItem(panelKey, JSON.stringify([...st.expanded])); } catch (_) {} }

    const col = () => CloudSync.privateRoot().collection('fuel');
    const n2 = n => new Intl.NumberFormat('sr-Latn-RS', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(n) || 0);
    const rsd = n => new Intl.NumberFormat('sr-Latn-RS', { maximumFractionDigits: 0 }).format(Math.round(Number(n) || 0)) + ' RSD';
    const fdate = iso => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || ''); return m ? `${m[3]}.${m[2]}.${m[1]}` : (iso || ''); };
    const normalizeProduct = value => {
        const product = String(value || '').trim().toUpperCase().replace(/\\s+/g, ' ');
        return /^(?:EBMB100\\s+GDRIVE100|G-DRIVE\\s+BENZIN)$/.test(product) ? 'G-DRIVE BENZIN' : product;
    };
    const sum = (a, f) => a.reduce((n, x) => n + f(x), 0);
    const ppl = e => e.liters > 0 ? e.price / e.liters : 0;
    const byTime = (a, b) => (b.date + (b.time || '')).localeCompare(a.date + (a.time || ''));
    const colorOf = p => COLORS[Math.max(0, products().indexOf(p)) % COLORS.length];
    const products = () => {
        const t = {};
        st.all.forEach(e => { t[e.product] = (t[e.product] || 0) + e.liters; });
        return Object.keys(t).sort((a, b) => t[b] - t[a]);
    };

    async function load() {
        st.all = PrivateCache.load().fuel.map(e => ({ ...e, product: normalizeProduct(e.product) })).slice().sort(byTime);   // samo lokalna kopija; Firebase tek na „Sinhronizuj“
        const years = [...new Set(st.all.map(e => e.date.slice(0, 4)))];
        if (st.year && !years.includes(st.year)) st.year = '';
    }

    /* ---------- prikaz ---------- */

    let filterOwner;
    function filterKey(){return 'autodesk.fuel.filters.'+(CloudSync.currentUser()?.uid || 'local');}
    function saveFilters(){try{localStorage.setItem(filterKey(),JSON.stringify({year:st.year,mYear:st.mYear,metric:st.metric}));}catch{}}
    function restoreFilters(){const key=filterKey();if(filterOwner===key)return;filterOwner=key;st.year='';st.mYear='';st.metric='price';try{const v=JSON.parse(localStorage.getItem(key)||'{}');st.year=/^\d{4}$/.test(v.year)?v.year:'';st.mYear=/^\d{4}$/.test(v.mYear)?v.mYear:'';st.metric=v.metric==='liters'?'liters':'price';}catch{}}
    async function render() {
        restoreFilters();
        await PrivateCache.ensureFirst('fuel');
        await load();
        const years = [...new Set(st.all.map(e => e.date.slice(0, 4)))].sort().reverse();
        const list = st.all.filter(e => !st.year || e.date.startsWith(st.year));
        const tabs = years.length > 1 ? `<div class="pvTabs"><button class="${st.year ? '' : 'active'}" data-fy="">Sve godine</button>${years.map(y => `<button class="${st.year === y ? 'active' : ''}" data-fy="${y}">${y}</button>`).join('')}</div>` : '';

        if (!years.includes(st.mYear)) st.mYear = st.year || years[0] || '';
        prepareContentMotion('fuel', true);
        $('#content').innerHTML = `
            <div class="mc-record-page mc-fuel-page">
            <div class="toolbar fuToolbar">
                <div class="subtle">Sva vozila zajedno</div>
                <div class="fuTools">
                    <button class="primary" id="fuAdd">+ Unos goriva</button>
                    <button class="secondary" id="fuQR">Skeniraj QR kod</button>
                </div>
            </div>
            ${PrivateCache.bar('fuel')}
            <input type="file" id="fuFile" accept="application/json,.json" class="hidden">
            ${tabs}
            ${list.length ? body(list) : '<section class="panel"><div class="empty">Još nema unosa goriva.<br>Dodajte unos, uvezite JSON ili pritisnite „Sinhronizuj“.</div></section>'}
            <section class="panel adDataPanel"><h3>Uvoz i izvoz</h3><p class="subtle">Prenos evidencije goriva u JSON formatu.</p><div class="adDataActions"><button class="secondary" id="fuImport">Uvezi JSON</button><button class="secondary" id="fuExport" ${st.all.length ? '' : 'disabled'}>Izvezi JSON</button></div></section></div>`;

        PrivateCache.bind(render, 'fuel');
        document.querySelectorAll('[data-fy]').forEach(b => b.onclick = () => { if (st.year === b.dataset.fy) return; st.year = b.dataset.fy; if (st.year) st.mYear = st.year; st.limit = 30; saveFilters(); render().catch(e => toast(e.message)); });
        $('#fuAdd').onclick = () => entryForm();
        $('#fuQR').onclick = () => FuelQR.open(row => entryForm(row));
        $('#fuImport').onclick = () => $('#fuFile').click();
        $('#fuFile').onchange = onFile;
        $('#fuExport').onclick = exportJson;
        if (list.length) {
            renderList(list);
            document.querySelectorAll("[data-fdetail]").forEach(d => d.addEventListener("toggle", () => { if (d.open) st.expanded.add(d.dataset.fdetail); else st.expanded.delete(d.dataset.fdetail); savePanels(); }));
            renderMonthly();
            document.querySelectorAll('[data-fmetric]').forEach(b => b.onclick = () => { st.metric = b.dataset.fmetric; saveFilters(); render().catch(e => toast(e.message)); });
            const sc = document.querySelector('.fuelScroll'); if (sc) sc.scrollLeft = sc.scrollWidth;
        }
    }

    function body(list) {
        const liters = sum(list, e => e.liters), price = sum(list, e => e.price), last = list[0];
        const months = monthly(list);
        const chartPeriods = st.year ? months : monthly(list, 4);
        const metric = (label, value, sub = '') => `<div class="fuMetricItem"><span>${label}</span><strong>${value}</strong>${sub ? `<small>${sub}</small>` : ''}</div>`;
        const cards = [metric('Ukupno potrošeno', rsd(price)), metric('Ukupno litara', n2(liters) + ' L'), metric('Prosečna cena', n2(price / liters) + ' RSD/L'), metric('Broj točenja', list.length)].join('');
        const extra = [metric('Prosek po točenju', rsd(price / list.length), n2(liters / list.length) + ' L'), metric('Poslednja cena', n2(ppl(last)) + ' RSD/L', `${esc(last.product)} · ${fdate(last.date)}`), metric('Prosek po mesecu', rsd(price / Math.max(1, months.length)), `${months.length} meseci sa točenjem`)].join('');
        const detail = (id, title, content) => `<details class="panel fuPanel fuDetail" data-fdetail="${id}" ${st.expanded.has(id) ? 'open' : ''}><summary>${title}</summary><div class="fuDetailBody">${content}</div></details>`;
        const prods = products().filter(p => list.some(e => e.product === p));
        const legend = prods.map(p => `<span><i class="dot" style="background:${colorOf(p)}"></i>${esc(p)}</span>`).join('');
        return `<section class="panel fuPanel fuOverview"><h3>Pregled goriva</h3><div class="fuMetricGrid">${cards}</div><details class="fuDetail fuExtra" data-fdetail="extra" ${st.expanded.has("extra") ? "open" : ""}><summary>Dodatna statistika</summary><div class="fuMetricGrid">${extra}</div></details></section>
            ${detail('history', `Istorija točenja (${list.length})`, '<div id="fuList"></div>')}
            <section class="panel fuPanel"><div class="fuelChartHead"><div><h3>${st.year ? 'Potrošnja po mesecima' : 'Potrošnja po godinama'}</h3><p class="subtle">${st.metric === 'price' ? 'Troškovi u RSD' : 'Količina u litrima'}</p></div><div class="fuelMetric" role="group" aria-label="Jedinica grafikona"><button class="secondary" data-fmetric="price" aria-pressed="${st.metric === 'price'}">RSD</button><button class="secondary" data-fmetric="liters" aria-pressed="${st.metric === 'liters'}">Litri</button></div></div>${barChart(chartPeriods, prods)}<div class="legend">${legend}</div></section>
            ${detail('monthly', 'Mesečni prikaz', '<div id="fuMonthly"></div>')}
            ${detail('products', 'Po vrsti goriva', summary(list, prods, e => e.product))}
            ${st.year ? '' : detail('years', 'Po godinama', summary(list, [...new Set(list.map(e => e.date.slice(0, 4)))].sort().reverse(), e => e.date.slice(0, 4)))}`;
    }


    /* ---------- mesečni prikaz za izabranu godinu ---------- */

    const isDiesel = e => /DIZEL|DIESEL/i.test(e.product);

    function renderMonthly() {
        const box = $('#fuMonthly');
        if (!box) return;
        const years = [...new Set(st.all.map(e => e.date.slice(0, 4)))].sort().reverse();
        const grp = (a, f) => { const x = a.filter(f); return { l: sum(x, e => e.liters), p: sum(x, e => e.price), n: x.length }; };
        const cell = (g, name) => `<div class="mg" data-g="${name}"><span>${g.n ? n2(g.l) + ' L' : '–'}</span><span>${g.n ? rsd(g.p) : '–'}</span></div>`;
        const row = (label, a, cls = '') => {
            const d = grp(a, isDiesel), p = grp(a, e => !isDiesel(e)), t = grp(a, () => true);
            return `<div class="fmRow ${cls} ${t.n ? '' : 'fmEmpty'}"><b class="fmName">${label}</b>${cell(d, 'Dizel')}${cell(p, 'Benzin')}${cell(t, 'Ukupno')}</div>`;
        };
        const yearAll = st.all.filter(e => e.date.startsWith(st.mYear));
        const rows = MONTHS.map((m, i) => row(m, yearAll.filter(e => e.date.slice(5, 7) === String(i + 1).padStart(2, '0')))).join('');
        box.innerHTML = `<div class="fmTop"><span class="subtle">Izaberi godinu</span><select id="fuMYear" aria-label="Godina">${years.map(y => `<option ${y === st.mYear ? 'selected' : ''}>${y}</option>`).join('')}</select></div>
            <div class="fmHead"><span>Mesec</span><span>Dizel · litara / iznos</span><span>Benzin · litara / iznos</span><span>Ukupno · litara / iznos</span></div>
            ${rows}${row('Ukupno ' + st.mYear, yearAll, 'fmTotal')}`;
        $('#fuMYear').onchange = e => { st.mYear = e.target.value; saveFilters(); renderMonthly(); };
    }

    function monthly(list, periodLength = 7) {
        const m = new Map();
        list.forEach(e => {
            const k = e.date.slice(0, periodLength), r = m.get(k) || { k, price: 0, liters: 0, p: {} };
            r.price += e.price; r.liters += e.liters;
            const q = r.p[e.product] || (r.p[e.product] = { price: 0, liters: 0 });
            q.price += e.price; q.liters += e.liters;
            m.set(k, r);
        });
        return [...m.values()].sort((a, b) => a.k.localeCompare(b.k));
    }

    const mlabel = k => k.length === 4 ? k : k.slice(5) + '/' + k.slice(2, 4);

    function barChart(months, prods) {
        const key = st.metric, peak = Math.max(1, ...months.map(m => m[key]));
        const rough = peak / 4, mag = 10 ** Math.floor(Math.log10(rough));
        const step = ([1,2,5,10].find(n => n * mag >= rough) || 10) * mag, max = step * 4;
        const format = v => new Intl.NumberFormat('sr-Latn-RS', {maximumFractionDigits: 2}).format(v);
        const unit = key === 'price' ? 'RSD' : 'L';
        return `<div class="fuelPlot"><div class="fuelAxis">${[4,3,2,1,0].map(n => `<span>${format(step*n)}</span>`).join('')}</div><div class="fuelScroll"><div class="fuBars" style="--months:${months.length}">${months.map((m,i) => {
            const label = `${m.k.length === 4 ? m.k : MONTHS[+m.k.slice(5)-1] + ' ' + m.k.slice(0,4)}: ${rsd(m.price)} · ${n2(m.liters)} L`;
            return `<div class="fb" tabindex="0" aria-label="${esc(label)}" data-tooltip="${esc(label+'\n'+prods.filter(p=>m.p[p]&&m.p[p][key]>0).map(p=>p+': '+format(m.p[p][key])+' '+unit).join('\n'))}"><div class="fuelTrack"><div class="fuelFill" style="height:${m[key]/max*100}%;--delay:${Math.min(i,12)*35}ms"><span class="fv">${format(m[key])}</span><div class="fstack">${prods.filter(p => m.p[p] && m.p[p][key]>0).map(p => `<i title="${esc(p)}: ${format(m.p[p][key])} ${unit}" style="flex:${m.p[p][key]};background:${colorOf(p)}"></i>`).join('')}</div></div></div><span class="fl">${mlabel(m.k)}</span></div>`;
        }).join('')}</div></div></div>`;
    }

    function summary(list, keys, keyOf) {
        return `<div class="fuSum"><div class="fsHead"><span></span><span>Točenja</span><span>Litara</span><span>Ukupno</span><span>RSD/L</span></div>${keys.map(k => {
            const a = list.filter(e => keyOf(e) === k), l = sum(a, e => e.liters), p = sum(a, e => e.price);
            return `<div class="fsRow"><b class="fsName">${esc(k)}</b><span data-l="Točenja">${a.length}</span><span data-l="Litara">${n2(l)}</span><span data-l="Ukupno">${rsd(p)}</span><span data-l="RSD/L">${n2(p / l)}</span></div>`;
        }).join('')}</div>`;
    }

    function renderList(list) {
        const box = $('#fuList'), rows = list.slice(0, st.limit);
        box.innerHTML = `<div class="tableWrap cards"><table class="fuTbl"><thead><tr><th>Datum i vreme</th><th>Gorivo</th><th class="r">Litara</th><th class="r">Iznos</th><th class="r">RSD/L</th><th class="r">Bodovi</th><th></th></tr></thead><tbody>${rows.map(e => `<tr>
            <td class="fDate"><strong>${fdate(e.date)}${e.time ? ' · ' + esc(e.time) : ''}</strong><div class="pvMeta"><i class="dot" style="background:${colorOf(e.product)}"></i>${esc(e.product)} · ${n2(e.liters)} L · ${n2(ppl(e))} RSD/L${e.points != null ? ` · ${esc(e.points)} bodova` : ""}</div></td>
            <td class="fProd">${esc(e.product)}</td><td class="fL r">${n2(e.liters)}</td>
            <td class="fPrice r"><b>${n2(e.price)} RSD</b></td><td class="fPpl r">${n2(ppl(e))}</td><td class="fPts r">${e.points ?? '–'}</td>
            <td class="fAct"><button class="secondary" data-fedit="${esc(e.id)}">Izmeni</button><button class="danger" data-fdel="${esc(e.id)}">Obriši</button></td></tr>`).join('')}</tbody></table></div>
            ${list.length > st.limit ? `<button class="secondary" id="fuMore" style="width:100%;margin-top:12px">Prikaži još (${list.length - st.limit})</button>` : ''}`;
        if ($('#fuMore')) $('#fuMore').onclick = () => { st.limit += 30; renderList(list); };
        box.querySelectorAll('[data-fedit]').forEach(b => b.onclick = () => entryForm(st.all.find(x => x.id === b.dataset.fedit)));
        box.querySelectorAll('[data-fdel]').forEach(b => b.onclick = async () => {
            if (!await confirmInApp('Obrisati ovaj unos?')) return;
            try { PrivateCache.edit('fuel', b.dataset.fdel, null); await render(); toast('Unos je obrisan.'); } catch (e) { toast(e.message); }
        });
    }

    /* ---------- forma ---------- */

    function entryForm(item = {}) {
        modal(item.id ? 'Izmena unosa goriva' : 'Novi unos goriva', '');
        const known = [...new Set([...products(), 'EVRO DIZEL', 'EVRO PREMIJUM BMB-95', 'G-DRIVE DIZEL', 'G-DRIVE BENZIN'])];
        const prod = `<div class="field full"><label for="f_product">Vrsta goriva</label><input id="f_product" name="product" list="fuProducts" value="${esc(item.product || products()[0] || 'EVRO DIZEL')}" required><datalist id="fuProducts">${known.map(p => `<option value="${esc(p)}">`).join('')}</datalist></div>`;
        const now = new Date(), hhmm = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
        formShell(
            field('Datum', 'date', item.date || today(), 'date', true) +
            field('Vreme', 'time', item.time || (item.id ? '' : hhmm), 'time') +
            prod +
            field('Litara', 'liters', item.liters ?? '', 'number', true) +
            field('Iznos (RSD)', 'price', item.price ?? '', 'number', true) +
            field('Bodovi', 'points', item.points ?? '', 'number'),
            async b => {
                const liters = Number(b.liters), price = Number(b.price);
                if (!/^\d{4}-\d{2}-\d{2}$/.test(b.date || '')) throw Error('Unesite ispravan datum.');
                if (!(liters > 0) || !(price > 0)) throw Error('Litara i iznos moraju biti veći od nule.');
                const data = { date: b.date, time: b.time || '', product: normalizeProduct(b.product) || 'GORIVO', liters: Math.round(liters * 100) / 100, price: Math.round(price * 100) / 100, points: b.points === '' ? null : Math.round(Number(b.points)) };
                if (item.id) { PrivateCache.edit('fuel', item.id, data); }
                else { const ref = {id: PrivateCache.create('fuel', data)}; }
            }
        );
    }

    /* ---------- uvoz / izvoz ---------- */

    function exportJson() {
        const out = st.all.slice().reverse().map(e => ({ 'Datum': e.date, 'Vreme': e.time || '', 'Naziv proizvoda': e.product, 'Litara': e.liters, 'Cena': e.price, 'Bodovi': e.points ?? null, 'RSD/L': Math.round(ppl(e) * 100) / 100 }));
        const d = new Date(), p = x => String(x).padStart(2, '0');
        NativeBridge.saveFile(`gorivo-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}.json`, new Blob([JSON.stringify(out, null, 2)], { type: 'application/json' })).catch(e => toast(e.message));
    }

    function parseRows(text) {
        const data = JSON.parse(text);
        if (!Array.isArray(data)) throw Error('JSON mora biti lista unosa.');
        const rows = data.map(r => {
            let date = String(r['Datum'] || '').trim().slice(0, 10), m = /^(\d{1,2})\.(\d{1,2})\.(\d{4})/.exec(String(r['Datum'] || ''));
            if (m) date = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
            const pts = r['Bodovi'];
            return {
                date, time: String(r['Vreme'] || '').slice(0, 5), product: normalizeProduct(r['Naziv proizvoda']),
                liters: Math.round(Number(r['Litara']) * 100) / 100, price: Math.round(Number(r['Cena']) * 100) / 100,
                points: typeof pts === 'number' && pts >= 0 ? Math.round(pts) : null
            };
        }).filter(r => /^\d{4}-\d{2}-\d{2}$/.test(r.date) && r.product && r.liters > 0 && r.price > 0);
        if (!rows.length) throw Error('U fajlu nema ispravnih unosa (Datum, Naziv proizvoda, Litara, Cena).');
        return rows;
    }

    async function onFile(e) {
        const file = e.target.files[0];
        e.target.value = '';
        if (!file) return;
        try {
            PrivateCache.needOnline();
            const rows = parseRows(await file.text());
            const key = r => [r.date, r.time, r.liters, r.price].join('|');
            const have = new Set(st.all.map(key));
            const fresh = rows.filter(r => { const k = key(r); if (have.has(k)) return false; have.add(k); return true; });
            if (!await confirmInApp(`U fajlu je ${rows.length} unosa. Novih za uvoz: ${fresh.length}, već postoji: ${rows.length - fresh.length}.\nUvesti?`)) return;
            const db = CloudSync.privateDb();
            for (let i = 0; i < fresh.length; i += 400) {
                const b = db.batch(), added = [];
                fresh.slice(i, i + 400).forEach(r => { const ref = col().doc(); b.set(ref, { ...r, created: CloudSync.privateStamp() }); added.push({ id: ref.id, ...r }); });
                await b.commit();
                added.forEach(x => PrivateCache.upsert('fuel', x));
            }
            toast(`Uvezeno: ${fresh.length}.`);
            await refresh();
        } catch (err) { toast('Uvoz nije moguć: ' + err.message); }
    }

    return { render };
})();

window.FuelTracker = FuelTracker;
