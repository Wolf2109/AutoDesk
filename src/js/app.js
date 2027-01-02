'use strict';
const srCount = (n, one, few, many) => { const v = Math.abs(Number(n)); return v % 100 >= 11 && v % 100 <= 14 ? many : v % 10 === 1 ? one : v % 10 >= 2 && v % 10 <= 4 ? few : many; };

const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
}[c]));

const formatVehicle = v => {
    if (!v) return '';
    if (typeof v === 'string') {
        // Uklanja višak tačaka, crtica i razmaka na kraju ukoliko su ostali upisani
        return v.replace(/\s*[·.\-]\s*$/, '').trim();
    }
    const base = [v.make, v.model].filter(Boolean).join(' ').trim();
    const reg = (v.registration || '').trim();
    return reg ? `${base} · ${reg}` : base;
};

const vehicleBrandLabel = vehicle => {
    const rawLabel = formatVehicle(vehicle?.vehicle_name || vehicle);
    const make = String(vehicle?.vehicle_make || vehicle?.make || '').trim();
    const explicitModel = String(vehicle?.vehicle_model || vehicle?.model || '').trim();
    let model = explicitModel;
    if (!model && rawLabel) {
        model = rawLabel;
        if (make) {
            if (model.toLowerCase().startsWith(make.toLowerCase() + " ")) model = model.slice(make.length).trim();
        }
    }
    const logo = make
        ? VehicleBrandLogos.html(make)
        : VehicleBrandLogos.html(rawLabel, true);
    return `<span class="ad-vehicle-label ad-order-vehicle">${logo}<span>${esc(model || rawLabel || 'Vozilo nije navedeno')}</span></span>`;
};

const state = {
    page: 'dashboard',
    clients: [],
    vehicles: [],
    orders: [],
    services: [],
    token: '',
    stats: null,
    filters: {},
    period: 'month',
    statsMonth: '',
    currency: 'RSD',
    dateFormat: 'DD.MM.YYYY',
    ordersParams: {},
    firstDate: '',
    renderedPage: null
};

/* ---------- Učitavanje (splash i indikatori) ---------- */
const loaderHtml = (text = 'Učitavam podatke…') =>
    `<div class="loader" role="status"><div class="spinner" aria-hidden="true"></div><p>${text}</p><div class="adSkeleton" aria-hidden="true"><i></i><i></i><i></i></div></div>`;

function setBoot(text) {
    const t = $('#bootText');
    if (t) t.textContent = text;
    const b = $('#boot');
    if (b) {
        const stage = {'Provera prijave…': 1, 'Učitavanje podataka…': 2, 'Priprema prikaza…': 3}[text];
        if (stage) b.dataset.stage = stage;
    }
}

function clearBootTimers() {
    (window.__bootTimers || []).forEach(clearTimeout);
    window.__bootTimers = [];
}

function hideBoot() {
    clearBootTimers();
    const b = $('#boot');
    if (!b) return;
    if (b.classList.contains('done')) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) { b.remove(); return; }
    b.dataset.stage = '4';
    setBoot('Sistem je spreman');
    b.classList.add('done');
    b.addEventListener('transitionend', event => {
        if (event.target === b && event.propertyName === 'opacity') b.remove();
    });
    setTimeout(() => b.remove(), 740);
}

function bootFail(e) {
    console.error(e);
    clearBootTimers();
    const b = $('#boot');
    if (!b) return;
    b.classList.add('failed');
    b.querySelector('.bootProgress')?.classList.add('hidden');
    setBoot('Aplikacija nije mogla da se pokrene.');
    const hint = $('#bootHint');
    if (hint) hint.textContent = e?.message || '';
    $('#bootRetry')?.classList.remove('hidden');
}

/* ---------- Dugme „nazad“ (istorija pregledača) ----------
 * Svaka stranica, otvoren prozor (modal) i otvoren meni dobijaju svoj unos u istoriji,
 * pa „nazad“ na telefonu zatvara prozor/meni ili vraća na prethodnu stranicu umesto da izađe iz aplikacije.
 */
const ui = { menu: false, modal: false, ignorePop: 0, backDone: null, backResolve: null };

function historyBack() {
    ui.ignorePop++;
    ui.backDone = new Promise(resolve => {
        const finish = timedOut => {
            clearTimeout(timer);
            if (timedOut && ui.ignorePop > 0) ui.ignorePop--;
            ui.backDone = null;
            ui.backResolve = null;
            resolve();
        };
        const timer = setTimeout(() => finish(true), 500);
        ui.backResolve = () => finish(false);
    });
    history.back();
}

function pushPage(page) {
    const cur = history.state || {};
    if (cur.menu) history.replaceState({ page }, '');       // izbor u meniju zamenjuje unos menija
    else if (cur.page !== page) history.pushState({ page }, '');
}

function setMenuOpen(open, fromPop = false) {
    $('#sidebar')?.classList.toggle('open', open);
    $('#menuBackdrop')?.classList.toggle('visible', open);
    const btn = $('#menuBtn');
    btn?.setAttribute('aria-expanded', String(open));
    btn?.setAttribute('aria-label', open ? 'Sakrij meni' : 'Prikaži meni');
    if (open && !ui.menu) {
        history.pushState({ ...(history.state || {}), menu: true }, '');
        ui.menu = true;
    } else if (!open && ui.menu) {
        ui.menu = false;
        if (!fromPop) historyBack();
    }
}

/* Logički stek stranica: ne zavisi od istorije pregledača, pa „nazad“ uvek vodi na prethodni ekran. */
const navStack = [];

async function onPopState(e) {
    if (ui.ignorePop > 0) { ui.ignorePop--; ui.backResolve?.(); return; }
    const vehiclePopup = document.querySelector('.ad31-profile-popup[open]');
    if (vehiclePopup) { vehiclePopup.close(); history.pushState({page:state.page,modal:true},''); return; }
    if (ui.modal) { if (await closeModal(true) === false) history.pushState({page:state.page,modal:true},''); return; }
    if (ui.menu) { setMenuOpen(false, true); return; }
    const page = e.state?.page;
    if (page && page !== state.page) {
        if (!await PitPolish.allowLeave(document.querySelector('#content'))) { history.pushState({page:state.page},''); return; }
        if (navStack[navStack.length - 1] === page) navStack.pop();
        await navigate(page, true, true);
    } else if (!page && state.page !== 'dashboard') {
        // Unos istorije bez stranice (npr. preskočen unos): vrati na prethodni ekran umesto da se izađe.
        if (!await PitPolish.allowLeave(document.querySelector('#content'))) { history.pushState({page:state.page},''); return; }
        await navigate(navStack.pop() || 'dashboard', true, true);
        history.pushState({ page: state.page }, '');
    }
}

/** „Nazad“ u Android aplikaciji: zatvori prozor → zatvori meni → prethodni ekran → početna → izlaz. */
function handleNativeBack() {
    const top = Array.from(document.querySelectorAll("dialog[open]")).at(-1); if(top){PitPolish.requestClose(top);return true;}
    if (ui.modal || !$('#modal')?.classList.contains('hidden')) { closeModal(); return true; }
    if (ui.menu || $('#sidebar')?.classList.contains('open')) { setMenuOpen(false); return true; }
    if (navStack.length) { (async()=>{if(await PitPolish.allowLeave(document.querySelector('#content'))) await navigate(navStack.pop(),true,true);})(); return true; }
    if (state.page !== 'dashboard') { navigate('dashboard', true, true); return true; }
    return false;                                   // početna: dozvoli izlaz iz aplikacije
}

const navItems = [
    ['dashboard', '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="3" y="3" width="7" height="9" rx="2"/><rect x="14" y="3" width="7" height="5" rx="2"/><rect x="14" y="12" width="7" height="9" rx="2"/><rect x="3" y="16" width="7" height="5" rx="2"/></svg>', 'Dashboard'],
    ['appointments', '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18m-14 5h3m4 0h3"/></svg>', 'Kalendar termina'],
    ['quotes', '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M6 3h9l4 4v14H6zM14 3v5h5M9 12h7m-7 4h5"/></svg>', 'Predračuni'],
    ['orders', '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M9 4h6v3H9z"/><path d="M8 5.5H6a2 2 0 00-2 2V19a2 2 0 002 2h12a2 2 0 002-2V7.5a2 2 0 00-2-2h-2"/><path d="M8 12h8M8 16h5"/></svg>', 'Radni nalozi'],
    ['ecu-archive', '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="3" y="3" width="18" height="5" rx="1"/><path d="M5 8v13h14V8M10 12h4"/></svg>', 'ECU arhiva'],
    ['clients', '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><circle cx="9" cy="8" r="3"/><path d="M3 20v-2a6 6 0 0 1 12 0v2M16 5a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 5v1"/></svg>', 'Klijenti'],
    ['vehicles', '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="m5 11 2-5h10l2 5M3 11h18v7H3zM5 18v2m14-2v2M7 14h1m8 0h1"/></svg>', 'Vozila'],
    ['vehicle-search', '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg>', 'Pretraga vozila'],
    ['ecu-search', '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><rect x="5" y="5" width="14" height="14" rx="2"/><rect x="9" y="9" width="6" height="6"/><path d="M9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3"/></svg>', 'Pretraga računara'],
    ['performance', '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="m12 14 4-4"/><path d="M3.34 19a10 10 0 1 1 17.32 0"/></svg>', 'Povećanje performansi'],
    ['services', '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M3 4h9l9 9-8 8-10-10z"/><circle cx="8" cy="9" r="1"/></svg>', 'Cenovnik'],
    ['stats', '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M3 3v18h18M7 16v-4m5 4V7m5 9v-6"/></svg>', 'Statistika'],
    ['private', '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="m5 11 2-5h10l2 5M3 11h18v7H3zM5 18v2m14-2v2M7 14h1m8 0h1"/><path d="M10 3h4"/></svg>', 'Lična vozila'],
    ['fuel', '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M5 21V5a2 2 0 012-2h6a2 2 0 012 2v16"/><path d="M4 21h12M7 8h6M15 10h2a2 2 0 012 2v4a1.5 1.5 0 003 0V9l-3-3"/></svg>', 'Gorivo'],
    ['tools', '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M14.7 6.3a4 4 0 00-5.4 5.1L3.5 17.2a1.8 1.8 0 002.6 2.6l5.8-5.8a4 4 0 005.1-5.4l-2.4 2.4-2.1-.5-.5-2.1z"/></svg>', 'Alati'],
    ['hex-editor', '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M8 8 4 12l4 4M16 8l4 4-4 4M13.5 5l-3 14"/></svg>', 'Hex editor'],
    ['downloads', '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/></svg>', 'Preuzimanje aplikacije'],
    ['settings', '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M9.13 5.07L10.31 4.69L10.26 2.15L13.74 2.15L13.69 4.69L14.87 5.07L14.87 5.07L15.97 5.64L17.74 3.81L20.19 6.26L18.36 8.03L18.93 9.13L18.93 9.13L19.31 10.31L21.85 10.26L21.85 13.74L19.31 13.69L18.93 14.87L18.93 14.87L18.36 15.97L20.19 17.74L17.74 20.19L15.97 18.36L14.87 18.93L14.87 18.93L13.69 19.31L13.74 21.85L10.26 21.85L10.31 19.31L9.13 18.93L9.13 18.93L8.03 18.36L6.26 20.19L3.81 17.74L5.64 15.97L5.07 14.87L5.07 14.87L4.69 13.69L2.15 13.74L2.15 10.26L4.69 10.31L5.07 9.13L5.07 9.13L5.64 8.03L3.81 6.26L6.26 3.81L8.03 5.64L9.13 5.07Z"/><circle cx="12" cy="12" r="3.2"/></svg>', 'Podešavanja']
];

const today = () => {
    const d = new Date(), p = n => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};

const currencies = ['RSD', 'EUR', 'USD', 'CHF', 'GBP', 'BAM', 'HRK', 'MKD'];

const fmt = n => new Intl.NumberFormat('sr-Latn-RS', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2
}).format((Number(n) || 0) / 100) + ' ' + state.currency;

// Display-only currency; editing and accounting continue to use the stored currency.
let orderDisplayCurrency = '';
try { orderDisplayCurrency = localStorage.getItem('autodesk.displayCurrency') || ''; } catch {}
const displayCurrency = () => ['EUR','RSD'].includes(orderDisplayCurrency) ? orderDisplayCurrency : state.currency;
const convertDisplay = (n, from, to) => from === 'EUR' && to === 'RSD' ? Number(n)*120 : from === 'RSD' && to === 'EUR' ? Number(n)/120 : Number(n)||0;
const orderMoney = (n, from=state.currency) => {
    const to = ['EUR','RSD'].includes(from) ? displayCurrency() : from;
    return new Intl.NumberFormat('sr-Latn-RS',{maximumFractionDigits:2}).format(convertDisplay(n,from,to)/100)+' '+to;
};
const currencyOptions = () => ['EUR','RSD'].map(c=>`<option value="${c}" ${c===displayCurrency()?'selected':''}>${c}</option>`).join('');
const setDisplayCurrency = c => { orderDisplayCurrency=c; try {localStorage.setItem('autodesk.displayCurrency',c);} catch {} };
const moneyLabel = label => label + ' (' + state.currency + ')';
const dec = n => (Number(n || 0) / 100).toFixed(2);
const nf = n => new Intl.NumberFormat('sr-Latn-RS').format(Number(n) || 0);

const fd = iso => {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
    if (!m) return iso || '';
    return state.dateFormat === 'YYYY-MM-DD' ? `${m[1]}-${m[2]}-${m[3]}` : `${m[3]}.${m[2]}.${m[1]}`;
};

const STATUS = {
    received: ['Primljeno', 'info'],
    in_progress: ['U radu', 'warn'],
    waiting: ['Čeka deo', 'warn'],
    done: ['Završeno', 'ok']
};
const telLink = p => `<a class="telLink" href="tel:${esc(String(p).replace(/[^\d+]/g, ''))}">${esc(p)}</a>`;
const badge = s => `<span class="badge ${STATUS[s]?.[1] || 'muted'}">${STATUS[s]?.[0] || ''}</span>`;

const friendlyError = m => /insufficient permissions|permission-denied/i.test(String(m))
    ? 'Firestore pravila ne dozvoljavaju pristup ovoj kolekciji. U Firebase konzoli (Firestore Database → Rules) objavite pravila iz fajla firestore.rules.'
    : m;
const toast = (m, kind = "info") => {
    let el = $('#toast');
    el.dataset.kind = kind;
    el.replaceChildren();
    const mark = document.createElement('span'); mark.className = 'toastMark'; mark.setAttribute('aria-hidden','true'); mark.textContent = kind === 'success' ? '✓' : 'i';
    const copy = document.createElement('div'); const heading = document.createElement('strong'); heading.textContent = kind === 'success' ? 'Uspešno završeno' : 'Obaveštenje';
    const detail = document.createElement('div'); detail.textContent = friendlyError(m); copy.append(heading, detail); el.append(mark, copy);
    // A manual popover sits above native modal dialogs and their blur backdrops.
    if (typeof el.showPopover === 'function') {
        try { if (el.matches(':popover-open')) el.hidePopover(); el.showPopover(); }
        catch (_) { el.removeAttribute('popover'); }
    }
    el.style.display = 'flex';
    el.classList.remove('ad-toast-out');
    el.getAnimations?.().forEach(a => a.cancel());
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) el.animate?.([{opacity:0, transform:'translateY(12px)'},{opacity:1, transform:'none'}], {duration:240,easing:'cubic-bezier(.16,1,.3,1)'});
    clearTimeout(window.toastTimer);
    clearTimeout(window.toastHideTimer);
    window.toastTimer = setTimeout(() => {
        el.classList.add('ad-toast-out');
        window.toastHideTimer = setTimeout(() => { el.style.display = 'none'; if (typeof el.hidePopover === 'function' && el.hasAttribute('popover')) { try { el.hidePopover(); } catch (_) {} } el.classList.remove('ad-toast-out'); }, matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 180);
    }, 4200);
};

async function api(url,opt={}) {
    try { const result=await LocalAPI.call(url,opt); if(opt.method&&opt.method.toUpperCase()!=='GET'&&/^\/(orders|vehicles)(?:\/|$)/.test(url)) {PitWorkshop.invalidateEcuArchive();PitPolish.invalidateNotices();} return result; }
    catch(e) { throw Error(e.message || 'Greška pri sinhronizaciji.'); }
}

const send = (url, method, body) => api(url, { method, body: JSON.stringify(body) });

function pitClientModeOn(){try{return localStorage.getItem('pitClientMode')==='1';}catch{return false;}}
function pitPageAllowed(id){return !pitClientModeOn()||!['private','fuel','tools','stats','workshop','appointments','quotes','payments','alerts','templates','activity','archive','ecu-archive','hex-editor'].includes(id);}
function pitClientSettings(){return `<section class="panel pitDashSettings"><div class="pitEyebrow">PRIVATNOST PRIKAZA</div><h3>Režim za klijente</h3><label class="pitDashChoice"><span><strong>Režim za klijente ${pitClientModeOn()?'· Aktivan':''}</strong><small>Sakriva kontaktne podatke klijenata, interne troškove, profit, napomene, statistiku, privatne sekcije i administraciju. Nalozi i evidencija su samo za pregled. Podaci se ne brišu.</small></span><input id="pitClientSwitch" type="checkbox" role="switch" ${pitClientModeOn()?'checked':''}><span class="pitSwitch" aria-hidden="true"></span></label><p class="subtle">Režim prikaza na ovom uređaju, nije zasebna korisnička dozvola.</p></section>`;}
function bindPitClientSettings(){const b=$('#pitClientSwitch');if(b)b.onchange=async()=>{if(!await PitPolish.allowLeave(document.querySelector('#content'))){b.checked=pitClientModeOn();return;}try{localStorage.setItem('pitClientMode',b.checked?'1':'0');await navigate('settings',true);toast(pitClientModeOn()?'Režim za klijente uključen.':'Režim za klijente isključen.','success');}catch(e){toast(e.message);}};}
const NAV_COLLAPSED_KEY = 'autodesk.nav.collapsed.v1';
let collapsedNavSections = new Set();
try {
    const saved = JSON.parse(localStorage.getItem(NAV_COLLAPSED_KEY));
    if (Array.isArray(saved)) collapsedNavSections = new Set(saved);
} catch {}
const NAV_COMPACT_KEY = 'autodesk.nav.compact.v1';
function initCompactSidebar() {
    const app = $('#app'), toggle = $('#sidebarCompactToggle');
    if (!app || !toggle) return;
    let compact = false;
    try { compact = localStorage.getItem(NAV_COMPACT_KEY) === '1'; } catch {}
    const apply = () => {
        app.classList.toggle('sidebar-compact', compact);
        toggle.setAttribute('aria-expanded', String(!compact));
        const label = compact ? 'Proširi bočni meni' : 'Suzi bočni meni';
        toggle.setAttribute('aria-label', label);
        toggle.title = label;
    };
    toggle.onclick = () => {
        compact = !compact;
        try { localStorage.setItem(NAV_COMPACT_KEY, compact ? '1' : '0'); } catch {}
        apply();
    };
    apply();
}
function renderNav() {
    const n = $('#nav');
    if (!n) return;
    const sections = [
        ['workshop', 'Radionica', ['dashboard', 'appointments', 'orders', 'clients', 'vehicles', 'services', 'quotes', 'ecu-archive']],
        ['diagnostics', 'Dijagnostika', ['vehicle-search', 'ecu-search', 'performance']],
        ['editor', 'Editor', ['hex-editor']],
        ['records', 'Evidencija i analiza', ['stats', 'private', 'fuel', 'tools']],
        ['system', 'Sistem', ['downloads','settings']]
    ];
    n.innerHTML = sections.map(([key,title,ids]) => [key,title,ids.filter(pitPageAllowed)]).filter(([, ,ids])=>ids.length).map(([key,title,ids]) => {
        const collapsed = collapsedNavSections.has(key);
        return `<div class="navSection navSectionStatic">${title}</div><button type="button" class="navSectionToggle" data-section-toggle="${key}" aria-expanded="${!collapsed}" aria-controls="nav-group-${key}">${title}<span class="navSectionChevron" aria-hidden="true"></span></button><div id="nav-group-${key}" style="--nav-count:${ids.length}" class="navSectionItems${collapsed?' is-collapsed':''}">` + ids.map(id => {
            const [, icon, label] = navItems.find(item => item[0] === id);
            return `<button class="${state.page === id ? 'active' : ''}" data-nav="${id}" aria-label="${esc(label)}" ${state.page === id ? ' aria-current="page"' : ''}>${icon}<span>${label}</span></button>`;
        }).join('') + '</div>';
    }).join('');
    const bottom = $('#dailyNav');
    if (bottom) {
        const labels = {dashboard:'Početna',appointments:'Termini',orders:'Nalozi',vehicles:'Vozila','vehicle-search':'Pretraga','ecu-search':'ECU','ecu-archive':'ECU arhiva','hex-editor':'Hex',performance:'Tuning',downloads:'Preuzimanje',settings:'Podešavanja',private:'Lična vozila'};
        const defaults = ['dashboard','appointments','orders','vehicles'];
        const key = 'autodesk.dailyNav.v1';
        let saved = defaults;
        try { const v = JSON.parse(localStorage.getItem(key)); if(Array.isArray(v)) saved=v; } catch {}
        const valid = id => navItems.some(x=>x[0]===id) && pitPageAllowed(id);
        const ids = [...new Set(saved.filter(valid))].slice(0,4);
        const label = id => labels[id] || navItems.find(x=>x[0]===id)[2];
        bottom.innerHTML = ids.map(id => {
            const [,icon] = navItems.find(item => item[0] === id);
            return `<button type="button" data-daily-nav="${id}" class="${state.page===id?'active':''}" ${state.page===id?'aria-current="page"':''}>${icon}<span>${esc(label(id))}</span></button>`;
        }).join('') + '<button type="button" data-daily-more aria-controls="sidebar"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" aria-hidden="true"><path d="M4 6h16M4 12h16M4 18h16"/></svg><span>Više</span></button>';
        bottom.querySelectorAll('[data-daily-nav]').forEach(b => b.onclick = () => navigate(b.dataset.dailyNav));
        bottom.querySelector('[data-daily-more]').onclick = () => $('#menuBtn').click();

    }
    let tip = document.getElementById('mcNavTooltip');
    if (!tip) {
        tip = document.createElement('div'); tip.id = 'mcNavTooltip'; tip.hidden = true;
        tip.setAttribute('aria-hidden', 'true'); document.body.append(tip);
        window.addEventListener('resize', () => { tip.hidden = true; });
        n.addEventListener('scroll', () => { tip.hidden = true; }, {passive:true});
    }
    tip.hidden = true;
    n.querySelectorAll('[data-nav]').forEach(b => {
        const hide = () => { tip.hidden = true; };
        const show = () => {
            if (!document.getElementById('app').classList.contains('sidebar-compact')) return;
            const r = b.getBoundingClientRect(); tip.textContent = b.getAttribute('aria-label');
            tip.hidden = false;
            tip.style.left = Math.max(4, Math.min(r.right + 10, innerWidth - tip.offsetWidth - 8)) + 'px';
            tip.style.top = Math.max(4, Math.min(r.top + (r.height-tip.offsetHeight)/2, innerHeight-tip.offsetHeight-4)) + 'px';
        };
        b.onpointerenter = e => { if(e.pointerType === 'mouse') show(); };
        b.onpointerleave = hide; b.onfocus = () => { if(b.matches(':focus-visible')) show(); }; b.onblur = hide;
        b.onclick = () => { hide(); navigate(b.dataset.nav); };
    });
    n.querySelectorAll('[data-section-toggle]').forEach(b => b.onclick = () => {
        const key = b.dataset.sectionToggle;
        if (collapsedNavSections.has(key)) collapsedNavSections.delete(key);
        else collapsedNavSections.add(key);
        const collapsed = collapsedNavSections.has(key);
        b.setAttribute('aria-expanded', String(!collapsed));
        document.getElementById(`nav-group-${key}`).classList.toggle('is-collapsed', collapsed);
        try { localStorage.setItem(NAV_COLLAPSED_KEY, JSON.stringify([...collapsedNavSections])); } catch {}
    });
}

function sortVehiclesByInsertion(rows) {
    // Najstarije prvo. Ključ: datum dodavanja (created_at, a za stara vozila procena iz prvog naloga),
    // zatim mesto u evidenciji, zatim ID. ID-evi su nasumični pa sami ne određuju redosled.
    return rows.slice().sort((a, b) => {
        const at = String(a.added_at || a.created_at || a.created || ''), bt = String(b.added_at || b.created_at || b.created || '');
        if (at !== bt) return at < bt ? -1 : 1;
        if (Number.isFinite(a._pos) && Number.isFinite(b._pos) && a._pos !== b._pos) return a._pos - b._pos;
        const ai = Number(a.id), bi = Number(b.id);
        return Number.isFinite(ai) && Number.isFinite(bi) && ai !== bi ? ai - bi : 0;
    });
}

async function loadBase() {
    [state.clients, state.vehicles, state.services] = await Promise.all(
        ['/clients', '/vehicles', '/services'].map(api)
    );
    state.vehicles = sortVehiclesByInsertion(state.vehicles);
}

const refresh = () => navigate(state.page, true);

function syncStatus() {
    PitPolish.updateBadge(false);
    const st = LocalAPI.status(), privatePending = PrivateCache.pendingCount(), dot = $('#serverDot'), txt = $('#syncText'), banner = $('#banner');
    const disconnected = !navigator.onLine || st.offline;
    if (dot) dot.style.color = disconnected ? '#E34B4B' : '#35C879';
    if(txt)txt.title=st.lastSync?'Poslednja sinhronizacija: '+new Date(st.lastSync).toLocaleString('sr-Latn-RS'):'';
    if (txt) txt.textContent = st.conflict ? 'Sukob izmena' : (st.pending || privatePending) ? 'Čeka sinhronizaciju' : disconnected ? 'Bez veze' : 'Sinhronizovano';
    if (banner) {
        banner.style.display = disconnected || st.conflict || st.pending || privatePending ? 'block' : 'none';
        banner.classList.toggle('pit-offline', disconnected); 
        banner.textContent = !navigator.onLine ? 'Bez interneta · Radite sa lokalno dostupnim podacima. GitHub evidencija zahteva vezu.' : st.conflict || ((st.pending || privatePending) ? 'Izmene su sačuvane na uređaju i čekaju sinhronizaciju.' : 'Bez veze sa oblakom — izmene evidencije se čuvaju lokalno.');
    }
}

let navSeq = 0;

async function navigate(page, keep = false, fromPop = false, orderParams = null) {
    if (!await PitPolish.allowLeave(document.querySelector('#content'))) return;
    PitPolish.closeNotices();
    if(page==='workshop') page='appointments';
    if (!pitPageAllowed(page)) page = 'dashboard';
    if (!fromPop && ['payments','activity','archive','templates','alerts'].includes(page)) return PitWorkshop.render(false,page);
    const seq = ++navSeq;
    document.documentElement.classList.toggle('pitClientActive',pitClientModeOn());
    if(pitClientModeOn()) PitWorkshop.clear();
    if (ui.backDone) await ui.backDone;            // sačekaj da se završi „nazad“ koji je zatvorio prozor
    if (!fromPop && !keep) {
        pushPage(page);
        if (state.page && state.page !== page && navStack[navStack.length - 1] !== state.page) navStack.push(state.page);
        if (navStack.length > 30) navStack.shift();
    }
    state.page = page;
    syncOrderMobileView();
    ui.menu = false;
    $('#sidebar')?.classList.remove('open');
    $('#menuBackdrop')?.classList.remove('visible');
    $('#menuBtn')?.setAttribute('aria-expanded', 'false');
    $('#menuBtn')?.setAttribute('aria-label', 'Prikaži meni');
    renderNav();
    window.ToolsTracker?.refreshBadge();
    $('#pageTitle').textContent = navItems.find(x => x[0] === page)?.[2] || ({payments:'Plaćanja',alerts:'Obaveštenja',templates:'Šabloni i omiljene usluge',activity:'Aktivnosti naloga',archive:'Arhiva naloga'})[page] || 'MotorCoreOS';
    const headSmall = document.querySelector('header small');
    if (headSmall) headSmall.textContent = pitClientModeOn() ? 'Režim za klijente' : (page === 'private' || page === 'fuel') ? 'Privatno' : 'Radionica';
    $('#pit5Privacy')?.classList.toggle('hidden',pitClientModeOn());
    $('#quickOrder')?.classList.toggle('hidden', pitClientModeOn());

    // Prazna ili druga stranica: prikaži učitavanje; ista stranica ostaje vidljiva uz traku na vrhu.
    const content = $('#content');
    if (state.renderedPage !== page || !content.firstElementChild) content.innerHTML = loaderHtml();
    if (!['fuel', 'orders', 'stats', 'private', 'tools', 'vehicle-search', 'ecu-search', 'performance', 'hex-editor'].includes(page)) prepareContentMotion(page);
    document.body.classList.add('busy');

    try {
        if(page === 'downloads'){ AutoDeskDownloads.render(content); state.renderedPage=page; return; }
        if(page === 'hex-editor'){ HexEditor.render(content); state.renderedPage=page; return; }
        // Lična vozila su zasebna celina: ne učitavaju podatke radionice i ne zavise od njih.
        if (page === 'performance') {
            await PerformanceCatalog.render();
            if (seq === navSeq) state.renderedPage = page;
            return;
        }
        if (page === 'vehicle-search' || page === 'ecu-search') {
            await (page === 'ecu-search' ? EcuSearch : VehicleSearch).render();
            if (seq === navSeq) state.renderedPage = page;
            return;
        }
        if (page === 'private' || page === 'fuel' || page === 'tools') {
            await (page === 'fuel' ? FuelTracker : page === 'tools' ? ToolsTracker : PrivateVehicles).render();
            if (seq === navSeq) state.renderedPage = page;
            return;
        }
        let settings = await api('/settings');
        state.currency = currencies.includes(settings.currency) ? settings.currency : 'RSD';
        state.dateFormat = settings.date_format === 'YYYY-MM-DD' ? 'YYYY-MM-DD' : 'DD.MM.YYYY';
        await loadBase();
        if (seq !== navSeq) return;                 // u međuvremenu je otvorena druga stranica
        setBoot('Priprema prikaza…');

        if (page === 'dashboard') await dashboard();
        else if (page === 'ecu-archive') await PitWorkshop.renderEcuArchive();
        else if (page === 'orders') await listPage('orders', orderParams ?? (keep ? state.ordersParams : {}));
        else if (['clients', 'vehicles', 'services'].includes(page)) await listPage(page);
        else if (page === 'stats') await statsPage();
        else if (page === 'settings') await settingsPage();
        else if (['appointments','quotes','payments','alerts','templates','activity','archive'].includes(page)) await PitWorkshop.render(false,page);
        if (seq === navSeq) state.renderedPage = page;
    } catch (e) {
        if (seq !== navSeq) return;
        state.renderedPage = null;
        toast(e.message);
        $('#content').innerHTML = `<section class="panel"><h3>Podaci nisu dostupni</h3><p class="subtle">${esc(e.message)}</p><button class="primary" id="retryLoad">Pokušaj ponovo</button></section>`;
        $('#retryLoad').onclick = () => navigate(page, keep);
    } finally {
        if (seq === navSeq) document.body.classList.remove('busy');
    }
    syncStatus();
}

// Only a real page change gets the entrance animation; refreshes stay fully visible.
function prepareContentMotion(page, filter = false) {
    const content = $('#content');
    const entering = content.dataset.motionPage !== page;
    content.dataset.motionPage = page;
    content.classList.toggle('page-enter', entering);
    content.classList.toggle('filter-update', !entering && filter);
}

function periodRange(p) {
    let d = new Date(),
        iso = x => [x.getFullYear(), String(x.getMonth() + 1).padStart(2, '0'), String(x.getDate()).padStart(2, '0')].join('-'),
        start = new Date(d),
        end = new Date(d);
        
    if (p === 'yesterday') {
        start.setDate(d.getDate() - 1);
        end = new Date(start);
    }
    if (p === 'week') start.setDate(d.getDate() - 6);
    if (p === 'month') start = new Date(d.getFullYear(), d.getMonth(), 1);
    if (p === 'prevmonth') {
        start = new Date(d.getFullYear(), d.getMonth() - 1, 1);
        end = new Date(d.getFullYear(), d.getMonth(), 0);
    }
    if (p === 'year') start = new Date(d.getFullYear(), 0, 1);
    if (p === 'all') {
        return { from: '2000-01-01', to: '9999-12-31' };
    }
    return { from: iso(start), to: iso(end) };
}

function dateControls(handler, initial = 'month') {
    let options = [
        ['today', 'Danas'],
        ['yesterday', 'Juče'],
        ['week', '7 dana'],
        ['month', 'Ovaj mesec'],
        ['prevmonth', 'Prošli mesec'],
        ['year', 'Ova godina'],
        ['all', 'Sve'],
        ['custom', 'Period']
    ];
    
    let current = new Date();
    let monthOptions = [];
    let monthFormatter = new Intl.DateTimeFormat('sr-Latn-RS', { month: 'long' });
    const minYear = 2026;
    for (let y = current.getFullYear(); y >= minYear; y--) {
        let lastMonth = y === current.getFullYear() ? current.getMonth() : 11;
        for (let m = lastMonth; m >= 0; m--) {
            let value = `${y}-${String(m + 1).padStart(2, '0')}`;
            let label = monthFormatter.format(new Date(y, m, 1));
            monthOptions.push(`<option value="${value}" ${state.statsMonth === value ? 'selected' : ''}>${label.charAt(0).toLocaleUpperCase('sr-Latn-RS') + label.slice(1)} ${y}</option>`);
        }
    }

    return `<div class="filters" style="margin-bottom:12px">` +
    `<select id="statsMonthSelect" aria-label="Izaberite mesec"><option value="">Izaberite mesec i godinu</option>${monthOptions.join('')}</select>` +
    `</div>` +
    `<div class="chips" id="periodChips">${options.map(([v, l]) => 
        `<button class="chip ${initial === v ? 'active' : ''}" data-period="${v}">${l}</button>`
    ).join('')}</div>` +
    `<div id="customDates" style="display:${initial === 'custom' ? 'flex' : 'none'};gap:8px;margin-top:12px">` +
    `<input type="date" id="fromDate" value="${today()}">` +
    `<input type="date" id="toDate" value="${today()}">` +
    `<button class="secondary" id="applyDates">Primeni</button></div>`;
}

function wirePeriod(callback) {
    const strip = $('#periodChips');
    if (strip && window.matchMedia('(max-width:760px), (hover:none) and (pointer:coarse) and (max-width:950px)').matches) {
        requestAnimationFrame(() => {
            const active = strip.querySelector('.chip.active');
            if (!strip.isConnected || !active) return;
            const bounds = strip.getBoundingClientRect(), item = active.getBoundingClientRect();
            if (item.left < bounds.left || item.right > bounds.right) {
                strip.scrollLeft += item.left - bounds.left - (strip.clientWidth - active.offsetWidth) / 2;
            }
        });
    }
    const monthSelect = $('#statsMonthSelect');
    if (monthSelect) monthSelect.onchange = () => {
        if (!monthSelect.value) return;
        state.statsMonth = monthSelect.value;
        state.period = 'monthSelect';
        let [year, month] = state.statsMonth.split('-').map(Number);
        let from = `${year}-${String(month).padStart(2, '0')}-01`;
        let lastDay = new Date(year, month, 0).getDate();
        let to = `${year}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
        callback({ from, to });
    };

    document.querySelectorAll('[data-period]').forEach(b => b.onclick = () => {
        state.period = b.dataset.period;
        if (state.period === 'custom') {
            state.statsMonth = '';
            if (monthSelect) monthSelect.value = '';
            $('#customDates').style.display = 'flex';
            document.querySelectorAll('.chip').forEach(x => x.classList.toggle('active', x === b));
        } else {
            state.statsMonth = '';
            if (monthSelect) monthSelect.value = '';
            callback(periodRange(state.period));
        }
    });
    $('#applyDates').onclick = () => {
        state.statsMonth = '';
        if (monthSelect) monthSelect.value = '';
        callback({ from: $('#fromDate').value, to: $('#toDate').value });
    };
}

function statCard(label, value, cls = '', sub = '') {
    return `<div class="stat ${cls}"><label>${label}</label><div class="bigNumber">${value}</div><small>${sub}</small></div>`;
}

function confirmInApp(message, labels = {}) {
    return new Promise(resolve => {
        const previous = document.activeElement;
        const dlg = document.createElement('dialog');
        dlg.className = 'ad-confirm';
        dlg.innerHTML = '<form method="dialog"><span class="ad-confirm-icon" aria-hidden="true">!</span><h3>Potvrda radnje</h3><p></p><div class="ad-confirm-actions"><button class="secondary" value="cancel" autofocus>Otkaži</button><button class="primary" value="ok">Potvrdi</button></div></form>';
        dlg.querySelector('p').textContent = message;
        if(labels.title) dlg.querySelector('h3').textContent=labels.title;
        if(labels.cancel) dlg.querySelector('[value=cancel]').textContent=labels.cancel;
        if(labels.accept) dlg.querySelector('[value=ok]').textContent=labels.accept;
        document.body.append(dlg);
        dlg.addEventListener('close', () => {const yes = dlg.returnValue === 'ok'; dlg.remove(); previous?.focus?.(); resolve(yes);}, {once:true});
        dlg.showModal();
    });
}
let financeChartId=0;
function chart(data, range, dashboardMode=false, monthly=false) {
    const privateMode=pitClientModeOn(), id='adFinance'+(++financeChartId);
    const series=[['charged','Naplaćeno','gold'],...(!privateMode?[['spent','Potrošeno','red'],['profit','Zarada','green']]:[])];
    const rows=data.map(d=>({date:d.date,charged:Number(d.charged)||0,...(!privateMode?{spent:Number(d.spent)||0,profit:(Number(d.charged)||0)-(Number(d.spent)||0)}:{})}));
    const totals=series.map(([k,l,c])=>`<div class="ad-fin-metric ${c}"><span>${l}</span><strong>${esc(fmt(rows.reduce((a,d)=>a+d[k],0)))}</strong></div>`).join('');
    const monthLabel=dashboardMode?`<span>${esc(new Intl.DateTimeFormat('sr-Latn-RS',{month:'long',year:'numeric'}).format(new Date(range.from+'T12:00:00')))}</span>`:'';
    const header=dashboardMode?'':`<div class="ad-fin-top"><span>${esc(fd(range.from))} – ${esc(fd(range.to))}</span>${monthLabel}</div><div class="ad-fin-metrics">${totals}</div>`;
    if(!rows.length)return `<div class="ad-fin" data-fin-chart>${header}<div class="empty">Nema podataka za grafikon.</div></div>`;
    const W=800,H=240,L=65,R=20,T=16,B=32, n=rows.length;
    const values=rows.flatMap(d=>series.map(([k])=>d[k]));
    const low=values.reduce((a,v)=>Math.min(a,v),0),high=values.reduce((a,v)=>Math.max(a,v),0);
    const rough=Math.max(1,(high-low)/4), mag=10**Math.floor(Math.log10(rough)),tick=mag*([1,2,5,10].find(v=>v*mag>=rough)||10);
    const min=Math.floor(low/tick)*tick,max=Math.max(min+tick,Math.ceil(high/tick)*tick);
    const X=i=>n===1?(L+W-R)/2:L+i*(W-L-R)/(n-1), Y=v=>T+(max-v)/(max-min)*(H-T-B);
    const path=k=>rows.map((d,i)=>`${i?'L':'M'}${X(i)},${Y(d[k])}`).join(' ');
    const grid=Array.from({length:Math.round((max-min)/tick)+1},(_,i)=>{const v=min+i*tick,y=Y(v),zero=v===0;return `<line class="${zero?'ad-fin-zero':'ad-fin-grid'}" x1="${L}" x2="${W-R}" y1="${y}" y2="${y}"/><text ${zero?'class="ad-fin-zero-label"':''} x="${L-9}" y="${y+4}" text-anchor="end">${esc(nf(v/100))}</text>`;}).join('');
    const step=Math.max(1,Math.ceil(n/6));
    const dates=rows.map((d,i)=>i===n-1||(i%step===0&&n-1-i>=step/2)?`<text x="${X(i)}" y="${H-8}" text-anchor="${i===0?'start':i===n-1?'end':'middle'}">${esc(monthly?new Intl.DateTimeFormat('sr-Latn-RS',{month:'short'}).format(new Date(d.date+'T12:00:00')):d.date.slice(8,10)+'.'+d.date.slice(5,7)+'.')}</text>`:'').join('');
    const lines=series.map(([k,l,c])=>`<g data-fin-series="${k}" class="${c}">${k==='charged'&&n>1?`<path d="${path(k)} L${X(n-1)},${Y(0)} L${X(0)},${Y(0)} Z" fill="url(#${id})" stroke="none"/>`:''}<path class="ad-fin-line" d="${path(k)}"/>${rows.map((d,i)=>`<circle class="ad-fin-dot" cx="${X(i)}" cy="${Y(d[k])}" r="${n===1?5:2.5}"/>`).join('')}</g>`).join('');
    const points=rows.map((d,i)=>{const tip=[monthly?new Intl.DateTimeFormat('sr-Latn-RS',{month:'long',year:'numeric'}).format(new Date(d.date+'T12:00:00')):fd(d.date),...series.map(([k,l])=>l+': '+fmt(d[k]))].join('\n');const left=i===0?L:(X(i-1)+X(i))/2,right=i===n-1?W-R:(X(i)+X(i+1))/2;return `<g class="ad-fin-hit" tabindex="0" role="img" aria-label="${esc(tip)}" data-tooltip="${esc(tip)}"><rect x="${left}" y="${T}" width="${right-left}" height="${H-T-B}" fill="transparent"/><line x1="${X(i)}" x2="${X(i)}" y1="${T}" y2="${H-B}"/></g>`;}).join('');
    return `<div class="ad-fin" data-fin-chart>${header}<div class="ad-fin-plot"><svg viewBox="0 0 ${W} ${H}" role="group" aria-label="Finansijsko kretanje"><defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="var(--fin-gold)" stop-opacity=".24"/><stop offset="1" stop-color="var(--fin-gold)" stop-opacity="0"/></linearGradient></defs>${grid}${dates}${lines}${points}</svg></div><div class="ad-fin-legend">${series.map(([k,l,c])=>`<button type="button" class="${c}" data-fin-toggle="${k}" aria-pressed="true"><i></i>${l}</button>`).join('')}<small>${esc(state.currency)}</small></div></div>`;
}
function bindFinanceCharts(root){
    root.querySelectorAll('[data-fin-chart]').forEach(box=>{
        box.querySelectorAll('[data-fin-toggle]').forEach(b=>b.onclick=()=>{const on=b.getAttribute('aria-pressed')==='true';b.setAttribute('aria-pressed',String(!on));box.querySelector(`[data-fin-series="${b.dataset.finToggle}"]`).style.display=on?'none':'';});

    });
}

function orderVehicleSpec(o) {
    const power = typeof PowerUnits !== 'undefined' ? PowerUnits.format(o.vehicle_power) : String(o.vehicle_power || '');
    return [o.vehicle_engine, power].map(x => String(x ?? '').trim()).filter(Boolean).join(' · ');
}

function orderCarName(o) {
    const own = [o.vehicle_make, o.vehicle_model].map(x => String(x ?? '').trim()).filter(Boolean).join(' ');
    return own || String(o.vehicle_name || '').split(' · ')[0].trim() || '—';
}
// Registracija se prikazuje kao AA-XXXX-AA (2 slova, 3 ili 4 cifre, 2 slova); ostali formati ostaju kako su upisani.
const formatPlate = reg => {
    const raw = String(reg ?? '').trim();
    const m = raw.toUpperCase().replace(/[\s.\-]+/g, '').match(/^([A-ZŠĐČĆŽ]{2})(\d{3,4})([A-ZŠĐČĆŽ]{2})$/);
    return m ? `${m[1]}-${m[2]}-${m[3]}` : raw;
};
// Srpska tablica: plavi pojas SRB, oznaka grada, grb sa ćiriličnom oznakom grada i broj.
const PLATE_GRB = '<svg class="ad-plate-grb" viewBox="0 0 24 28" aria-hidden="true" focusable="false"><path fill="#c6363c" stroke="#6a6a6a" stroke-width="1" d="M1.500 1.500h21v13.500c0 6-5.200 10.200-10.500 12C6.700 25.200 1.500 21 1.500 15z"/><path fill="#fff" d="M10.600 3h2.800v6.300H19.500v2.800h-6.100V24h-2.800V12.100H4.500V9.300h6.100z"/><g fill="none" stroke="#fff" stroke-width="1.200" stroke-linecap="round"><path transform="matrix(-1 0 0 1 15 0)" d="M8.800 4.600a2.200 2.200 0 1 0 0 3.600"/><path transform="matrix(-1 0 0 1 33 0)" d="M15.200 4.600a2.200 2.200 0 1 1 0 3.600"/><path transform="matrix(-1 0 0 1 15 0)" d="M8.800 14.400a2.200 2.200 0 1 0 0 3.600"/><path transform="matrix(-1 0 0 1 33 0)" d="M15.200 14.400a2.200 2.200 0 1 1 0 3.600"/></g></svg>';
const CYR = {A:'А',B:'Б',C:'Ц',Č:'Ч',Ć:'Ћ',D:'Д',Đ:'Ђ',E:'Е',F:'Ф',G:'Г',H:'Х',I:'И',J:'Ј',K:'К',L:'Л',M:'М',N:'Н',O:'О',P:'П',R:'Р',S:'С',Š:'Ш',T:'Т',U:'У',V:'В',Z:'З',Ž:'Ж'};
const plateChip = reg => {
    const text = formatPlate(reg);
    if (String(reg ?? '').trim() === '') return '';
    const m = text.match(/^([A-ZŠĐČĆŽ]{2})-(\d{3,4}-[A-ZŠĐČĆŽ]{2})$/);
    if (!m) return `<span class="ad-plate ad-plate-plain">${esc(text)}</span>`;
    const cyr = [...m[1]].map(ch => CYR[ch] || ch).join('');
    return `<span class="ad-plate" aria-label="${esc(text)}"><span class="ad-plate-srb" aria-hidden="true">SRB</span><span class="ad-plate-body"><span>${m[1]}</span><span class="ad-plate-mid">${PLATE_GRB}<b>${cyr}</b></span><span>${m[2]}</span></span></span>`;
};

function orderToolFolder(o){return String(o.id)+'_'+String(o.created_at||o.date||'').replace(/[^a-zA-Z0-9-]/g,'_');}
function orderToolKind(o,files){return files.length?(files.some(x=>/mmf2$/i.test(String(x.name).trim()))?'flex':'foxflash'):/dijagnostik|дијагностик|pregled|преглед|prover|provjer|провер|провјер|pronalaz|pronalas|pronađ|pronadj|проналаз|проналас|пронађ|otkriv|открив|otkriven|откривен/i.test([o.description,o.complaint,o.notes].join(' '))?'otofix':'other';}
const orderToolRows=new Map();
let orderToolArchivePending=null;
function orderToolLogo(kind){
    const base='./assets/images/tool-logos/';
    if(kind==='flex')return `<span class="ad-mms-logo" title="FLEX · procena prema arhivi"><img class="ad-tool-logo ad-mms-dark" src="${base}MMS-White_logo_690x209px.webp" alt="FLEX"><img class="ad-tool-logo ad-mms-light" src="${base}MMS-Black_logo_690x209px.webp" alt="FLEX"></span>`;
    if(kind==='foxflash')return `<img class="ad-tool-logo ad-logo-dfb" src="${base}DFB.webp" alt="FoxFlash" title="FoxFlash · procena prema arhivi">`;
    if(kind==='otofix')return `<img class="ad-tool-logo ad-logo-otofix" src="${base}otofix.webp" alt="OTOFIX" title="OTOFIX · procena prema opisu">`;
    return '';
}
const orderToolCacheMemory=new Map();
let orderToolEpoch=0;
function orderToolCache(owner){
    if(!orderToolCacheMemory.has(owner)){
        let data={};try{data=JSON.parse(localStorage.getItem('ad-order-tools-v1:'+owner)||'{}')||{};}catch{}
        orderToolCacheMemory.set(owner,data);
    }return orderToolCacheMemory.get(owner);
}
function saveOrderToolCache(owner){try{localStorage.setItem('ad-order-tools-v1:'+owner,JSON.stringify(orderToolCache(owner)));}catch{}}
function invalidateOrderTool(id,owner=CloudSync.currentUser()?.uid){
    if(!owner)return;orderToolEpoch++;orderToolArchivePending=null;
    const cache=orderToolCache(owner);for(const key of Object.keys(cache))if(key.startsWith(String(id)+'_'))delete cache[key];saveOrderToolCache(owner);
}
globalThis.addEventListener?.('pit-order-tool-changed',e=>{if(e.detail)invalidateOrderTool(e.detail.id,e.detail.owner);});
function orderToolSignature(o){return JSON.stringify([o.description,o.complaint,o.notes]);}
async function fillOrderToolLogos(){
    if(pitClientModeOn())return;
    const owner=CloudSync.currentUser()?.uid;if(!owner)return;
    const epoch=orderToolEpoch,cache=orderToolCache(owner);
    const alive=()=>!pitClientModeOn()&&CloudSync.currentUser()?.uid===owner&&epoch===orderToolEpoch;
    const targets=[...document.querySelectorAll('.ad-order-tool-slot')].map(el=>({el,o:orderToolRows.get(el.dataset.folder)})).filter(x=>x.o);
    const missing=targets.filter(({el,o})=>{const hit=cache[orderToolFolder(o)];if(hit&&hit.sig===orderToolSignature(o)){el.innerHTML=orderToolLogo(hit.kind);return false;}return true;});
    if(!missing.length)return;
    try{
        if(!orderToolArchivePending||orderToolArchivePending.owner!==owner){
            const promise=CloudSync.orderFileRequest(missing[0].o,'ARCHIVE');
            const pending={owner,promise};orderToolArchivePending=pending;
            promise.finally(()=>{if(orderToolArchivePending===pending)orderToolArchivePending=null;}).catch(()=>{});
        }
        const archive=await orderToolArchivePending.promise;if(!alive())return;
        const grouped=new Map();
        if(Array.isArray(archive))for(const f of archive){if(!grouped.has(f.folder))grouped.set(f.folder,[]);grouped.get(f.folder).push(f);}
        for(const {el,o} of missing){
            if(!alive())return;
            let files=grouped.get(orderToolFolder(o))||[];
            if(archive===null){try{files=await CloudSync.orderFileRequest(o,'LIST');}catch{continue;}if(!Array.isArray(files))continue;}
            else if(!Array.isArray(archive))continue;
            if(!alive())return;
            const kind=orderToolKind(o,files);cache[orderToolFolder(o)]={sig:orderToolSignature(o),kind};
            if(el.isConnected)el.innerHTML=orderToolLogo(kind);
        }
        saveOrderToolCache(owner);
    }catch{/* Ne keširaj neuspešno učitavanje. */}
}

function ordersTable(rows, readable = true) {
    orderToolRows.clear();
    if(!pitClientModeOn())for(const o of rows)if(['done','delivered'].includes(o.status))orderToolRows.set(orderToolFolder(o),o);
    const carLink = o => o.vehicle_id ? `<button type="button" class="ad-ref-link" data-open-vehicle="${o.vehicle_id}" title="Otvori profil vozila">${esc(orderCarName(o))}</button>` : esc(orderCarName(o));
    const ownerLink = o => o.client_id ? `<button type="button" class="ad-ref-link ad-ref-client" data-open-client="${o.client_id}" title="Otvori profil klijenta">${esc(o.client_name || '—')}</button>` : esc(o.client_name || '—');
    return `<div class="tableWrap cards${readable ? ' ad-readable-orders' : ''}"><table class="ordersTbl"><thead><tr>` +
        `<th>Nalog</th><th>${readable?'Vozilo / Klijent':'Klijent / Vozilo'}</th><th>Opis</th>${pitClientModeOn()?'':'<th class="num">Potrošeno</th>'}<th class="num">Naplaćeno</th>${pitClientModeOn()?'':'<th class="num">Razlika</th>'}<th></th>` +
        `</tr></thead><tbody>${rows.map(o => `<tr class="ad-row-open st-${esc(o.status)}" data-row-view="${o.id}">` +
        `<td class="cNum"><strong>${esc(o.order_number)}</strong><small>${esc(fd(o.date))}</small>${badge(o.status)}</td>` +
        `<td class="cWho">${typeof VehicleBrandLogos !== 'undefined' ? VehicleBrandLogos.html(o.vehicle_make || orderCarName(o).split(' ')[0]) : ''}<div class="ad-who-text"><span class="ad-order-car">${carLink(o)}</span>${orderVehicleSpec(o) ? `<small class="ad-order-spec">${esc(orderVehicleSpec(o))}</small>` : ''}${plateChip(o.vehicle_registration)}<small class="ad-order-owner">${ownerLink(o)}</small></div></td>` +
        `<td class="cDesc"><div class="ad-order-description">${esc(o.description||'Bez opisa')}</div>${o.dtc_codes ? `<small class="ad-order-dtc">${esc(o.dtc_codes)}</small>` : ''}${!pitClientModeOn()&&['done','delivered'].includes(o.status)?`<span class="ad-order-tool-slot" data-folder="${esc(orderToolFolder(o))}"></span>`:''}</td>` +
        (pitClientModeOn()?'':`<td class="cSpent num" data-label="Potrošeno">${orderMoney(o.spent_amount)}</td>`) +
        `<td class="cCharged num" data-label="Naplaćeno">${orderMoney(o.charged_amount)}</td>` +
        (pitClientModeOn()?'':`<td class="cDiff num ${o.difference < 0 ? 'negativeText' : 'positiveText'}" data-label="Razlika">${orderMoney(o.difference)}</td>`) +
        `<td class="cAct"><button type="button" class="ad-order-quick" data-order-quick="${o.id}" aria-label="Akcije naloga" aria-haspopup="menu" aria-expanded="false" title="Akcije naloga">⋯</button></td>` +
        `</tr>`).join('')}</tbody></table>${rows.length ? '' : '<div class="empty">Nema radnih naloga.</div>'}</div>`;
}

let orderQuickMenu = null;
function closeOrderQuickMenu(restore=false){
    if(!orderQuickMenu)return;
    const {menu,trigger,cleanup}=orderQuickMenu;orderQuickMenu=null;
    cleanup();menu.remove();trigger.setAttribute('aria-expanded','false');
    if(restore&&trigger.isConnected)trigger.focus();
}
function openOrderQuickMenu(trigger){
    const same=orderQuickMenu?.trigger===trigger;closeOrderQuickMenu();if(same)return;
    const id=Number(trigger.dataset.orderQuick),client=pitClientModeOn();
    const menu=document.createElement('div');menu.className='ad-order-context';menu.setAttribute('role','menu');menu.setAttribute('aria-label','Akcije naloga');
    const actions=[['view','Detalji naloga'],...(!client?[['edit','Izmeni nalog'],['copy','Kopiraj nalog'],['pdf','Preuzmi PDF']]:[])];
    menu.innerHTML=actions.map(([key,label])=>`<button type="button" role="menuitem" data-action="${key}">${label}</button>`).join('');
    document.body.append(menu);trigger.setAttribute('aria-expanded','true');
    const r=trigger.getBoundingClientRect(),w=menu.offsetWidth,h=menu.offsetHeight;
    menu.style.left=Math.max(8,Math.min(r.right-w,window.innerWidth-w-8))+'px';
    menu.style.top=Math.max(8,Math.min(r.bottom+5+h<=window.innerHeight-8?r.bottom+5:r.top-h-5,window.innerHeight-h-8))+'px';
    const outside=e=>{if(!menu.contains(e.target)&&!trigger.contains(e.target))closeOrderQuickMenu();};
    const dismiss=()=>closeOrderQuickMenu();
    const keys=e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();closeOrderQuickMenu(true);}else if(e.key==='Tab'){closeOrderQuickMenu();}else if(['ArrowDown','ArrowUp','Home','End'].includes(e.key)){e.preventDefault();const items=[...menu.querySelectorAll('button')],i=items.indexOf(document.activeElement);items[e.key==='Home'?0:e.key==='End'?items.length-1:(i+(e.key==='ArrowDown'?1:-1)+items.length)%items.length].focus();}};
    document.addEventListener('pointerdown',outside,true);document.addEventListener('keydown',keys,true);window.addEventListener('resize',dismiss);window.addEventListener('scroll',dismiss,true);
    orderQuickMenu={menu,trigger,cleanup:()=>{document.removeEventListener('pointerdown',outside,true);document.removeEventListener('keydown',keys,true);window.removeEventListener('resize',dismiss);window.removeEventListener('scroll',dismiss,true);}};
    menu.querySelectorAll('button').forEach(b=>b.onclick=async()=>{const action=b.dataset.action;closeOrderQuickMenu();if(action!=='view'&&pitClientModeOn())return;if(action==='pdf'){try{const o=await api('/orders/'+id);if(!pitClientModeOn())orderPdfOptions(o,id);}catch(e){toast(e.message);}return;}await viewOrder(id);if(action!=='view'&&!pitClientModeOn())document.getElementById(({edit:'editOrder',copy:'copyOrder'})[action])?.click();});
    menu.querySelector('button')?.focus({preventScroll:true});
}

let motionOrderId = null;
function wireOrderViews() {
    void fillOrderToolLogos();
    if (motionOrderId !== null) {
        const row = [...document.querySelectorAll('.ordersTbl [data-row-view]')].find(b => b.dataset.rowView === String(motionOrderId));
        if (row) { row.classList.add('ad-order-changed'); motionOrderId = null; }
    }
    document.querySelectorAll('[data-view]').forEach(b => b.onclick = e => { e.stopPropagation(); viewOrder(+b.dataset.view); });
    closeOrderQuickMenu();
    document.querySelectorAll('[data-order-quick]').forEach(b=>b.onclick=e=>{e.stopPropagation();openOrderQuickMenu(b);});
    document.querySelectorAll('[data-open-vehicle]').forEach(b => b.onclick = e => { e.stopPropagation(); Workspace31.vehicleProfile(b.dataset.openVehicle); });
    document.querySelectorAll('[data-open-client]').forEach(b => b.onclick = e => { e.stopPropagation(); Workspace31.clientProfile(b.dataset.openClient); });
    document.querySelectorAll('tr[data-row-view]').forEach(tr => tr.onclick = e => {
        if (e.target.closest('a, button, input, select, textarea, summary') || window.getSelection?.().toString()) return;
        viewOrder(+tr.dataset.rowView);
    });

}

const DASH_SHORTCUT_DEFAULT = ['appointments','orders','vehicles','clients','vehicle-search','ecu-search'];
const DASH_SHORTCUT_KEY = 'pitDashShortcuts';
function dashShortcutOptions(){
    return navItems.filter(([id])=>id!=='dashboard' && pitPageAllowed(id));
}
function dashShortcutSelection(){
    try { const saved=JSON.parse(localStorage.getItem(DASH_SHORTCUT_KEY)); if(Array.isArray(saved)) return [...new Set(saved)].filter(id=>navItems.some(x=>x[0]===id)&&id!=='dashboard'); } catch {}
    return [...DASH_SHORTCUT_DEFAULT];
}
function renderDashShortcuts(){
    const grid=$('#dashShortcutGrid'); if(!grid)return;
    const options=dashShortcutOptions(), descriptions={orders:'Pregled evidencije','vehicle-search':'Katalog vozila','ecu-search':'ECU katalog',performance:'Katalog performansi',fuel:'Evidencija točenja'};
    const selected=dashShortcutSelection().map(id=>options.find(x=>x[0]===id)).filter(Boolean);
    grid.innerHTML=selected.map(([id,icon,title])=>`<button type="button" class="dashShortcut" data-shortcut="${id}">${icon}<span><strong>${esc(title)}</strong><small>${esc(descriptions[id]||'Otvori karticu')}</small></span></button>`).join('') || '<p class="subtle">Nema izabranih prečica. Dodajte ih u podešavanjima.</p>';
    grid.querySelectorAll('[data-shortcut]').forEach(button=>button.onclick=()=>navigate(button.dataset.shortcut));
}
function openDashShortcutSettings(){
    const options=dashShortcutOptions(), selected=dashShortcutSelection(), ordered=[...selected.map(id=>options.find(x=>x[0]===id)).filter(Boolean),...options.filter(([id])=>!selected.includes(id))];
    const d=pitDialog('Podesi prečice',`<form class="dashShortcutForm"><p class="subtle">Izaberite kartice koje želite na početnom ekranu. Možete prikazati bilo koji broj, uključujući nijednu.</p><p class="subtle" data-count aria-live="polite"></p><div class="dashShortcutOptions">${ordered.map(([id,icon,title])=>`<label class="pitDashChoice"><span class="dashShortcutOptionLabel">${icon}<strong>${esc(title)}</strong></span><input type="checkbox" role="switch" value="${id}" ${selected.includes(id)?'checked':''}><span class="pitSwitch" aria-hidden="true"></span></label>`).join('')}</div><div class="formActions"><button type="button" class="secondary" data-default>Podrazumevano</button><button type="submit" class="primary">Sačuvaj prečice</button></div></form>`);
    const form=d.querySelector('form'), inputs=[...form.querySelectorAll('input')];
    const count=()=>form.querySelector('[data-count]').textContent=`Izabrano: ${inputs.filter(x=>x.checked).length} / ${inputs.length}`;
    form.addEventListener('change',count);count();
    form.querySelector('[data-default]').onclick=()=>{inputs.forEach(x=>x.checked=DASH_SHORTCUT_DEFAULT.includes(x.value));count();};
    form.onsubmit=e=>{e.preventDefault();try{const allowed=options.map(x=>x[0]);const hidden=selected.filter(id=>!allowed.includes(id));localStorage.setItem(DASH_SHORTCUT_KEY,JSON.stringify([...inputs.filter(x=>x.checked).map(x=>x.value),...hidden]));renderDashShortcuts();d.close();toast('Prečice su sačuvane.','success');}catch{toast('Podešavanje nije moglo da se sačuva.');}};
}

let dashFinancePeriod = 'today';
function dashChartMarkup(data, range, period) {
    const yearly=period==='year', buckets=new Map();
    const label=yearly?range.from.slice(0,4):new Intl.DateTimeFormat('sr-Latn-RS',{month:'long',year:'numeric'}).format(new Date(range.from+'T12:00:00'));
    if(data.length){
        const cursor=new Date(range.from+'T12:00:00');
        while(cursor<=new Date(range.to+'T12:00:00')){
            const key=yearly?`${cursor.getFullYear()}-${String(cursor.getMonth()+1).padStart(2,'0')}-01`:`${cursor.getFullYear()}-${String(cursor.getMonth()+1).padStart(2,'0')}-${String(cursor.getDate()).padStart(2,'0')}`;
            buckets.set(key,{date:key,charged:0,spent:0});
            if(yearly)cursor.setMonth(cursor.getMonth()+1);else cursor.setDate(cursor.getDate()+1);
        }
        for(const row of data){const key=yearly?row.date.slice(0,7)+'-01':row.date;const bucket=buckets.get(key);if(bucket){bucket.charged+=Number(row.charged)||0;bucket.spent+=Number(row.spent)||0;}}
    }
    return `<h3>Finansijsko kretanje – ${esc(label)}</h3>${chart([...buckets.values()],range,true,yearly)}`;
}

function dashFinanceMarkup(totals, range, period) {
    const diff = totals.difference ?? (totals.charged - totals.spent);
    const privateMode = pitClientModeOn();
    return `<div class="dashFinanceHead"><div><h3>Pregled poslovanja</h3><small>${esc(fd(range.from))}${range.from===range.to?'':' – '+esc(fd(range.to))}</small></div><button type="button" class="heroBtn" id="refreshDash" aria-label="Osveži" title="Osveži">↻</button></div>` +
        `<div class="dashFinancePeriods" role="group" aria-label="Period pregleda">${[['today','Danas'],['month','Mesec'],['year','Godina']].map(([id,label])=>`<button type="button" data-dash-period="${id}" aria-pressed="${period===id}">${label}</button>`).join('')}</div>` +
        `<div class="dashFinanceIncome"><span>Naplaćeno</span><strong>${esc(fmt(totals.charged))}</strong></div>` +
        `<div class="dashFinanceMetrics ${privateMode?'single':''}"><button type="button" data-dash-orders><span>Radni nalozi ↗</span><strong>${esc(String(totals.count))}</strong></button>${privateMode?'':`<button type="button" data-dash-stats><span>Troškovi ↗</span><strong class="dashExpense">${esc(fmt(totals.spent))}</strong></button><button type="button" data-dash-stats><span>Razlika ↗</span><strong class="${diff<0?'dashExpense':diff>0?'dashProfit':''}">${esc(fmt(diff))}</strong></button>`}</div>` +
        (privateMode?'':'<button type="button" class="heroNew" id="dashboardNew">+ Novi radni nalog</button>');
}
async function dashboard() {
    if(!pitClientModeOn()) await PrivateCache.ensureFirst('tools');
    ToolsTracker.refreshBadge();
    let d = today(), month = d.slice(0, 7) + '-01';
    let [day, mon, active] = await Promise.all([
        api('/stats?from=' + d + '&to=' + d),
        api('/stats?from=' + month + '&to=' + d),
        api('/orders?status=active')
    ]);
    const financeRange = periodRange(dashFinancePeriod);
    const finance = dashFinancePeriod==='today'?day:dashFinancePeriod==='month'?mon:await api('/stats?from='+financeRange.from+'&to='+financeRange.to);

    const stages = ['received','in_progress','waiting'];
    const stageCounts = stages.map(status => active.filter(o => o.status === status).length);
    $('#content').innerHTML =
        `<div class="dashIntro"><div><p><span class="mc-brand-word">Motor<span class="mc-brand-core">Core</span>OS</span> / Radionica</p><h2>Radionica danas</h2><p>${esc(fd(d))} · ${active.length} ${srCount(active.length,'otvoren nalog','otvorena naloga','otvorenih naloga')}</p></div></div>` +
        `<section class="pitWorkflow" aria-label="Status radionice"><div class="pitWorkflowHead"><div><span class="pitEyebrow">RADIONICA / PREGLED</span><h3>Tok radnih naloga</h3></div><button class="secondary" data-workflow="active">Svi otvoreni · ${active.length} <span aria-hidden="true">›</span></button></div><div class="pitStageGrid">${stages.map((status,i)=>`<button class="pitStage pitStage${i}" data-workflow="${status}"><span class="pitStageDot" aria-hidden="true"></span><span class="pitStageLabel">${STATUS[status][0]}</span><strong>${stageCounts[i]}</strong><span class="pitStageArrow" aria-hidden="true">›</span></button>`).join('')}</div></section>` +
        `<section class="hero">` +
        `<div class="heroMain dashFinance">${dashFinanceMarkup(finance.totals,financeRange,dashFinancePeriod)}</div>` +
        `<div class="panel heroChart">${dashChartMarkup(dashFinancePeriod==='year'?finance.trend:mon.trend,dashFinancePeriod==='year'?financeRange:{from:month,to:d},dashFinancePeriod)}</div>` +
        `</section>` +
        `<div class="kpis">` +
        statCard('Naplaćeno ovog meseca', fmt(mon.totals.charged), 'accent') +
        (pitClientModeOn()?'':statCard('Potrošeno ovog meseca', fmt(mon.totals.spent), 'negative')) +
        (pitClientModeOn()?'':statCard('Razlika ovog meseca', fmt(mon.totals.difference), mon.totals.difference < 0 ? 'negative' : 'positive', 'Naplaćeno − potrošeno')) +
        statCard('Vozila', mon.vehicles, '', 'u evidenciji') +
        statCard('Klijenata', mon.clients, '', 'u evidenciji') +
        `</div>` +
        `<section class="dashShortcutSection"><div class="dashShortcutHead"><h3>Brze prečice</h3><button type="button" class="secondary" id="dashShortcutSettings">Podesi prečice</button></div><div class="dashShortcutGrid" id="dashShortcutGrid"></div></section>` +
        (pitClientModeOn()?'':ToolsTracker.dashboardCard()) +
        PitWorkshop.dashboardCard(active) + PitWorkshop.dashboardCalendar() +
        (active.length ? `<section class="panel mc-dash-orders"><h3>Nalozi u toku (${active.length})</h3>${ordersTable(active.slice(0, 10))}</section>` : '') +
        `<section class="panel mc-dash-orders"><h3>Poslednji radni nalozi</h3>${ordersTable(mon.recent)}</section>`;

    bindFinanceCharts($('#content'));
    renderDashShortcuts();
    $('#dashShortcutSettings').onclick = openDashShortcutSettings;
    $('#content').querySelectorAll('[data-workflow]').forEach(button => button.onclick = () => navigate('orders', false, false, {status:button.dataset.workflow}));
    const dashTools = $('#dashTools');
    if (dashTools) dashTools.onclick = () => navigate('tools');
    const financeBox = $('#content .dashFinance');
    function bindDashFinance(range) {
        financeBox.querySelectorAll('[data-dash-period]').forEach(button=>button.onclick=async()=>{
            const period=button.dataset.dashPeriod;
            if(period===dashFinancePeriod)return;
            const nextRange=periodRange(period);
            const controls=financeBox.querySelectorAll('button'); controls.forEach(b=>b.disabled=true);
            try {
                const result=await api('/stats?from='+nextRange.from+'&to='+nextRange.to);
                const chartRange=period==='year'?nextRange:periodRange('month');
                const chartResult=period==='today'?await api('/stats?from='+chartRange.from+'&to='+chartRange.to):result;
                if(!financeBox.isConnected||state.page!=='dashboard')return;
                dashFinancePeriod=period;
                financeBox.innerHTML=dashFinanceMarkup(result.totals,nextRange,period);
                const chartBox=financeBox.parentElement.querySelector('.heroChart');
                chartBox.innerHTML=dashChartMarkup(chartResult.trend,chartRange,period);
                bindFinanceCharts(chartBox);
                bindDashFinance(nextRange);
            } catch(e){if(financeBox.isConnected)toast(e.message);} finally {controls.forEach(b=>b.disabled=false);}
        });
        financeBox.querySelector('[data-dash-orders]').onclick=()=>navigate('orders',false,false,range);
        financeBox.querySelectorAll('[data-dash-stats]').forEach(b=>b.onclick=()=>{
            statsPreferenceOwner='autodesk.stats.period.'+(CloudSync.currentUser()?.uid||'local');
            state.period=dashFinancePeriod; state.statsCustomRange=null; state.statsMonth='';
            navigate('stats');
        });
        financeBox.querySelector('#refreshDash').onclick=async()=>{try{await LocalAPI.refresh();if(!pitClientModeOn())await PrivateCache.sync('tools');}catch(e){toast(e.message);}syncStatus();await refresh();};
        const newButton=financeBox.querySelector('#dashboardNew');if(newButton)newButton.onclick=()=>orderForm();
    }
    bindDashFinance(financeRange);
    wireOrderViews();
    setupPitDashboard();
    PitWorkshop.bindDashboard();
}

const tableColumns = {
    clients: ['Ime i prezime', 'Telefon', 'Email', ''],
    vehicles: ['Vozilo', 'Klijent', 'Registracija', 'VIN', 'Km', ''],
    services: ['Usluga', 'Cena', '']
};

// Način prikaza lista (nalozi, vozila, klijenti): kartice (podrazumevano) ili tabela. Pamti se na uređaju.
const LIST_VIEW_KEY = 'adListView';
function currentListView() {
    return 'cards';
}
function setListView(mode) {
    try { localStorage.setItem(LIST_VIEW_KEY, mode); } catch {}
    document.documentElement.classList.toggle('ad-cards', mode === 'cards');
}
function syncOrderMobileView(){document.documentElement.classList.toggle('ad-cards',currentListView()==='cards'||(state.page==='orders'&&matchMedia('(max-width:760px), (hover: none) and (pointer: coarse) and (max-width: 1000px)').matches));}
if(typeof window!=='undefined'&&window.matchMedia) window.matchMedia('(max-width:760px), (hover: none) and (pointer: coarse) and (max-width: 1000px)').addEventListener('change',syncOrderMobileView);
document.documentElement.classList.toggle('ad-cards', currentListView() === 'cards');

const hasEntityValue = v => v != null && String(v).trim() !== "";

// VIN mora imati tačno 17 slova/cifara. Prazan VIN nije greška (nije obavezan), ali upisan a neispravan jeste.
const VIN_MSG = 'VIN mora imati tačno 17 karaktera (slova i cifre).';
const vinClean = v => String(v ?? '').replace(/[\s-]+/g, '').toUpperCase();
const vinInvalid = v => hasEntityValue(v) && !/^[A-Z0-9]{17}$/.test(vinClean(v));
const vinCell = v => hasEntityValue(v)
    ? (vinInvalid(v) ? `<span class="vin-invalid" title="${esc(VIN_MSG)} Upisano: ${String(vinClean(v)).length}.">${esc(v)}</span>` : esc(v))
    : '';

function entityColumns(type, rows) {
    return tableColumns[type].map((_, i) => i).filter(i => {
        if (type === "clients" && pitClientModeOn() && (i === 1 || i === 2)) return false;
        const field = type === "vehicles" ? ({2: "registration", 3: "vin", 4: "mileage"})[i] : null;
        return !field || rows.some(x => hasEntityValue(x[field]));
    });
}

const clientCardIcon = name => `<svg aria-hidden="true" viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${({phone:'<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7l.5 3a2 2 0 0 1-.6 2.1L7.7 10a16 16 0 0 0 6.3 6.3l1.2-1.3a2 2 0 0 1 2.1-.6l3 .5a2 2 0 0 1 1.7 2z"/>',mail:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',car:'<path d="m5 11 2-6h10l2 6M3 18v2m18-2v2M3 11h18v7H3zM7 15h1m8 0h1"/>',order:'<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6m-6 4h6m-6 4h4"/>',trash:'<path d="M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7"/>',user:'<circle cx="12" cy="8" r="3"/><path d="M5 21v-2a7 7 0 0 1 14 0v2"/>'})[name] || ''}</svg>`;
function clientCounts(vehicles, orders) {
    const counts = new Map();
    for (const [rows, key] of [[vehicles, 'vehicles'], [orders, 'orders']]) for (const row of rows) {
        const id = String(row.client_id), count = counts.get(id) || {vehicles:0, orders:0};
        count[key]++; counts.set(id, count);
    }
    return counts;
}
function clientCardName(x, counts) {
    const initials = String(x.name || '').trim().split(/\s+/).filter(Boolean).slice(0,2).map(w=>Array.from(w)[0]).join('').toUpperCase() || '?';
    const n = counts?.get(String(x.id)) || {vehicles:0,orders:0};
    return `<span class="ad-client-table-name">${esc(x.name)}</span><div class="ad-client-card-content"><div class="ad-client-heading"><span class="ad-client-avatar">${esc(initials)}</span><div><strong>${esc(x.name)}</strong><small>Klijent</small></div></div>${pitClientModeOn()?'':`<div class="ad-client-contacts"><div>${clientCardIcon('phone')}<span>${x.phone?telLink(x.phone):'<span class="ad-client-missing">Nije unet telefon</span>'}</span></div><div>${clientCardIcon('mail')}<span>${x.email?esc(x.email):'<span class="ad-client-missing">Nije unet email</span>'}</span></div></div>`}<div class="ad-client-counts"><div>${clientCardIcon('car')}<span>Vozila<strong>${counts?n.vehicles:'—'}</strong></span></div><div>${clientCardIcon('order')}<span>Radni nalozi<strong>${counts?n.orders:'—'}</strong></span></div></div></div>`;
}
function entityRows(type, rows, columns = entityColumns(type, rows), counts = null) {
    const cols = tableColumns[type];
    const actionButton = (label, dataset, variant = 'secondary') => `<button class="${variant}" ${dataset}>${label}</button>`;
    return rows.map(x => {
        let vals = type === 'clients' ? [clientCardName(x, counts), x.phone ? telLink(x.phone) : '', esc(x.email)] :
                   type === 'vehicles' ? [`<span class="ad-vehicle-label">${VehicleBrandLogos.html(x.make)}<span>${esc([x.make, x.model].filter(Boolean).join(' '))}${(spec => spec ? `<small class="ad-vehicle-spec">${esc(spec)}</small>` : '')([x.engine, PowerUnits.format(x.power)].map(v => String(v ?? '').trim()).filter(Boolean).join(' · '))}</span></span>`, (cn => cn ? `<button type="button" class="ad-ref-link ad-ref-client" data-open-client="${x.client_id}" title="Otvori profil klijenta">${esc(cn)}</button>` : '')(state.clients.find(c => c.id === x.client_id)?.name || ''), plateChip(x.registration), vinCell(x.vin), hasEntityValue(x.mileage) ? `${nf(x.mileage)} km` : ''] :
                   [esc(x.name), esc(fmt(x.price_amount))];

        let actions = '';
        if (!pitClientModeOn()) {
            if (type === 'vehicles') {
                actions = `<div class="ad-entity-actions">${actionButton('Profil vozila', `type="button" data-history="${x.id}"`, 'secondary')}${actionButton(clientCardIcon('trash'), `type="button" data-delete="${x.id}" aria-label="Obriši vozilo" title="Obriši vozilo"`, 'danger')}</div>`;
            } else if (type === 'clients') {
                actions = `<div class="ad-entity-actions">${actionButton(`${clientCardIcon('user')}<span>Profil klijenta</span>`, `type="button" data-history="${x.id}"`, 'secondary')}${actionButton(`${clientCardIcon('trash')}<span>Obriši</span>`, `type="button" data-delete="${x.id}" aria-label="Obriši klijenta" title="Obriši klijenta"`, 'danger')}</div>`;
            } else {
                actions = `<div class="ad-entity-actions">${actionButton('Izmeni', `type="button" data-edit="${x.id}"`, 'secondary')}${actionButton('Obriši', `type="button" data-delete="${x.id}"`, 'danger')}</div>`;
            }
        } else if (type === 'clients' || type === 'vehicles') {
            actions = `<div class="ad-entity-actions">${actionButton(type === 'vehicles' ? 'Profil vozila' : 'Profil klijenta', `type="button" data-history="${x.id}"`, 'secondary')}</div>`;
        }

        return `<tr${type !== 'services' ? ` class="ad-row-open" data-row-history="${x.id}"` : ''}>${vals.map((v, i) => columns.includes(i) ? `<td${i === 0 ? ' class="cMain"' : !hasEntityValue(v) ? ' class="cEmpty"' : ''} data-label="${cols[i]}">${hasEntityValue(v) ? v : ''}</td>` : '').join('')}<td class="cAct">${actions}</td></tr>`;
    }).join('');
}

function orderFilterChoices(vehicles, orders, filters) {
    const same = (a,b) => String(a) === String(b);
    const cars = vehicles.filter(v => !filters.client_id || same(v.client_id, filters.client_id));
    const vehicleId = cars.some(v => same(v.id, filters.vehicle_id)) ? String(filters.vehicle_id) : '';
    const statuses = new Set(orders.filter(o =>
        (!filters.client_id || same(o.client_id, filters.client_id)) &&
        (!vehicleId || same(o.vehicle_id, vehicleId)) &&
        (!filters.from || o.date >= filters.from) && (!filters.to || o.date <= filters.to)
    ).map(o => o.status));
    const choices = Object.entries(STATUS).filter(([k]) => statuses.has(k)).map(([k,[label]]) => [k,label]);
    if (choices.some(([k]) => k !== 'done')) choices.unshift(['active','Nalozi u toku']);
    return {cars, vehicleId, choices, status: choices.some(([k]) => k === filters.status) ? filters.status : ''};
}

async function listPage(type, params = {}) {
    let isOrder = type === 'orders',
        name = type === 'clients' ? 'klijenta' : type === 'vehicles' ? 'vozilo' : type === 'services' ? 'uslugu' : 'radni nalog';
    
    let url = '/' + type, query = new URLSearchParams();
    for (let [k, v] of Object.entries(params)) if (v && k !== 'search') query.set(k, v);
    
    const qs = query.toString();
    const allOrders = isOrder ? await api('/orders') : null;
    let rows = isOrder && !qs ? allOrders : await api(url + (qs ? '?' + qs : ''));
    // Godina dokumenta ima prednost nad rednim brojem.
    if (type === 'vehicles') rows = sortVehiclesByInsertion(rows).reverse();
    if (isOrder) rows = rows.slice().sort(compareDocumentNumbers);
    let counts = null;
    if (type === 'clients') {
        try { const [vehicles, orders] = await Promise.all([api('/vehicles'), api('/orders')]); counts = clientCounts(vehicles, orders); }
        catch (e) { console.warn('Broj vozila i naloga nije dostupan', e); }
    }
    if (type === 'clients' && counts) {
        rows = rows.slice().sort((a, b) =>
            (counts.get(String(b.id))?.vehicles || 0) - (counts.get(String(a.id))?.vehicles || 0) ||
            String(a.name || '').localeCompare(String(b.name || ''), 'sr-Latn')
        );
    }
    state[type] = rows;
    if (isOrder) state.ordersParams = params;

    let filtersOpen = false; try { filtersOpen = localStorage.getItem('autodesk.orders.filters.open') === '1'; } catch {}
    const activeFilterCount = isOrder ? ['from','to','client_id','vehicle_id','status'].filter(k => Boolean(params[k])).length : 0;
    const hasActiveFilters = activeFilterCount > 0;
    
    let clientsOptions = state.clients.map(c => `<option value="${c.id}" ${String(params.client_id) === String(c.id) ? 'selected' : ''}>${esc(c.name)}</option>`).join('');
    let vehiclesOptions = state.vehicles.map(v => `<option value="${v.id}" ${String(params.vehicle_id) === String(v.id) ? 'selected' : ''}>${esc(formatVehicle(v))}</option>`).join('');

    let filtersHtml = isOrder ? `
        <div class="panel" id="filtersPanel" style="display: ${hasActiveFilters || filtersOpen ? 'block' : 'none'}; margin-bottom: 16px;">
            <div class="ad-filter-heading"><strong>Filteri radnih naloga</strong><small>${activeFilterCount ? `Aktivni filteri: ${activeFilterCount}` : 'Suzi prikaz prema datumu, klijentu, vozilu ili statusu'}</small></div>
            <div class="filters ad-order-filters">
                <div class="ad-filter-field"><label for="orderFrom">Od datuma</label><input type="date" id="orderFrom" value="${esc(params.from || '')}"></div>
                <div class="ad-filter-field"><label for="orderTo">Do datuma</label><input type="date" id="orderTo" value="${esc(params.to || '')}"></div>
                <div class="ad-filter-field"><label for="orderClient">Klijent</label><select id="orderClient"><option value="">Svi klijenti</option>${clientsOptions}</select></div>
                <div class="ad-filter-field"><label for="orderVehicle">Vozilo</label><select id="orderVehicle"><option value="">Sva vozila</option>${vehiclesOptions}</select></div>
                <div class="ad-filter-field"><label for="orderStatus">Status</label><select id="orderStatus"><option value="">Svi statusi</option><option value="active" ${params.status === 'active' ? 'selected' : ''}>Nalozi u toku</option>${Object.entries(STATUS).map(([k, [l]]) => `<option value="${k}" ${params.status === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
                <div class="ad-filter-actions"><button class="primary" id="filterOrders">Filtriraj</button><button class="ghost" id="resetOrders">Poništi</button></div>
            </div>
        </div>` : '';

    let searchValue = params.search || '';
    const viewToggleAllowed = false;
    const listView = currentListView();
    if(isOrder)syncOrderMobileView();

    let contentHtml = `
        <div class="toolbar ${isOrder?'ad-order-toolbar':type==='services'?'ad-price-toolbar':''}">
            <div class="search-wrapper">
                <input class="search" id="searchInput" placeholder="Pretraži ${isOrder ? 'naloge, klijente, vozila, kodove grešaka' : type==='services'?'usluge':''}…" value="${esc(searchValue)}">
            </div>
            <div class="${isOrder?'ad-order-primary':''}" style="display:flex; gap:8px;">
                ${isOrder ? `<label class="ad-order-currency">Valuta prikaza <select id="orderListCurrency">${currencyOptions()}</select></label><button class="secondary" id="toggleFiltersBtn" aria-controls="filtersPanel" aria-expanded="${Boolean(hasActiveFilters || filtersOpen)}"><svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 7h16M4 17h16M8 4v6m8 4v6"/></svg> Filteri ${activeFilterCount ? `<span class="ad-filter-count">${activeFilterCount}</span>` : ''}</button>` : ''}
                ${pitClientModeOn()?'':`<button class="primary" id="addEntity">+ Dodaj ${name}</button>`}
            </div>
        </div>
        ${isOrder&&!pitClientModeOn()?`<div class="ad-order-more"><button type="button" class="secondary ad-order-more-toggle" id="orderMoreToggle" aria-expanded="false" aria-controls="orderMoreActions">Više opcija <span class="ad-more-chevron" aria-hidden="true"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m6 9 6 6 6-6"/></svg></span></button><div class="toolbar pit5-actions ad-order-extra" id="orderMoreActions"><button class="secondary" id="pit5ArchiveToggle" hidden>Prikaži arhivirane</button><button class="secondary" data-workspace="payments">Plaćanja i dugovanja</button><button class="secondary" data-workspace="activity">Aktivnosti</button><button class="secondary" data-workspace="archive">Arhiva</button><button class="secondary" data-workspace="quotes">Predračuni</button></div></div>`:''}
        ${!pitClientModeOn() && type==='services' ? `<div class="toolbar ad-price-tools"><button class="secondary" data-workspace="templates">Šabloni i omiljene usluge</button></div>`:''}
        ${filtersHtml}
        ${viewToggleAllowed?`<div class="ad31-view-toggle toolbar ${isOrder?'ad-order-view-toggle':''}" role="group" aria-label="Način prikaza"><button type="button" class="secondary" id="adViewTable" aria-pressed="${listView==='table'}">Tabela</button><button type="button" class="secondary" id="adViewCards" aria-pressed="${listView==='cards'}">Kartice</button></div>`:''}
        <section class="panel ${type==='services'?'ad-price-panel':''}" id="tableContainer">
            <!-- Dinamički prikaz tabele u realnom vremenu -->
        </section>
    `;

    if (isOrder) prepareContentMotion('orders', true);
    $('#content').innerHTML = contentHtml;
    $('#content').querySelectorAll('[data-workspace]').forEach(b=>b.onclick=()=>navigate(b.dataset.workspace));
    if (isOrder && !pitClientModeOn()) {
        const moreToggle=$('#orderMoreToggle');
        moreToggle.onclick=()=>moreToggle.setAttribute('aria-expanded',String(moreToggle.getAttribute('aria-expanded')!=='true'));
        const primary=$('.ad-order-primary'), extra=$('#orderMoreActions'), archive=$('#pit5ArchiveToggle');
        if(!matchMedia('(max-width:760px)').matches){primary.insertBefore(archive,$('#addEntity'));}
        const mobileLayout=matchMedia('(max-width:760px)');
        const adjust=()=>{if(!moreToggle.isConnected){mobileLayout.removeEventListener('change',adjust);return;}if(mobileLayout.matches){extra.prepend(archive);}else{primary.insertBefore(archive,$('#addEntity'));}};
        mobileLayout.addEventListener('change',adjust);

    }

    let shown = 100, currentQ = searchValue, includeArchived=!!(params.client_id||params.vehicle_id);
    // Tekst za pretragu se sastavlja jednom po redu (ne pri svakom slovu).
    const clientNames = type === 'vehicles' ? new Map(state.clients.map(c => [c.id, c.name || ''])) : null;
    const haystacks = new Map();
    const haystackOf = item => {
        let h = haystacks.get(item);
        if (h === undefined) {
            const parts = isOrder ? [item.order_number, item.client_name, item.vehicle_name, item.description, pitClientModeOn()?'':item.notes, item.complaint, item.dtc_codes]
                : type === 'clients' ? (pitClientModeOn() ? [item.name] : [item.name, item.phone, item.email])
                : type === 'vehicles' ? [item.make, item.model, item.registration, item.vin, item.engine, item.power, clientNames.get(item.client_id)]
                : type === 'services' ? [item.name] : null;
            h = parts ? parts.map(v => v ? String(v).toLowerCase() : '').join('\u0001') : null;
            haystacks.set(item, h);
        }
        return h;
    };
    const serviceGlyph = name => {
        const n = String(name || '').toLowerCase();
        if (/dijagn|diagn/.test(n)) return '<rect x="3" y="4" width="18" height="14" rx="3"/><path d="M6 11h3l2-4 3 8 2-4h2M9 21h6"/>';
        if (/stage/.test(n)) return '<path d="M4 18a9 9 0 1 1 16 0M12 13l5-5M7 18h10"/><circle cx="12" cy="13" r="1"/>';
        if (/unlock/.test(n)) return '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8-1M12 14v3"/>';
        if (/md1|glitch/.test(n)) return '<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 2v4m6-4v4M9 18v4m6-4v4M2 9h4m-4 6h4m12-6h4m-4 6h4M13 9l-3 4h4l-3 3"/>';
        if (/adblue/.test(n) && !/dpf|egr/.test(n)) return '<path d="M12 3C9 8 5 12 5 16a7 7 0 0 0 14 0c0-4-4-8-7-13zM9 17a3 3 0 0 0 3 3"/>';
        if (/dpf|egr/.test(n)) return '<rect x="5" y="7" width="14" height="10" rx="2"/><path d="M2 12h3m14 0h3M9 10v4m3-4v4m3-4v4"/>';
        return '<path d="M14.7 6.3a5 5 0 0 0-6.4 6.4L3 18l3 3 5.3-5.3a5 5 0 0 0 6.4-6.4l-3 3-3-3z"/>';
    };
    const serviceCards = items => `<div class="ad-service-grid">${items.map(x => `<article class="ad-service-card"><div class="ad-service-heading"><span class="ad-service-icon"><svg aria-hidden="true" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${serviceGlyph(x.name)}</svg></span><h4>${esc(x.name)}</h4></div><div class="ad-service-price"><strong>${esc(fmt(x.price_amount).replace(/\s+\S+$/, ""))}</strong><span>${esc(state.currency)}</span></div>${pitClientModeOn()?'':`<div class="ad-service-actions"><button type="button" class="secondary" data-edit="${esc(x.id)}"><svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="m15 5 4 4M4 20l4-1 12-12-4-4L4 15z"/></svg> Izmeni</button><button type="button" class="danger" data-delete="${esc(x.id)}" aria-label="Obriši uslugu" title="Obriši uslugu">${clientCardIcon('trash')}</button></div>`}</article>`).join('')}</div>${items.length?'':'<div class="empty">Nema unetih podataka.</div>'}`;
    const renderTable = (searchQuery, reset = true) => {
        if (reset) shown = 100;
        currentQ = searchQuery;
        let q = searchQuery.toLowerCase().trim();
        let filtered = rows;

        if (q) filtered = rows.filter(item => { const h = haystackOf(item); return h === null || h.includes(q); });

        if(isOrder&&params.status) filtered=filtered.filter(o=>params.status==='active'?o.status!=='done':o.status===params.status);
        if(isOrder&&!pitClientModeOn()&&!includeArchived) filtered=filtered.filter(o=>!PitWorkshop.isArchived(o.id));
        if (type === 'services') filtered = [...filtered].sort((a,b) => (Number(a.price_amount)||0) - (Number(b.price_amount)||0) || String(a.name||'').localeCompare(String(b.name||''), 'sr'));
        const visible = filtered.slice(0, shown);
        const columns = isOrder ? [] : entityColumns(type, filtered);
        $('#tableContainer').innerHTML = (type==='services' ? `<div class="ad-price-head"><h3>Cenovnik usluga</h3><span class="subtle">${filtered.length} / ${rows.length}</span></div>` : '') + (isOrder ?
            ordersTable(visible, true) : type === 'services' ? serviceCards(visible) :
            `<div class="tableWrap cards"><table class="entTbl ent-${type}"><thead><tr>${columns.map(i => `<th>${tableColumns[type][i]}</th>`).join('')}</tr></thead><tbody>${entityRows(type, visible, columns, counts)}</tbody></table>${filtered.length ? '' : '<div class="empty">Nema unetih podataka.</div>'}</div>`) +
            (filtered.length > shown ? `<div class="loadMore"><button class="secondary" id="showMore">Prikaži još (${filtered.length - shown})</button></div>` : '');
        const more = $('#showMore');
        if (more) more.onclick = () => { shown += 100; renderTable(currentQ, false); };

        if (isOrder) {
            wireOrderViews();
        } else {
            document.querySelectorAll('[data-edit]').forEach(b => b.onclick = () => entityForm(type, rows.find(x => x.id === +b.dataset.edit)));
            document.querySelectorAll('[data-delete]').forEach(b => b.onclick = () => removeEntity(type, +b.dataset.delete));
            const openProfile = id => { if(type==='vehicles') Workspace31.vehicleProfile(id); else Workspace31.clientProfile(id); };
            document.querySelectorAll('[data-history]').forEach(b => b.onclick = e => { e.stopPropagation(); openProfile(b.dataset.history); });
            document.querySelectorAll('[data-open-client]').forEach(b => b.onclick = e => { e.stopPropagation(); Workspace31.clientProfile(b.dataset.openClient); });
            document.querySelectorAll('tr[data-row-history]').forEach(tr => tr.onclick = e => {
                if (e.target.closest('a, button, input, select, textarea') || window.getSelection?.().toString()) return;
                openProfile(tr.dataset.rowHistory);
            });
        }
    };

    if (viewToggleAllowed) for (const [btnId, mode] of [['adViewTable', 'table'], ['adViewCards', 'cards']]) $('#' + btnId).onclick = () => {
        setListView(mode);
        $('#adViewTable').setAttribute('aria-pressed', String(mode === 'table'));
        $('#adViewCards').setAttribute('aria-pressed', String(mode === 'cards'));
    };
    renderTable(searchValue);
    if(isOrder) $('#orderListCurrency').onchange=e=>{setDisplayCurrency(e.target.value);renderTable(currentQ,false);};
    if(isOrder&&!pitClientModeOn()){
      const toggle=$('#pit5ArchiveToggle');
      const updateArchive=()=>{if(!toggle?.isConnected||pitClientModeOn())return;toggle.hidden=!(PitWorkshop.cached()?.archived.length);toggle.textContent=includeArchived?'Sakrij arhivirane':'Prikaži arhivirane';toggle.setAttribute('aria-pressed',String(includeArchived));renderTable(currentQ,false);syncOrderFilterChoices();};
      if(toggle){toggle.onclick=()=>{includeArchived=!includeArchived;updateArchive();};PitWorkshop.prefetch().then(updateArchive);}
    }

    if ($('#addEntity')) $('#addEntity').onclick = () => isOrder ? orderForm() : entityForm(type);

    const searchInput = $('#searchInput');

    let searchTimer = 0;
    searchInput.oninput = e => {
        clearTimeout(searchTimer);
        const value = e.target.value;
        searchTimer = setTimeout(() => { if (searchInput.isConnected) renderTable(value); }, 120);
    };

    function syncOrderFilterChoices() {
        if (!isOrder || !$('#orderClient') || !$('#orderVehicle') || !$('#orderStatus')) return;
        const client = $('#orderClient'), vehicle = $('#orderVehicle'), status = $('#orderStatus');
        const filters = {client_id:client.value, vehicle_id:vehicle.value, status:status.value, from:$('#orderFrom').value, to:$('#orderTo').value};
        const available = allOrders.filter(o => pitClientModeOn() || includeArchived || filters.client_id || filters.vehicle_id || !PitWorkshop.isArchived(o.id));
        const result = orderFilterChoices(state.vehicles, available, filters);
        const setOptions = (select, options, value) => {
            select.replaceChildren(...options.map(([id,label]) => new Option(label,String(id))));
            select.value = value;
        };
        setOptions(vehicle, [['','Sva vozila'], ...result.cars.map(v => [v.id,formatVehicle(v)])], result.vehicleId);
        setOptions(status, [['','Svi statusi'], ...result.choices], result.status);
    }

    if (isOrder) {
        for (const id of ['orderClient','orderVehicle','orderFrom','orderTo']) $('#'+id).addEventListener('change', syncOrderFilterChoices);
        syncOrderFilterChoices();
        $('#toggleFiltersBtn').onclick = () => {
            let panel = $('#filtersPanel');
            panel.style.display = panel.style.display === 'none' ? 'block' : 'none';
            $('#toggleFiltersBtn').setAttribute('aria-expanded', String(panel.style.display === 'block'));
            try { localStorage.setItem('autodesk.orders.filters.open', panel.style.display === 'block' ? '1' : '0'); } catch {}
        };

        wireOrderViews();
        
        $('#filterOrders').onclick = () => listPage(type, {
            ...params,
            from: $('#orderFrom').value,
            to: $('#orderTo').value,
            client_id: $('#orderClient').value,
            vehicle_id: $('#orderVehicle').value,
            status: $('#orderStatus').value,
            search: searchInput.value
        });
        
        $('#resetOrders').onclick = () => listPage(type);
    }
}

function modal(title, body) {
    $('#modalTitle').textContent = title;
    $('#modalBody').innerHTML = body;
    const overlay = $('#modal');
    overlay.classList.toggle('ad31-vehicle-modal', title === 'Profil vozila');
    const wasOpen = !overlay.classList.contains('hidden');
    if (wasOpen) {
        overlay.getAnimations?.().forEach(a => a.cancel());
        overlay.querySelector('.dialog')?.getAnimations?.().forEach(a => a.cancel());
    }
    overlay.classList.remove('ad-modal-out', 'hidden');
    if (wasOpen && !matchMedia('(prefers-reduced-motion: reduce)').matches)
        overlay.querySelector('.dialog')?.animate?.([{ opacity: 0, transform: 'translateY(14px) scale(.985)' }, { opacity: 1, transform: 'none' }], { duration: 300, easing: 'cubic-bezier(.16,1,.3,1)' });
    document.body.classList.add('modalOpen');
    if (!ui.modal) {
        history.pushState({ ...(history.state || {}), modal: true }, '');
        ui.modal = true;
    }
}

async function closeModal(fromPop) {
    if (!await PitPolish.allowLeave(document.querySelector('#modal'))) return false;
    const overlay = $('#modal');
    // Keep logical closure immediate; CSS provides a non-interactive visual exit.
    if (!overlay.classList.contains('hidden')) {
        overlay.classList.add('ad-modal-out');
        overlay.classList.add('hidden');
    }
    document.body.classList.remove('modalOpen');
    if (ui.modal) {
        ui.modal = false;
        if (fromPop !== true) historyBack();       // ukloni unos prozora iz istorije
    }
}

$('#closeModal').onclick = closeModal;

function field(label, name, value = '', type = 'text', required = false, extra = '', attrs = '') {
    return `<div class="field ${extra}"><label for="f_${name}">${label}</label>` +
        `<input id="f_${name}" name="${name}" type="${type}" value="${esc(value ?? '')}" ${required ? 'required' : ''} ${type === 'number' ? 'min="0" step="any"' : ''} ${attrs}></div>`;
}

function selectField(label, name, items, value = '', placeholder = 'Izaberite', extra = '') {
    return `<div class="field${extra ? ' ' + extra : ''}"><label for="f_${name}">${label}</label>` +
        `<select name="${name}" id="f_${name}" required><option value="">${placeholder}</option>` +
        `${items.map(x => `<option value="${x.id}"${optionData(x)} ${String(value) === String(x.id) ? 'selected' : ''}>${esc(x.label)}</option>`).join('')}</select></div>`;
}

function textArea(label, name, value = '') {
    return `<div class="field full"><label for="f_${name}">${label}</label><textarea id="f_${name}" name="${name}">${esc(value)}</textarea></div>`;
}

function formShell(body, callback, successMessage = "Uspešno sačuvano.") {
    $('#modalBody').innerHTML = `<form id="editForm"><div class="formGrid">${body}</div>` +
        `<div class="formActions"><button type="button" class="secondary" id="cancelForm">Otkaži</button><button class="primary" type="submit">Sačuvaj</button></div></form>`;
    $('#cancelForm').onclick = closeModal;
    $('#editForm').onsubmit = async e => {
        e.preventDefault();
        const submit = e.target.querySelector('[type=submit]');
        if (submit?.disabled) return;
        let b = Object.fromEntries(new FormData(e.target).entries());
        if (submit) { submit.disabled = true; submit.classList.add('ad-saving'); submit.setAttribute('aria-busy','true'); }
        try {
            await callback(b);
            PitPolish.saved(e.target);
            await closeModal();
            toast(successMessage, 'success');
            await refresh();
        } catch (err) {
            toast(err.message);
        } finally {
            if (submit) { submit.disabled = false; submit.classList.remove('ad-saving'); submit.removeAttribute('aria-busy'); }
        }
    };
}

function entityForm(type, item = {}) {
    if (pitClientModeOn()) return toast('Režim za klijente je samo za pregled.');
    modal(item.id ? 'Izmena podataka' : 'Novi unos', '');
    let fields = '';
    
    if (type === 'clients') {
        fields = field('Ime i prezime', 'name', item.name, 'text', true) +
                 field('Telefon', 'phone', item.phone) +
                 field('Email', 'email', item.email, 'email') +
                 (pitClientModeOn()?'':textArea('Napomena', 'notes', item.notes));
    }
    if (type === 'vehicles') {
        fields = selectField('Klijent', 'client_id', state.clients.map(x => ({ id: x.id, label: x.name })), item.client_id ?? (state.clients.length === 1 ? state.clients[0].id : '')) +
                 field('Marka', 'make', item.make, 'text', true) +
                 field('Model', 'model', item.model, 'text', true) +
                 field('Godište', 'year', item.year, 'number') +
                 field('Motor', 'engine', item.engine) +
                 PowerUnits.fieldHtml('Snaga', 'power', item.power) +
                 field('Gorivo', 'fuel', item.fuel) +
                 field('Registracija', 'registration', item.registration) +
                 field('VIN', 'vin', item.vin, 'text', false, '', 'maxlength="25" autocapitalize="characters" spellcheck="false" data-vin') +
                 field('Kilometraža', 'mileage', item.mileage, 'number') +
                 (pitClientModeOn()?'':textArea('Napomena', 'notes', item.notes));
    }
    if (type === 'services') {
        fields = field('Naziv usluge', 'name', item.name, 'text', true) +
                 field(moneyLabel('Cena'), 'price_amount', dec(item.price_amount), 'number');
    }
    
    if(type==='vehicles'&&!item.id) fields+=PitWorkshop.intakeFields();
    let savedVehicle=null;
    formShell(fields, async b => {
        const intake=PitWorkshop.extractIntake(b);
        if(intake)await PitWorkshop.ensureIntakeReady();
        if(pitClientModeOn() && type!=='services') b.notes=item.notes||'';
        if (type === 'services') b.price_amount = Math.round(Number(b.price_amount || 0) * 100);
        if (type === 'vehicles') { if (vinInvalid(b.vin)) throw Error(VIN_MSG); b.vin = vinClean(b.vin); PowerUnits.pack(b, 'power'); }
        const saved=await send('/'+type+((item.id||savedVehicle)?'/'+(item.id||savedVehicle):''),(item.id||savedVehicle)?'PUT':'POST',b);
        if(type==='vehicles'){savedVehicle=saved?.id||savedVehicle||item.id;if(intake)await PitWorkshop.saveVehicleIntake(savedVehicle,intake);}
        return saved;
    });
}

async function removeEntity(type, id) {
    if (!await confirmInApp('Da li sigurno želite da obrišete ovaj zapis?')) return;
    try {
        await api('/' + type + '/' + id, { method: 'DELETE' });
        toast('Zapis je obrisan.');
        navigate(type);
    } catch (e) {
        toast(e.message);
    }
}

// Radni nalog: identitet vozila mora ostati vidljiv i kada su marka i model isti.
function orderVehicleOptions(clientId, query = '') {
    const normalize = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
    const compact = value => normalize(value).replace(/[^a-z0-9]/g, '');
    const options = state.vehicles.slice().reverse()
        .filter(v => !clientId || String(v.client_id) === String(clientId))
        .map(v => {
            const reg = String(v.registration || '').trim(), vin = String(v.vin || '').trim();
            const name = [v.make, v.model].filter(Boolean).join(' ').trim() || 'Vozilo';
            const owner = !clientId ? state.clients.find(c => String(c.id) === String(v.client_id))?.name : '';
            // Registracija ima prednost, zatim VIN; bez oba ostaju samo vozilo, motor i snaga.
            const title = [reg || (vin ? 'VIN ' + vin : ''), name].filter(Boolean).join(' · ');
            const sub = [v.engine, PowerUnits.format(v.power), owner].filter(Boolean).join(' · ');
            return { id: v.id, make: v.make || '', title, sub, year: v.year, label: [title, sub].filter(Boolean).join(' · '), reg, vin };
        });
    // Godište i redni broj se dodaju samo kada dva vozila inače izgledaju isto.
    const distinguish = extra => {
        const counts = new Map();
        for (const v of options) counts.set(normalize(v.label), (counts.get(normalize(v.label)) || 0) + 1);
        for (const v of options.filter(v => counts.get(normalize(v.label)) > 1)) {
            const add = extra(v);
            if (!add) continue;
            v.sub = [v.sub, add].filter(Boolean).join(' · ');
            v.label = [v.title, v.sub].join(' · ');
        }
    };
    distinguish(v => v.year);
    distinguish(v => '#' + v.id);
    const terms = normalize(query).split(/\s+/).filter(Boolean);
    return options.filter(v => terms.every(term => normalize(v.label).includes(term)) ||
        (compact(query) && [v.reg, v.vin].some(value => compact(value).includes(compact(query)))));
}

// Podaci za prikaz vozila sa znakom marke u padajućem meniju (dropdowns.js).
function optionData(x) {
    return x.make === undefined ? '' : ` data-make="${esc(x.make)}" data-title="${esc(x.title)}" data-sub="${esc(x.sub)}"`;
}

function orderPartsHtml(o, moneyFormat = fmt) {
    const rows = Array.isArray(o.order_parts) ? o.order_parts : [];
    if (!rows.length && !o.order_labor) return '';
    return `<div class="order-parts-list">${rows.map(r=>`<div><b>${esc(r.name)}</b> ${esc(r.catalog||'')} · ${esc(r.qty)} × ${moneyFormat(r.price)} <strong>${moneyFormat(Math.round(r.qty*r.price))}</strong></div>`).join('')}<div>Cena rada <strong>${moneyFormat(o.order_labor||0)}</strong></div></div>`;
}

function orderPartsCost(rows) { return (rows || []).reduce((n,r)=>n+Math.round(Number(r.qty)*Number(r.price)),0); }
function orderForm(item = {}) {
    if (pitClientModeOn()) return toast('Režim za klijente je samo za pregled.');
    modal(item.id ? 'Izmeni radni nalog' : 'Novi radni nalog', '');
    if (!item.client_id && state.clients.length === 1) item = { ...item, client_id: state.clients[0].id };
    const NEW = '__new__';
    let clients = [{ id: NEW, label: '➕ Novi klijent…' }, ...state.clients.map(x => ({ id: x.id, label: x.name }))];
    let vehicles = [{ id: NEW, label: '➕ Novo vozilo…' }, ...orderVehicleOptions(item.client_id)];
    let statuses = Object.entries(STATUS).map(([k, [l]]) => ({ id: k, label: l }));

    let fields = field('Datum', 'date', item.date || today(), 'date', true) +
        selectField('Status', 'status', statuses, item.status || 'received') +
        selectField('Klijent', 'client_id', clients, item.client_id) +
        `<div class="field"><label for="vehFilter">Pronađi vozilo</label><input id="vehFilter" type="search" placeholder="Registracija, VIN ili marka…" autocomplete="off"></div>` +
        selectField('Vozilo', 'vehicle_id', vehicles, item.vehicle_id, 'Izaberite vozilo', 'full') +
        `<div class="full moneyFields hidden" id="newClientBox"><h3>Novi klijent</h3><div class="formGrid">` +
        field('Ime i prezime', 'nc_name', item.pitQuoteCustomer?.name || '', 'text', true) +
        field('Telefon', 'nc_phone', item.pitQuoteCustomer?.phone || '') +
        field('Email', 'nc_email', item.pitQuoteCustomer?.email || '', 'email') +
        `</div></div>` +
        `<div class="full moneyFields hidden" id="newVehicleBox"><h3>Novo vozilo</h3><div class="formGrid">` +
        field('Marka', 'nv_make', item.pitQuoteVehicle?.make || '', 'text', true) +
        field('Model', 'nv_model', item.pitQuoteVehicle?.model || '', 'text', true) +
        field('Registracija', 'nv_registration', item.pitQuoteVehicle?.registration || '') +
        field('Godište', 'nv_year', item.pitQuoteVehicle?.year || '', 'number') +
        field('Motor', 'nv_engine', item.pitQuoteVehicle?.engine || '') +
        PowerUnits.fieldHtml('Snaga', 'nv_power', item.pitQuoteVehicle?.power || '') +
        field('Gorivo', 'nv_fuel', item.pitQuoteVehicle?.fuel || '') +
        field('VIN', 'nv_vin', item.pitQuoteVehicle?.vin || '') +
        `</div><p class="subtle">Kilometraža iz naloga se upisuje i na novo vozilo.</p></div>` +
        field('Kilometraža pri prijemu (km)', 'mileage', item.mileage, 'number') +
        field('Kodovi grešaka (odvojite zarezom)', 'dtc_codes', item.dtc_codes, 'text', false, 'full') +
        `<div class="field full" id="dtcPanel"><label for="dtcSearch">Pretraga DTC baze (kod ili opis)</label><input id="dtcSearch" type="search" autocomplete="off" placeholder="P0420…"><p class="subtle" id="dtcInfo"></p><div id="dtcResults"></div><button type="button" class="secondary" id="dtcFill">Popuni opise iz baze</button></div>` +
        textArea('DTC opisi / status (može se ručno izmeniti)', 'dtc_details', (item.dtc_details || '').replace(/[ \t]*\[(?:Generic|OEM)\](?=[ \t]*$)/gim,'')) +
        textArea('Prijavljeni problem', 'complaint', item.complaint) +
        `<div class="field full"><label for="svcPick">Dodaj uslugu iz cenovnika (upisuje naziv u opis i dodaje cenu u „Naplaćeno“)</label><select id="svcPick"><option value="">— izaberite uslugu —</option>${PitWorkshop.orderedServices(state.services).map(x => `<option value="${x.id}">${esc(x.name)} — ${esc(fmt(x.price_amount))}</option>`).join('')}</select></div>` +
        `<div class="field full" id="pitOrderTemplates" hidden><label for="pitOrderTemplate">Šablon posla</label><select id="pitOrderTemplate"><option value="">— izaberite šablon —</option></select></div>` +
        textArea('Opis izvršenog posla (obavezan za završen nalog)', 'description', item.description) +
        (pitClientModeOn()?'':textArea('Napomena', 'notes', item.notes)) +
        `<div class="full moneyFields" id="orderParts"><h3>Delovi i cena</h3><div id="orderPartRows"></div><button type="button" class="secondary" id="addOrderPart">+ Dodaj deo</button><input type="hidden" name="order_parts_spent_included" value="1"><input type="hidden" name="order_parts" value="${esc(JSON.stringify(item.order_parts||[]))}"><div class="formGrid">${field('Cena rada', 'order_labor', dec(item.order_labor ?? item.charged_amount ?? 0), 'number', false, '', 'min="0" step="0.01"')}</div><div class="difference" id="orderPartsTotal"></div><p class="subtle">Cena delova automatski ulazi u Potrošeno; delovi i rad ulaze u Naplaćeno pri izmeni.</p></div>` +
        `<div class="full moneyFields"><h3>Finansijska evidencija</h3><div class="formGrid">` +
        (pitClientModeOn()?'':field(moneyLabel('POTROŠENO'), 'spent_amount', item.pitQuoteId && item.spent_amount==null ? '' : dec(item.spent_amount), 'number', false)) +
        field(moneyLabel('NAPLAĆENO'), 'charged_amount', item.pitQuoteId && item.charged_amount==null ? '' : dec(item.charged_amount), 'number', false) +
        `</div>` + (pitClientModeOn()?'':`<div class="difference" id="liveDiff">Razlika: ${fmt((item.charged_amount || 0) - (item.spent_amount || 0))}</div>`) +
        `<p class="subtle">Naplaćeno unosite slobodno, nezavisno od cenovnika.</p></div>`;

    // Ako čuvanje naloga pukne posle kreiranja klijenta/vozila, pri ponovnom pokušaju se ne prave duplikati.
    if(!item.id) fields+=PitWorkshop.intakeFields();
    fields+=PitWorkshop.ecuFields(item);
    if(!item.id) fields+=PitWorkshop.newOrderFileFields();
    let createdClientId = null, createdVehicleId = null, createdVehicleClient = null, createdOrderId=null, appointmentRecorded=false;

    formShell(fields, async b => {
        const intake=PitWorkshop.extractIntake(b);
        if(intake)await PitWorkshop.ensureIntakeReady();
        PowerUnits.pack(b, 'nv_power');
        b.status = b.status || 'received';
        if (['done','delivered'].includes(b.status) && !String(b.description || '').trim()) throw Error('Unesite opis izvršenog posla pre završavanja naloga.');
        if(pitClientModeOn()){b.spent_amount=item.id?(item.spent_amount||0):0;b.notes=item.id?(item.notes||''):'';}else b.spent_amount = Math.round(Number(b.spent_amount || 0) * 100);
        b.charged_amount = Math.round(Number(b.charged_amount || 0) * 100);
        b.order_labor = Math.round(Number(b.order_labor || 0)*100);
        b.order_parts = JSON.parse(b.order_parts || '[]');
        if(pitClientModeOn()) b.spent_amount += orderPartsCost(b.order_parts) - (item.order_parts_spent_included ? orderPartsCost(item.order_parts) : 0);
        b.order_parts_spent_included = true;

        const newClient = b.client_id === NEW;
        if (newClient) {
            if (!(b.nc_name || '').trim()) throw Error('Unesite ime novog klijenta.');
            if (!createdClientId) {
                const c = await send('/clients', 'POST', { name: b.nc_name, phone: b.nc_phone, email: b.nc_email });
                createdClientId = c.id;
            }
            b.client_id = createdClientId;
        }

        if (newClient || b.vehicle_id === NEW) {
            if (!(b.nv_make || '').trim() || !(b.nv_model || '').trim()) throw Error('Marka i model novog vozila su obavezni.');
            if (vinInvalid(b.nv_vin)) throw Error(VIN_MSG);
            if (!createdVehicleId || createdVehicleClient !== String(b.client_id)) {
                const v = await send('/vehicles', 'POST', {
                    client_id: b.client_id, make: b.nv_make, model: b.nv_model, year: b.nv_year, engine: b.nv_engine,
                    power: b.nv_power, fuel: b.nv_fuel, registration: b.nv_registration, vin: vinClean(b.nv_vin), mileage: b.mileage
                });
                createdVehicleId = v.id;
                createdVehicleClient = String(b.client_id);
            }
            b.vehicle_id = createdVehicleId;
        }

        for (const k of Object.keys(b)) if (k.startsWith('nc_') || k.startsWith('nv_')) delete b[k];
        const saved = await send('/orders' + ((item.id||createdOrderId) ? '/' + (item.id||createdOrderId) : ''), (item.id||createdOrderId) ? 'PUT' : 'POST', b);
        createdOrderId=saved?.id||createdOrderId||item.id;
        if(item.pitAppointmentId&&!appointmentRecorded){
            PitWorkshop.record(createdOrderId,b.status,'created','',item.pitAppointmentId);
            appointmentRecorded=true;
        }
        if(intake)await PitWorkshop.saveOrderIntake(createdOrderId,intake);
        invalidateOrderTool(createdOrderId);
        await newOrderFiles.upload(saved);
        motionOrderId = saved?.id ?? item.id ?? null;
        if(!appointmentRecorded) PitWorkshop.record(motionOrderId,b.status,!item.id?'created':item.status!==b.status?'status':'edited',item.pitQuoteId||'',item.pitAppointmentId||'');
        if(createdOrderId&&!pitClientModeOn())await PitWorkshop.reconcileOrderPayment({...b,id:createdOrderId}).catch(()=>toast('Uplata će biti sinhronizovana pri sledećem učitavanju evidencije.'));
        PitWorkshop.clearDraft(item);
        return saved;
    }, item.id ? "Izmene radnog naloga su sačuvane." : "Novi radni nalog je uspešno dodat.");

    // Prikaz/sakrivanje polja za novog klijenta i novo vozilo
    const toggleNew = () => {
        const newClient = $('#f_client_id').value === NEW;
        if (newClient) $('#f_vehicle_id').value = NEW;
        const newVehicle = newClient || $('#f_vehicle_id').value === NEW;
        $('#f_vehicle_id').disabled = newClient;       // novi klijent => vozilo je nužno novo
        $('#vehFilter').disabled = newClient;
        $('#newClientBox').classList.toggle('hidden', !newClient);
        $('#newVehicleBox').classList.toggle('hidden', !newVehicle);
        document.querySelectorAll('#newClientBox input').forEach(i => i.disabled = !newClient);
        document.querySelectorAll('#newVehicleBox input').forEach(i => i.disabled = !newVehicle);
    };

    const fillVehicles = () => {
        const wanted = $('#f_vehicle_id').value, text = $('#vehFilter').value, clientId = $('#f_client_id').value;
        const options = orderVehicleOptions(clientId, text);
        $('#f_vehicle_id').innerHTML = '<option value="">Izaberite vozilo</option>' +
            `<option value="${NEW}" ${wanted === NEW ? 'selected' : ''}>➕ Novo vozilo…</option>` +
            options.map(v => `<option value="${v.id}"${optionData(v)} ${String(v.id) === wanted ? 'selected' : ''}>${esc(v.label)}</option>`).join('');
    };
    $('#f_client_id').onchange = () => { fillVehicles(); toggleNew(); };
    $('#vehFilter').oninput = () => { fillVehicles(); toggleNew(); };

    $('#f_vehicle_id').onchange = e => {
        toggleNew();
        const v = state.vehicles.find(x => x.id === +e.target.value);
        if (v && v.mileage != null && !$('#f_mileage').value) $('#f_mileage').value = v.mileage;
    };
    toggleNew();
    const dtcForm = $('#editForm');
    const newOrderFiles = PitWorkshop.bindNewOrderFiles(dtcForm);
    const dtcInput = $('#f_dtc_codes'), dtcDetails = dtcForm.querySelector('[name=dtc_details]');
    const dtcSearch = $('#dtcSearch'), dtcInfo = $('#dtcInfo'), dtcResults = $('#dtcResults');
    const dtcMake = () => $('#f_vehicle_id').value === NEW ? $('#f_nv_make').value : (state.vehicles.find(v => String(v.id) === $('#f_vehicle_id').value)?.make || '');
    let dtcRequest = 0;
    const showDtc = async () => {
        const request = ++dtcRequest, make = dtcMake(), query = dtcSearch.value.trim();
        dtcInfo.textContent = (make || 'Vozilo nije izabrano') + ' · lokalna baza';
        dtcResults.replaceChildren();
        try {
            const db = await DTC.load();
            if (!dtcForm.isConnected || request !== dtcRequest) return;
            if (db.version.startsWith('starter')) dtcInfo.textContent += ' · početna baza (ograničena pokrivenost)';
            const rows = query ? DTC.search(db, make, query) : DTC.codes(dtcInput.value).map(c => DTC.lookup(db, make, c) || {code:c,description:'Nema opisa za izabranu marku',scope:'Nepoznat'});
            for (const r of rows) {
                const b = document.createElement('button'); b.type = 'button'; b.className = 'secondary dtcResult';
                b.textContent = r.code + ' — ' + r.description;
                b.onclick = () => { const existing = DTC.codes(dtcInput.value); if (!existing.includes(r.code)) dtcInput.value = [dtcInput.value.trim(),r.code].filter(Boolean).join(', '); dtcSearch.value = ''; showDtc(); };
                dtcResults.append(b);
            }
            if (query.length >= 2 && !rows.length) dtcInfo.textContent += ' · nema rezultata';
        } catch (e) { if (dtcForm.isConnected && request === dtcRequest) dtcInfo.textContent += ' · baza nije dostupna; ručni unos radi'; }
    };
    $('#dtcFill').onclick = async () => {
        try { const db = await DTC.load(); if (!dtcForm.isConnected) return; const make = dtcMake();
            const existing = dtcDetails.value.replace(/[ \t]*\[(?:Generic|OEM)\](?=[ \t]*$)/gim,'').trim();
            const newLines = DTC.codes(dtcInput.value).filter(c => !existing.split('\n').some(line => line.startsWith(c + ' '))).map(c => { const r = DTC.lookup(db,make,c); return c + ' — ' + (r ? r.description : 'opis nije dostupan'); });
            dtcDetails.value = [existing,...newLines].filter(Boolean).join('\n');
            dtcDetails.dispatchEvent(new Event('input',{bubbles:true}));
        } catch(e) { toast('DTC baza nije dostupna.'); }
    };
    dtcSearch.oninput = showDtc; dtcInput.oninput = showDtc;
    $('#f_nv_make').addEventListener('input',showDtc);
    $('#f_client_id').addEventListener('change',showDtc);
    $('#f_vehicle_id').addEventListener('change',showDtc);
    $('#vehFilter').addEventListener('input',showDtc);
    showDtc();

    let update = () => {
        if (!$('#liveDiff')) return;
        $('#liveDiff').textContent = 'Razlika: ' + fmt(Math.round((Number($('#f_charged_amount').value || 0) - Number($('#f_spent_amount').value || 0)) * 100));
    };

    if($('#f_spent_amount')) $('#f_spent_amount').oninput = update;
    $('#f_charged_amount').oninput = update;

    const partRows = $('#orderPartRows'), partStore = dtcForm.elements.order_parts, labor = dtcForm.elements.order_labor;
    const partTotal = () => orderPartsCost(JSON.parse(partStore.value||'[]'));
    const spentField = $('#f_spent_amount');
    let accountedParts = item.order_parts_spent_included ? partTotal() : 0;
    const syncSpent = () => {
        const next = partTotal();
        if(spentField && next !== accountedParts) spentField.value = ((Math.round(Number(spentField.value||0)*100) + next - accountedParts)/100).toFixed(2);
        accountedParts = next;
    };
    const showPartsTotal = () => { $('#orderPartsTotal').textContent = 'Delovi: '+fmt(partTotal())+' · Ukupno: '+fmt(partTotal()+Math.round(Number(labor.value||0)*100)); };
    const syncParts = () => {
        const rows = [...partRows.children].map(r=>({name:r.querySelector('[data-name]').value.trim(),catalog:r.querySelector('[data-catalog]').value.trim(),qty:Number(r.querySelector('[data-qty]').value),price:Math.round(Number(r.querySelector('[data-price]').value)*100)}));
        partStore.value=JSON.stringify(rows);
        for(const [i,r] of rows.entries()) partRows.children[i].querySelector('[data-total]').textContent=fmt(Math.round(r.qty*r.price));
        syncSpent(); $('#f_charged_amount').value=((partTotal()+Math.round(Number(labor.value||0)*100))/100).toFixed(2); update(); showPartsTotal();
        partStore.dispatchEvent(new Event('change',{bubbles:true}));
    };
    const addPart = (r={name:'',catalog:'',qty:1,price:0}) => {
        const row=document.createElement('div'); row.className='order-part-row';
        row.innerHTML=`<label>Naziv dela<input data-name required value="${esc(r.name)}"></label><label>Kataloški broj<input data-catalog value="${esc(r.catalog||'')}"></label><label>Količina<input data-qty type="number" min="0.01" step="0.01" required value="${esc(r.qty)}"></label><label>Jed. cena<input data-price type="number" min="0" step="0.01" required value="${esc(r.price/100)}"></label><strong data-total>${fmt(Math.round(r.qty*r.price))}</strong><button type="button" class="secondary" aria-label="Obriši deo">×</button>`;
        row.addEventListener('input',syncParts);row.querySelector('button').onclick=()=>{row.remove();syncParts();};partRows.append(row);
    };
    const restoreParts=()=>{partRows.replaceChildren();JSON.parse(partStore.value||'[]').forEach(addPart);showPartsTotal();};
    restoreParts(); syncSpent(); update(); $('#addOrderPart').onclick=()=>{addPart();syncParts();};labor.addEventListener('input',syncParts);
    $('#svcPick').onchange = e => {
        const svc = state.services.find(x => x.id === +e.target.value);
        if (!svc) return;
        const desc = document.querySelector('textarea[name=description]');
        desc.value = (desc.value.trim() ? desc.value.replace(/\s+$/, '') + '\n' : '') + '• ' + svc.name;
        labor.value = (Number(labor.value || 0) + (Number(svc.price_amount) || 0) / 100).toFixed(2);
        syncParts();
        e.target.value = '';
        desc.dispatchEvent(new Event('input',{bubbles:true}));
    };
    PitWorkshop.prefetch().then(data=>{if(!dtcForm.isConnected||pitClientModeOn()||!data?.templates?.length)return;const wrap=dtcForm.querySelector('#pitOrderTemplates'),pick=wrap.querySelector('select');for(const t of data.templates){const opt=document.createElement('option');opt.value=t.id;opt.textContent=t.name;pick.append(opt);}wrap.hidden=false;pick.onchange=()=>{const t=data.templates.find(x=>x.id===pick.value);if(!t)return;const desc=dtcForm.elements.description;desc.value=[desc.value.trim(),t.description].filter(Boolean).join('\n');desc.dispatchEvent(new Event('input',{bubbles:true}));pick.value='';};});
    PitWorkshop.bindDraft(item,dtcForm,fields=>{
        const client=dtcForm.elements.client_id,vehicle=dtcForm.elements.vehicle_id;
        if(fields.client_id!=null)client.value=fields.client_id;
        fillVehicles();if(fields.vehicle_id!=null)vehicle.value=fields.vehicle_id;toggleNew();
        for(const [name,value] of Object.entries(fields)){const el=dtcForm.elements[name];if(el&&name!=='client_id'&&name!=='vehicle_id'){if(el.type==='checkbox')el.checked=value==='1';else el.value=value;}}
        restoreParts(); accountedParts = fields.order_parts_spent_included === '1' ? partTotal() : 0; syncSpent(); update();showDtc();
    });
    setupMobileOrderWizard(dtcForm);
}

function setupMobileOrderWizard(form) {
    const grid=form.querySelector(':scope > .formGrid'), actions=form.querySelector(':scope > .formActions');
    if(!grid||!actions)return;
    const labels=['Klijent i vozilo','Radovi','Dijagnostika','Finansije','Dodatno'];
    const panels=labels.map((label,i)=>{const p=document.createElement('section');p.className='ad-wizard-panel';p.dataset.step=i;return p;});
    const original=[...grid.children];
    for(const [index,el] of original.entries()){
        el.style.setProperty('--ad-form-order',index);
        let i=4;
        if(el.matches('#newClientBox,#newVehicleBox')||el.querySelector('#f_date,#f_status,#f_client_id,#vehFilter,#f_vehicle_id,#f_mileage'))i=0;
        else if(el.matches('#dtcPanel')||el.querySelector('#f_dtc_codes,#f_dtc_details'))i=2;
        else if(el.matches('#orderParts')||el.querySelector('#f_spent_amount,#f_charged_amount'))i=3;
        else if(el.matches('#pitOrderTemplates')||el.querySelector('#f_complaint,#svcPick,#f_description,#f_notes'))i=1;
        panels[i].append(el);
    }
    grid.append(...panels); form.classList.add('ad-order-wizard');
    const nav=document.createElement('div');nav.className='ad-wizard-nav';nav.innerHTML='<p class="subtle" aria-live="polite" data-step-label></p><div class="ad-wizard-tabs">'+labels.map((l,i)=>`<button type="button" class="secondary" data-wizard-step="${i}">${l}</button>`).join('')+'</div>';
    grid.before(nav);
    const prev=document.createElement('button'),next=document.createElement('button');prev.type=next.type='button';prev.className='secondary ad-wizard-prev';next.className='primary ad-wizard-next';prev.textContent='← Nazad';next.textContent='Dalje →';actions.insertBefore(prev,actions.firstChild);actions.insertBefore(next,actions.querySelector('[type=submit]'));
    const mobile=matchMedia('(max-width: 600px)');let step=0;
    function show(i,scroll=false){step=Math.max(0,Math.min(labels.length-1,i));form.dataset.wizardLast=String(step===labels.length-1);panels.forEach((p,j)=>p.classList.toggle('ad-wizard-active',j===step));nav.querySelector('[data-step-label]').textContent=`Korak ${step+1} od ${labels.length} · ${labels[step]}`;nav.querySelectorAll('[data-wizard-step]').forEach((b,j)=>b.setAttribute('aria-pressed',String(j===step)));prev.disabled=step===0;if(scroll&&mobile.matches)nav.scrollIntoView({block:'start'});}
    nav.onclick=e=>{const b=e.target.closest('[data-wizard-step]');if(b)show(Number(b.dataset.wizardStep),true);};prev.onclick=()=>show(step-1,true);next.onclick=()=>show(step+1,true);
    form.addEventListener('invalid',e=>{if(!mobile.matches)return;const p=e.target.closest('.ad-wizard-panel');if(p&&!p.classList.contains('ad-wizard-active'))show(Number(p.dataset.step));},true);
    let touch=null;grid.addEventListener('touchstart',e=>{if(e.target.closest('input,textarea,select,button,.shared-select'))return;touch=[e.changedTouches[0].clientX,e.changedTouches[0].clientY];},{passive:true});grid.addEventListener('touchend',e=>{if(!touch)return;const t=e.changedTouches[0],dx=t.clientX-touch[0],dy=t.clientY-touch[1];touch=null;if(mobile.matches&&Math.abs(dx)>70&&Math.abs(dx)>Math.abs(dy)*1.5)show(step+(dx<0?1:-1),true);},{passive:true});grid.addEventListener('touchcancel',()=>touch=null,{passive:true});show(0);
}

function pPhotoId(img){return Number(img.dataset.photo);}
function openOrderPhoto(src, ids=[], current=null) {
    const dlg = document.createElement('dialog'); dlg.className = 'orderLightbox';
    const close = document.createElement('button'); close.className = 'secondary'; close.textContent = 'Zatvori ✕'; close.onclick = () => dlg.close();
    const img = document.createElement('img'); img.src = src; img.alt = 'Fotografija radnog naloga u punoj veličini';
    const controls = document.createElement('div'); controls.className='pitGalleryControls';
    let i=ids.indexOf(current), seq=0;
    const prev=document.createElement('button'), next=document.createElement('button'), count=document.createElement('span');
    prev.className=next.className='secondary';prev.textContent='‹ Prethodna';next.textContent='Sledeća ›';
    function update(){count.textContent=ids.length ? `${i+1} / ${ids.length}` : '';prev.disabled=i<=0;next.disabled=i>=ids.length-1;}
    async function move(delta){i+=delta;update();const ticket=++seq;try{const data=await LocalAPI.photoData(ids[i]);if(ticket===seq)img.src=data;}catch{if(ticket===seq){img.removeAttribute('src');img.alt='Fotografija nije dostupna';}}}
    prev.onclick=()=>move(-1);next.onclick=()=>move(1);update();controls.append(prev,count,next,close);dlg.append(controls,img); document.body.append(dlg);
    dlg.addEventListener('keydown',e=>{if(e.key==='ArrowLeft'&&!prev.disabled)prev.click();if(e.key==='ArrowRight'&&!next.disabled)next.click();});
    dlg.addEventListener('close', () => dlg.remove(), {once:true});
    dlg.showModal();
}

function setupOrderDetailTabs() {
    const root=document.querySelector('.ad-order-detail');if(!root)return;
    const groups=[['overview','Pregled'],['work','Radovi'],['diagnostic','DTC'],['finance','Troškovi'],['photos','Slike'],['extra','Dodatno']];
    const overview=root.querySelector('.ad-order-overview');
    const flow=root.querySelector('.pit5-flow');
    const status=root.querySelector('.ad-order-status');
    if(flow&&status){flow.insertBefore(status,flow.querySelector('.pit5-steps'));}
    const members=[...root.children].filter(el=>el!==overview&&!el.classList.contains('formActions'));
    const classify=el=>el.matches('.ad-order-work,.ad-order-problem')?'work':el.matches('.ad-order-diagnostic')?'diagnostic':el.matches('.ad-order-finance')?'finance':el.matches('.ad-order-photos')?'photos':el.matches('.pit5-order-extra,#pit5-empty-files-add')?'extra':'overview';
    const tabs=document.createElement('div');tabs.className='ad-detail-tabs';tabs.setAttribute('role','group');tabs.setAttribute('aria-label','Sekcije radnog naloga');
    const panels=new Map();
    for(const [key,label] of groups){
        const items=members.filter(el=>classify(el)===key);if(!items.length)continue;
        const panel=document.createElement('div');panel.className='ad-detail-panel';panel.dataset.detailPanel=key;
        root.insertBefore(panel,root.querySelector('.formActions'));items.forEach(el=>panel.append(el));panels.set(key,panel);
        const btn=document.createElement('button');btn.type='button';btn.className='secondary';btn.textContent=label;btn.dataset.detailTab=key;btn.onclick=()=>activate(key);tabs.append(btn);
    }
    const wide=window.matchMedia('(min-width: 1000px) and (hover: hover) and (pointer: fine)');
    let activeKey='overview';
    function activate(key){activeKey=key;for(const [k,p] of panels)p.hidden=!wide.matches&&k!==key;for(const b of tabs.children)b.setAttribute('aria-pressed',String(b.dataset.detailTab===key));}
    const columns=['left','right'].map(side=>{const col=document.createElement('div');col.className='ad-order-column ad-order-column-'+side;return col;});
    const syncLayout=()=>{
        const actions=root.querySelector('.formActions');
        if(wide.matches){
            columns.forEach(col=>root.insertBefore(col,actions));
            for(const [key,panel] of panels){if(key==='overview')continue;columns[['finance','extra'].includes(key)?1:0].append(panel);}

        }else{
            for(const el of members){if(classify(el)==='extra')panels.get('extra')?.append(el);}
            for(const panel of panels.values())root.insertBefore(panel,actions);
            columns.forEach(col=>col.remove());
        }
        activate(activeKey);
    };
    wide.addEventListener('change',syncLayout);
    const cleanup=new MutationObserver(()=>{if(!root.isConnected){wide.removeEventListener('change',syncLayout);cleanup.disconnect();}});
    cleanup.observe(root.parentNode,{childList:true});
    root.prepend(tabs);syncLayout();
    if(overview)root.prepend(overview);
    const actions=root.querySelector('.formActions');
    const paths={deleteOrder:'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13',orderPdf:'M6 3h8l4 4v14H6z M14 3v5h4 M9 13h6m-6 4h6',copyOrder:'M8 8h12v12H8z M16 8V4H4v12h4',editOrder:'M4 20l4-1L20 7l-4-4L4 15z M13 6l4 4',doneOrder:'M6 6l12 12M18 6L6 18'};
    for(const b of actions?.querySelectorAll('button')||[]){if(paths[b.id])b.insertAdjacentHTML('afterbegin',`<svg aria-hidden="true" viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[b.id]}"/></svg>`);}
    const back=document.querySelectorAll('#backVehicleOrder,#backClientOrder');
    for(const b of back)root.insertBefore(b,actions);

}

async function viewOrder(id, returnClient = null, returnVehicle = null) {
    try {
        let o = await api('/orders/' + id);
        const text = v => `<p class="ad-order-copy">${esc(v)}</p>`;
        const icons = {problem:'<path d="M12 3 2 20h20L12 3Z M12 9v5m0 3h.01"/>', diagnostic:'<path d="M3 12h4l3-7 4 14 3-7h4"/>', work:'<path d="m5 12 4 4L19 6"/>', finance:'<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 10h18m-14 5h4"/>', photos:'<rect x="3" y="6" width="18" height="15" rx="2"/><circle cx="9" cy="11" r="2"/><path d="m3 18 6-5 4 3 4-5 4 4"/>'};
        const section = (kind, title, content) => `<details ${kind!=='photos'||(o.photos||[]).length?'open':''} class="ad-order-block ad-order-${kind}"><summary><span class="ad-order-section-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${icons[kind]||'<path d="M4 16a8 8 0 1 1 16 0M12 12l4-4"/>'}</svg></span>${title}</summary><div class="ad-order-block-body">${content}</div></details>`;
        const codes = (o.dtc_codes || '').split(/[,;\n]+/).map(x => x.trim()).filter(Boolean);
        modal('Radni nalog ' + o.order_number,
            (returnVehicle == null ? '' : '<button type="button" class="secondary ad31-back" id="backVehicleOrder">← Nazad na profil vozila</button>') + (returnClient == null ? '' : '<button type="button" class="secondary ad31-back" id="backClientOrder">← Nazad na profil klijenta</button>') + `<div class="ad-order-detail"><section class="ad-order-block ad-order-overview"><div class="ad-order-block-body"><div class="summaryRow ad-order-summary">` +
            `<div class="ad-order-date"><span class="muted">Datum</span><h3>${esc(fd(o.date))}</h3><small>${/^\d{4}-\d{2}-\d{2}$/.test(o.date||'')?esc(new Date(o.date+'T12:00:00').toLocaleDateString('sr-Latn-RS',{weekday:'long'})):''}</small></div>` +
            `<div class="ad-order-client"><span class="muted">Klijent</span><h3>${esc(o.client_name)}</h3>${!pitClientModeOn() && o.client_phone ? `<div class="ad-order-client-phone">${telLink(o.client_phone)}</div>` : ''}</div>` +
            `<div class="ad-order-vehicle-card"><button type="button" class="ad-vehicle-history" id="orderVehicleHistory" ${o.vehicle_id?'':'disabled'}>${vehicleBrandLabel({ vehicle_name: o.vehicle_name, vehicle_make: o.vehicle_make, vehicle_model: o.vehicle_model })}${orderVehicleSpec(o) ? `<small class="ad-order-spec">${esc(orderVehicleSpec(o))}</small>` : ''}<small>Profil vozila ›</small></button></div>` +
            `<div class="ad-order-status"><span class="muted">Status naloga</span><select id="quickStatus" ${pitClientModeOn()?'disabled':''}>${Object.entries(STATUS).map(([k, [l]]) => `<option value="${k}" ${o.status === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>` +
            `</div></div></section>` + PitWorkshop.orderSection(o) +
            (o.mileage != null ? section('overview','Kilometraža pri prijemu',`<p class="ad-order-copy"><b>${nf(o.mileage)} km</b></p>`) : '') +
            (o.complaint ? section('problem','Prijavljeni problem',text(o.complaint)) : '') +
            (codes.length || o.dtc_details ? section('diagnostic','Dijagnostika',
                (codes.length ? `<h4>Kodovi grešaka</h4><div class="ad-order-codes">${codes.map(c => `<span class="badge warn">${esc(c)}</span>`).join('')}</div>` : '') +
                (o.dtc_details ? `<h4>DTC opisi / status</h4>${text(o.dtc_details.replace(/[ \t]*\[(?:Generic|OEM)\](?=[ \t]*$)/gim,''))}` : '')) : '') +
            section('work','Izvršeni posao',text(o.description) + (pitClientModeOn()?'':`<div class="ad-order-note"><h4>Napomena</h4>${text(o.notes || 'Bez napomene')}</div>`)) +
            section('finance','Finansijski pregled',`<label>Valuta prikaza <select id="orderDetailCurrency">${currencyOptions()}</select></label><div class="moneyFields"><div class="summaryRow">` +
            (pitClientModeOn()?'':`<div>Potrošeno<h3>${orderMoney(o.spent_amount)}</h3></div>`) +
            `<div>Naplaćeno<h3>${orderMoney(o.charged_amount)}</h3></div>` +
            (pitClientModeOn()?'':`<div>Razlika<h3 class="${o.difference < 0 ? 'negativeText' : 'positiveText'}">${orderMoney(o.difference)}</h3></div>`) +
            `</div></div>` + orderPartsHtml(o,orderMoney)) +
            section('photos','Slike i PDF',`<div class="photoGrid" id="photoGrid"></div>` +
            (pitClientModeOn()?'':`<details class="ad-order-upload-fold"><summary>Dodavanje slika i PDF dokumenata</summary><div class="ad-order-photo-upload"><input type="file" id="photoInput" accept="image/*,application/pdf,.pdf" multiple><button class="secondary" id="uploadPhotos">Dodaj priloge</button><p class="subtle">PDF do 750 KB; ukupno 12 priloga po nalogu.</p></div></details>`)) +
            `<div class="formActions">` +
            (pitClientModeOn()?'':`<button class="danger" id="deleteOrder">Obriši nalog</button>`) +
            `<button class="secondary" id="orderPdf">PDF nalog</button>` +
            (pitClientModeOn()?'':`<button class="secondary" id="clientPortal">Portal za klijenta</button><button class="secondary" id="copyOrder">Kopiraj nalog</button><button class="secondary" id="editOrder">Izmeni nalog</button>`) +
            `<button class="primary" id="doneOrder">Zatvori</button></div></div>`
        );

        if($('#clientPortal')) $('#clientPortal').onclick=()=>ClientPortal.manage(o).catch(e=>toast(e.message));
        if($('#copyOrder'))$('#copyOrder').onclick=()=>{const fields=['client_id','vehicle_id','complaint','description','notes','dtc_codes','dtc_details','ecu_make','ecu_model','ecu_hw','ecu_sw'];const copy=Object.fromEntries(fields.map(k=>[k,o[k]]));orderForm(copy);};
        let drawPhotos = () => {
            $('#photoGrid').innerHTML = o.photos.map(p =>
                `<div><button class="photoOpen" type="button" disabled aria-label="Otvori fotografiju"><img data-photo="${p.id}" alt="Prilog naloga" ${p.mime==='application/pdf'?'hidden':''}><span>${p.mime==='application/pdf'?'PDF · '+esc(p.name||'Dokument'):'↗ Otvori'}</span></button>${pitClientModeOn()?'':`<button class="danger" data-removephoto="${p.id}">Ukloni</button>`}</div>`
            ).join('') || '<p class="subtle ad-order-no-photos">Nema dodatih priloga.</p>';

            document.querySelectorAll('[data-photo]').forEach(async img => {
                try {
                    const src = await LocalAPI.photoData(Number(img.dataset.photo));
                    if (!img.isConnected) return;
                    const open = img.closest('button'); open.disabled = false;
                    const record=o.photos.find(p=>p.id===pPhotoId(img));
                    if(src.startsWith('data:application/pdf;')) { img.hidden=true; open.querySelector('span').textContent='PDF · '+(record?.name||'Dokument')+' · Preuzmi'; open.onclick=async()=>{try{await NativeBridge.saveFile((record?.name||'prilog.pdf').replace(/[^a-zA-Z0-9._-]/g,'_'),await (await fetch(src)).blob(),'application/pdf');}catch(e){toast(e.message);}}; }
                    else {img.src=src;open.onclick=()=>openOrderPhoto(src,o.photos.filter(p=>p.mime!=='application/pdf').map(p=>p.id),pPhotoId(img));}
                } catch (e) { img.alt = 'Fotografija nije dostupna'; }
            });

            document.querySelectorAll('[data-removephoto]').forEach(b => b.onclick = async () => {
                if (!await confirmInApp('Ukloniti prilog?')) return;
                try {
                    await api('/photos/' + b.dataset.removephoto, { method: 'DELETE' });
                    o.photos = o.photos.filter(p => p.id !== +b.dataset.removephoto);
                    drawPhotos();
                    toast('Prilog je uklonjen.', 'success');
                } catch (e) {
                    toast(e.message);
                }
            });
        };

        drawPhotos();
        if ($('#backClientOrder')) $('#backClientOrder').onclick=async()=>{if(await PitPolish.allowLeave($('#modal'))) Workspace31.clientProfile(returnClient);};
        if ($('#backVehicleOrder')) $('#backVehicleOrder').onclick=async()=>{if(await PitPolish.allowLeave($('#modal'))) Workspace31.vehicleProfile(returnVehicle,false,returnClient);};
        $('#orderVehicleHistory').onclick=async()=>{if(!o.vehicle_id)return;await Workspace31.vehicleProfile(o.vehicle_id,true,returnClient,id);};
        PitWorkshop.bindOrder(o);
        $('#orderDetailCurrency').onchange=e=>{setDisplayCurrency(e.target.value);viewOrder(id,returnClient,returnVehicle);};
        setupOrderDetailTabs();
        const titleStatus=document.createElement('span');
        titleStatus.className='ad-order-title-status';
        const syncTitleStatus=()=>{titleStatus.textContent=STATUS[o.status]?.[0]||o.status;titleStatus.dataset.status=o.status;};
        syncTitleStatus();$('#modalTitle').append(titleStatus);

        $('#quickStatus').onchange = async e => {
            try {
                await send('/orders/' + id + '/status', 'PATCH', { status: e.target.value });
                o.status = e.target.value;
                syncTitleStatus();
                PitWorkshop.record(id,o.status);
                const flow=document.querySelector('.pit5-steps');
                if(flow){[...flow.children].forEach((el,i)=>{const current=Object.keys(STATUS)[i]===o.status;el.classList.toggle('current',current);if(current)el.setAttribute('aria-current','step');else el.removeAttribute('aria-current');});}
                motionOrderId = id;
                toast('Status promenjen.');
                refresh();
            } catch (err) {
                e.target.value = o.status;
                toast(err.message);
            }
        };

        $('#orderPdf').onclick = () => orderPdfOptions(o, id);

        if ($('#uploadPhotos')) $('#uploadPhotos').onclick = async () => {
            let files = $('#photoInput').files;
            if (!files.length) return toast('Izaberite slike ili PDF dokumente.');
            let form = new FormData();
            for (let f of files) form.append('photos', f);
            const btn = $('#uploadPhotos');
            btn.disabled = true;
            btn.textContent = 'Slanje…';
            try {
                await api('/orders/' + id + '/photos', { method: 'POST', body: form });
                toast('Prilozi su sačuvani.');
                viewOrder(id, returnClient, returnVehicle);
            } catch (e) {
                toast(e.message);
                btn.disabled = false;
                btn.textContent = 'Dodaj priloge';
            }
        };

        if ($('#deleteOrder')) $('#deleteOrder').onclick = async () => {
            if (!await PitWorkshop.confirmDelete()) return;
            try {
                await api('/orders/' + id, { method: 'DELETE' });
                invalidateOrderTool(id);
                PitWorkshop.record(id,o.status,'deleted');
                closeModal();
                toast('Radni nalog je uspešno obrisan.', 'success');
                refresh();
            } catch (e) {
                toast(e.message);
            }
        };

        if ($('#editOrder')) $('#editOrder').onclick = () => orderForm(o);
        $('#doneOrder').onclick = closeModal;
    } catch (e) {
        toast(e.message);
    }
}

function ranking(items) {
    if (!items.length) return '<div class="empty">Nema podataka.</div>';
    let max = Math.max(...items.map(x => x.count));
    return items.map(x => 
        `<div class="barrow"><span>${esc(x.name)}</span><div class="bar" style="width:${Math.max(3, Math.round(x.count / max * 55))}%"></div><b>${x.count}</b></div>`
    ).join('');
}

const earningTools = {foxflash:'FoxFlash',flex:'FLEX',otofix:'OTOFIX',other:'Ostalo'};
function toolEarnings(rows,archive){
    const byFolder=new Map();for(const x of archive){if(!byFolder.has(x.folder))byFolder.set(x.folder,[]);byFolder.get(x.folder).push(x);}
    const result=Object.fromEntries(Object.keys(earningTools).map(k=>[k,{count:0,charged:0,spent:0,orders:[]}]));
    for(const o of rows){if(o.status!=='done'&&o.status!=='delivered')continue;const files=byFolder.get(orderToolFolder(o))||[];const k=orderToolKind(o,files);const r=result[k];r.orders.push(o);r.count++;r.charged+=Number(o.charged_amount)||0;r.spent+=Number(o.spent_amount)||0;}
    return result;
}
function earningMoney(charged,spent){
    const profit=(Number(charged)||0)-(Number(spent)||0);
    return `<div class="earningMoney moneyFields"><div class="summaryRow"><div>Naplaćeno<h3>${orderMoney(charged)}</h3></div><div>Potrošeno<h3>${orderMoney(spent)}</h3></div><div>Zarada<h3 class="${profit>0?'positiveText':'negativeText'}">${orderMoney(profit)}</h3></div></div></div>`;
}
function toolEarningsHtml(rows,archive){
    return Object.entries(toolEarnings(rows,archive)).map(([k,r])=>`<section class="earningToolCard" data-tool="${k}"><div class="earningToolHead"><div><h4>${earningTools[k]}</h4><span class="subtle">${r.count} ${r.count%10===1 && r.count%100!==11?'nalog':'naloga'}</span></div><button type="button" class="secondary" data-earning-tool="${k}">Prikaži naloge ›</button></div>${earningMoney(r.charged,r.spent)}</section>`).join('');
}

function bindStatsLayout(page){
    if(!page)return;
    const key='autodesk.stats.layout.'+(CloudSync.currentUser()?.uid||'local')+(pitClientModeOn()?'.client':'');
    const cards=Array.from(page.children).filter(x=>!x.classList.contains('stPeriod'));
    const id=x=>x.dataset.stLayout||x.dataset.stPanel;
    const defaults=cards.map(id); let saved=[];try{saved=JSON.parse(localStorage.getItem(key)||'[]');}catch{}if(!Array.isArray(saved))saved=[];
    const apply=order=>{for(const k of [...new Set([...order,...defaults])]){const c=cards.find(x=>id(x)===k);if(c)page.append(c);}};
    apply(saved);
    const bar=document.createElement('div');bar.className='stLayoutBar';bar.innerHTML='<button type="button" class="secondary" data-layout-edit>Uredi raspored</button><button type="button" class="secondary" data-layout-reset hidden>Vrati raspored</button><button type="button" class="primary" data-layout-save hidden>Sačuvaj raspored</button>';
    page.prepend(bar);const edit=bar.querySelector('[data-layout-edit]'),reset=bar.querySelector('[data-layout-reset]'),save=bar.querySelector('[data-layout-save]');
    let drag=null,frame=0;
    function finish(cancel=false){if(!drag)return;cancelAnimationFrame(frame);const d=drag;drag=null;if(cancel)apply(d.order);d.card.classList.remove('stDragging');d.ghost.remove();if(page.hasPointerCapture(d.pointer))page.releasePointerCapture(d.pointer);}
    function move(){if(!drag)return;const d=drag;d.ghost.style.top=(d.y-20)+'px';d.ghost.style.left=(d.x-24)+'px';const target=document.elementFromPoint(d.x,d.y)?.closest('.stPage > [data-st-panel], .stPage > [data-st-layout]');if(target&&target!==d.card&&cards.includes(target)){const r=target.getBoundingClientRect();const after=d.y>r.top+r.height/2;if(after&&target.nextElementSibling!==d.card)target.after(d.card);else if(!after&&target.previousElementSibling!==d.card)target.before(d.card);}}
    function tick(){if(!drag)return;const y=drag.y,edge=75,delta=y<edge?-12:y>innerHeight-edge?12:0;if(delta){let el=page.parentElement;while(el&&el!==document.body&&!(el.scrollHeight>el.clientHeight&&/auto|scroll/.test(getComputedStyle(el).overflowY)))el=el.parentElement;if(el&&el!==document.body)el.scrollTop+=delta;else window.scrollBy(0,delta);move();}frame=requestAnimationFrame(tick);}
    for(const card of cards){const h=document.createElement('button');h.type='button';h.className='stGrip';h.hidden=true;h.setAttribute('aria-label','Prevuci karticu');h.innerHTML='<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">'+[6,12,18].map(y=>`<circle cx="9" cy="${y}" r="1.6"/><circle cx="15" cy="${y}" r="1.6"/>`).join('')+'</svg>';(card.querySelector(':scope > summary')||card).prepend(h);
      h.onpointerdown=e=>{if(!page.classList.contains('stEditing')||e.button!==0||drag)return;e.preventDefault();const ghost=document.createElement('div');ghost.className='stDragGhost';ghost.textContent=card.querySelector('summary,h3')?.textContent||'Pregledi';document.body.append(ghost);drag={card,handle:h,pointer:e.pointerId,x:e.clientX,y:e.clientY,ghost,order:Array.from(page.children).filter(x=>cards.includes(x)).map(id)};page.setPointerCapture(e.pointerId);card.classList.add('stDragging');move();frame=requestAnimationFrame(tick);};
      page.onpointermove=e=>{if(drag?.pointer!==e.pointerId)return;drag.x=e.clientX;drag.y=e.clientY;move();};page.onpointerup=e=>{if(drag?.pointer===e.pointerId)finish();};page.onpointercancel=()=>finish(true);page.onlostpointercapture=()=>finish(true);h.onclick=e=>{e.preventDefault();e.stopPropagation();};
    }
    function mode(on){page.classList.toggle('stEditing',on);edit.hidden=on;reset.hidden=save.hidden=!on;for(const c of cards)c.querySelector('.stGrip').hidden=!on;}
    edit.onclick=()=>mode(true);reset.onclick=()=>apply(defaults);save.onclick=()=>{finish();try{localStorage.setItem(key,JSON.stringify(Array.from(page.children).filter(x=>cards.includes(x)).map(id)));}catch{toast('Raspored nije sačuvan.');return;}mode(false);};
}

let statsPreferenceOwner;
let statsRequestSequence = 0;
let statsArchiveCache = null;
function statsArchiveFor(order) {
    const uid = CloudSync.currentUser()?.uid;
    if (!uid) return CloudSync.orderFileRequest(order,'ARCHIVE');
    if (statsArchiveCache?.uid === uid && (statsArchiveCache.pending || Date.now()-statsArchiveCache.at < 15000)) return statsArchiveCache.promise;
    const entry = {uid, pending:true, at:0};
    statsArchiveCache = entry;
    entry.promise = Promise.resolve().then(()=>CloudSync.orderFileRequest(order,'ARCHIVE')).then(data=>{
        entry.pending=false; entry.at=Date.now(); return data;
    },error=>{if(statsArchiveCache===entry)statsArchiveCache=null;throw error;});
    return entry.promise;
}
async function statsPage(range = null) {
    const request = ++statsRequestSequence, navigation = navSeq;
    const prefKey='autodesk.stats.period.'+(CloudSync.currentUser()?.uid || 'local');
    if(statsPreferenceOwner!==prefKey){statsPreferenceOwner=prefKey;state.period='month';state.statsMonth='';state.statsCustomRange=null;try{const p=JSON.parse(localStorage.getItem(prefKey)||'{}');if(['today','yesterday','week','month','prevmonth','year','all','custom','monthSelect'].includes(p.period))state.period=p.period;if(/^\d{4}-\d{2}$/.test(p.month))state.statsMonth=p.month;if(/^\d{4}-\d{2}-\d{2}$/.test(p.range?.from)&&/^\d{4}-\d{2}-\d{2}$/.test(p.range?.to))state.statsCustomRange=p.range;}catch{}}
    if(!range && state.period==='custom' && state.statsCustomRange)range=state.statsCustomRange;
    if (!range) {
        if (state.period === 'monthSelect' && state.statsMonth) {
            let [year, month] = state.statsMonth.split('-').map(Number);
            let lastDay = new Date(year, month, 0).getDate();
            range = {
                from: `${year}-${String(month).padStart(2, '0')}-01`,
                to: `${year}-${String(month).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`
            };
        } else {
            range = periodRange(state.period);
        }
    }

    let q = '?from=' + range.from + '&to=' + range.to,
        s = await api('/stats' + q);
    const earningRows=pitClientModeOn()?[]:(await api('/orders'+q)).filter(o=>o.status==='done'||o.status==='delivered');
    if (request !== statsRequestSequence || navigation !== navSeq || state.page !== 'stats') return;
    state.firstDate = s.firstDate || '';
    // Statistics refreshes must not create animated glass compositing layers.
    const statsContent = $('#content');
    statsContent.dataset.motionPage = 'stats';
    statsContent.classList.remove('page-enter', 'filter-update');
        
    const panel = (id, title, body, initial = false) => {
        let open = initial;
        try { const saved = localStorage.getItem('autodesk.stats.panel.' + id); if (saved !== null) open = saved === '1'; } catch {}
        return `<details class="panel stPanel stDetail" data-st-panel="${id}" ${open?'open':''}><summary>${title}</summary><div class="stBody">${body}</div></details>`;
    };
    $('#content').innerHTML = `<div class="stPage">` +
        `<section class="panel stPanel stPeriod"><div class="stHead"><div><h3>Period izveštaja</h3><span class="subtle">${fd(range.from)} – ${fd(range.to)}</span></div></div>${dateControls(null, state.period)}</section>` +
        `<section class="panel stPanel" data-st-layout="finance"><h3>Finansijski pregled</h3><div class="stMetrics">` +
        statCard('Naplaćeno', fmt(s.totals.charged), 'accent') +
        statCard('Potrošeno', fmt(s.totals.spent), 'negative') +
        statCard('Razlika', fmt(s.totals.difference), s.totals.difference < 0 ? 'negative' : 'positive') +
        statCard('Broj naloga', s.totals.count) +
        statCard('Prosečno naplaćeno', fmt(s.totals.average)) +
        `</div></section>` +
        (pitClientModeOn()?'':panel('earnings','Zarada po alatima',`<label>Valuta prikaza <select id="toolEarningsCurrency">${currencyOptions()}</select></label><p class="subtle">Završeni nalozi u izabranom periodu. Zarada = naplaćeno − potrošeno. Alat se automatski određuje iz ECU arhive, a ostala dijagnostika pripada OTOFIX-u.</p><div id="toolEarningsRows" aria-busy="true"><p class="subtle stArchiveStatus" role="status">Učitavanje ECU arhive…</p></div>`,true)) +
        (pitClientModeOn()?'':panel('credits','Kupljeni krediti','<div id="creditPurchases">Učitavanje evidencije…</div>',true)) +
        panel('trend','Finansijsko kretanje',chart(s.trend,range),true) +
        `<div class="stColumns" data-st-layout="rankings">` + panel('makes','Najčešće servisirane marke',ranking(s.makes)) + panel('clients','Najaktivniji klijenti',ranking(s.active)) + `</div>` +
        panel('dtc','Najčešći kodovi grešaka',ranking(s.dtc)) +
        panel('tools','Alati i dobavljači ECU fajlova','<button class="secondary" data-load-tool-stats>Učitaj statistiku arhive</button><div data-tool-stats></div>') + `<section class="panel adDataPanel"><h3>Izvoz izveštaja</h3><div class="stExports"><button class="secondary" id="exportCsv">Izvoz CSV</button><button class="secondary" id="exportPdf">Izvoz PDF</button></div></section></div>`;
    bindStatsLayout($('#content .stPage'));
    if($('#creditPurchases')) renderCreditPurchases($('#creditPurchases'));
    bindFinanceCharts($('#content'));
    if(state.period === 'custom') { $('#fromDate').value = range.from; $('#toDate').value = range.to; }
    $('#content').querySelectorAll('[data-st-panel]').forEach(el => el.addEventListener('toggle', () => {try {localStorage.setItem('autodesk.stats.panel.' + el.dataset.stPanel, el.open?'1':'0');} catch {}}));
    if($('#toolEarningsCurrency')) {
        const out=$('#toolEarningsRows'), select=$('#toolEarningsCurrency');let archive=null;
        const active=()=>out.isConnected&&request===statsRequestSequence&&navigation===navSeq&&!pitClientModeOn();
        const render=()=>{if(active()&&archive!==null){out.innerHTML=toolEarningsHtml(earningRows,archive);out.setAttribute("aria-busy","false");}};
        out.onclick=e=>{const b=e.target.closest('[data-earning-tool]');if(!b||archive===null||pitClientModeOn())return;const k=b.dataset.earningTool;const group=toolEarnings(earningRows,archive)[k];if(!group)return;const orders=[...group.orders].sort((a,b)=>String(b.date||'').localeCompare(String(a.date||'')));const d=pitDialog(earningTools[k]+' · '+orders.length+' naloga',`<div class="earningSummary"><span>${esc(fd(range.from))} – ${esc(fd(range.to))}</span><strong class="${group.charged>group.spent?'positiveText':'negativeText'}">${orderMoney(group.charged-group.spent)} <small>zarada</small></strong></div><div class="earningOrderList">${orders.map((o,i)=>`<section class="earningOrderCard"><div class="earningOrderTop"><span class="subtle">${esc(fd(o.date))}</span><button type="button" class="secondary" data-earning-order="${i}">${esc(o.order_number)} ›</button></div><h3>${esc(o.vehicle_name||'')}</h3><div class="subtle">${esc(o.client_name||'')}</div><p class="earningDescription">${esc(o.description||'')}</p>${earningMoney(o.charged_amount,o.spent_amount)}</section>`).join('')||'<p class="subtle">Nema naloga u ovom periodu.</p>'}</div>`);d.classList.add('earningDetailsDialog');d.querySelectorAll('[data-earning-order]').forEach(btn=>btn.onclick=()=>{if(pitClientModeOn()){d.close();return;}const o=orders[Number(btn.dataset.earningOrder)];d.close();viewOrder(o.id);});};
        select.onchange=e=>{setDisplayCurrency(e.target.value);render();};
        (async()=>{try{let data=earningRows.length?await statsArchiveFor(earningRows[0]):[];if(data===null){data=[];for(const o of earningRows){if(!active())return;const files=await CloudSync.orderFileRequest(o,'LIST');const folder=String(o.id)+'_'+String(o.created_at||o.date||'').replace(/[^a-zA-Z0-9-]/g,'_');for(const f of files)data.push({...f,folder});}}if(!Array.isArray(data))throw Error('Arhiva nije dostupna.');archive=data;render();}catch(e){if(active()){out.textContent='Zarada po alatima nije dostupna: '+e.message;out.setAttribute('aria-busy','false');}}})();
    }
    const tools=$('[data-st-panel="tools"]');tools.querySelector('button').onclick=async()=>{const b=tools.querySelector('button'),out=tools.querySelector('[data-tool-stats]');b.disabled=true;out.textContent='Učitavanje arhive…';try{const rows=await api('/orders'+q);const all=rows.length?await CloudSync.orderFileRequest(rows[0],'ARCHIVE'):[];if(!tools.isConnected||pitClientModeOn())return;if(!Array.isArray(all))throw Error('Zbirni pregled arhive nije dostupan.');const folders=new Set(rows.map(o=>String(o.id)+'_'+String(o.created_at||o.date||'').replace(/[^a-zA-Z0-9-]/g,'_')));const counts=new Map();for(const x of all){if(!folders.has(x.folder))continue;const label=/mmf2$/i.test(x.name)?'FLEX · BVFiles':'FoxFlash · STGFiles';counts.set(label,(counts.get(label)||0)+1);}out.innerHTML=ranking([...counts].map(([name,count])=>({name,count})))+'<p class="subtle">Broj fajlova prema ekstenziji; procena, ne potvrđena evidencija alata.</p>';}catch(e){out.textContent=e.message;}finally{b.disabled=false;}};
    wirePeriod(next => { if(state.period==='custom')state.statsCustomRange=next;try{localStorage.setItem(prefKey,JSON.stringify({period:state.period,month:state.statsMonth,range:state.statsCustomRange}));}catch{} return statsPage(next); });
    $('#exportCsv').onclick = () => download('/export.csv' + q, 'autodesk-izvestaj.csv');
    $('#exportPdf').onclick = () => download('/export.pdf' + q, 'autodesk-izvestaj.pdf');
}

function orderPdfOptions(o,id) {
    AutoDeskPrint.preview('/orders/'+id+'/pdf');
}

async function download(url, name) {
    if(pitClientModeOn()&&!/^\/orders\/\d+\/pdf(?:\?|$)|^\/vehicles\/\d+\/history\.pdf(?:\?|$)/.test(url)){toast('Izvoz internih podataka nije dostupan u režimu za klijente.');return;}
    try {
        if (/^\/export\.pdf(?:\?|$)|^\/orders\/\d+\/pdf(?:\?|$)|^\/vehicles\/\d+\/history\.pdf(?:\?|$)/.test(url)) {
            AutoDeskPrint.preview(url);
            return;
        }
        const blob = await api(url);
        if (!(blob instanceof Blob)) throw Error('Izvoz nije vratio datoteku.');
        await NativeBridge.saveFile(name, blob);
    } catch (e) { toast(e.message); }
}

const DAILY_NAV_KEY = 'autodesk.dailyNav.v1';
const DAILY_NAV_DEFAULTS = ['dashboard','appointments','orders','vehicles'];
function dailyNavSettings(){
    const options=navItems.filter(([id])=>pitPageAllowed(id));
    let saved=DAILY_NAV_DEFAULTS;
    try {const v=JSON.parse(localStorage.getItem(DAILY_NAV_KEY));if(Array.isArray(v))saved=v;}catch{}
    const ids=[...new Set(saved.filter(id=>options.some(x=>x[0]===id)))].slice(0,4);
    return `<section class="panel mc-phone-settings"><h3>Donja navigacija na telefonu</h3><p class="subtle">Izaberi do četiri prečice i njihov redosled. Dugme Više je uvek dostupno. Raspored se pamti na ovom uređaju.</p><form id="dailyNavForm" class="daily-nav-form">${Array.from({length:4},(_,i)=>`<label>Pozicija ${i+1}<select data-daily-slot><option value="">Bez prečice</option>${options.map(([id,,name])=>`<option value="${id}" ${ids[i]===id?'selected':''}>${esc(name)}</option>`).join('')}</select></label>`).join('')}<p data-daily-error role="alert" class="subtle"></p><div class="formActions"><button type="button" class="secondary" data-reset>Podrazumevano</button><button type="submit" class="primary">Sačuvaj prečice</button></div></form></section>`;
}
function bindDailyNavSettings(){
    const form=$('#dailyNavForm');if(!form)return;
    const slots=[...form.querySelectorAll('select')];
    form.querySelector('[data-reset]').onclick=()=>slots.forEach((el,i)=>el.value=DAILY_NAV_DEFAULTS.filter(pitPageAllowed)[i]||'');
    form.onsubmit=e=>{e.preventDefault();const next=slots.map(el=>el.value).filter(Boolean);const error=form.querySelector('[data-daily-error]');if(new Set(next).size!==next.length){error.textContent='Izaberi različite prečice.';return;}try{localStorage.setItem(DAILY_NAV_KEY,JSON.stringify(next));}catch{error.textContent='Podešavanje nije moglo da se sačuva.';return;}error.textContent='';PitPolish.saved(form);renderNav();toast('Donja traka je sačuvana.','success');};
}

// Keep existing forms mounted when switching categories, including unsaved values.
let settingsCategory = 'appearance';
function organizeSettings(clientMode = false) {
    const root = $('#content');
    const panels = [...root.children];
    const groups = [
        ['appearance','Izgled i navigacija','Tema, prečice i početni ekran','<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 3v18"/></svg>'],
        ['workshop','Radionica','Podaci, valuta i radni nalozi','<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h16M6 20V9l6-5 6 5v11M9 20v-7h6v7"/></svg>'],
        ['privacy','Privatnost i nalog','Režim za klijente, lozinka i token','<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>'],
        ['data','Podaci i kopije','Sinhronizacija, uvoz i rezervne kopije','<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 7v5h-5M4 17v-5h5M5 9a8 8 0 0 1 13-4l2 3M19 15a8 8 0 0 1-13 4l-2-3"/></svg>'],
        ['system','Sistem','Ažuriranja i mrežni pristup','<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M19 5l-2 2M7 17l-2 2"/><circle cx="12" cy="12" r="7"/></svg>']
    ];
    const classify = panel => {
        if(panel.querySelector('#pitClientSwitch,#pwForm,#photoTokenForm')) return 'privacy';
        if(panel.querySelector('#settingsForm')) return 'workshop';
        if(panel.querySelector('#pitSupplementSync,#backupNow') || panel.querySelector('h3')?.textContent === 'Sinhronizacija baza') return 'data';
        if(panel.querySelector('#dailyNavForm,#pitDashForm,[data-theme-choice]')) return 'appearance';
        return 'system';
    };
    const shell=document.createElement('div'); shell.className='mc-settings';
    const activeGroups=groups.filter(([id])=>panels.some(p=>classify(p)===id));
    shell.innerHTML=`<div class="mc-settings-intro"><span><span class="mc-brand-word">Motor<span class="mc-brand-core">Core</span>OS</span> / Sistem</span><h2>Podešavanja</h2><p>Upravljajte aplikacijom, radionicom i podacima na jednom mestu.</p></div><div class="mc-settings-layout"><nav class="mc-settings-nav" aria-label="Kategorije podešavanja">${activeGroups.map(([id,title,desc,icon])=>`<button type="button" data-settings-category="${id}"><span class="mc-settings-icon" aria-hidden="true">${icon}</span><span><strong>${title}</strong><small>${desc}</small></span><span aria-hidden="true">›</span></button>`).join('')}</nav><div class="mc-settings-body">${activeGroups.map(([id,title,desc])=>`<section class="mc-settings-category" data-settings-panel="${id}"><div class="mc-settings-category-heading"><h3>${title}</h3><p>${desc}</p></div><div class="mc-settings-stack"></div></section>`).join('')}</div></div>`;
    root.append(shell);
    panels.forEach(panel=>shell.querySelector(`[data-settings-panel="${classify(panel)}"] .mc-settings-stack`).append(panel));
    function select(id){
        if(!activeGroups.some(g=>g[0]===id)) id=activeGroups[0][0];
        settingsCategory=id;
        shell.querySelectorAll('[data-settings-category]').forEach(b=>{if(b.dataset.settingsCategory===id)b.setAttribute('aria-current','true');else b.removeAttribute('aria-current');});
        shell.querySelectorAll('[data-settings-panel]').forEach(p=>p.hidden=p.dataset.settingsPanel!==id);
    }
    shell.querySelectorAll('[data-settings-category]').forEach(b=>b.onclick=()=>select(b.dataset.settingsCategory));
    select(settingsCategory);
}

async function settingsPage() {
    if(pitClientModeOn()){ $('#content').innerHTML=pitClientSettings()+pitDashboardSettings()+dailyNavSettings();bindPitClientSettings();bindPitDashboardSettings();bindDailyNavSettings();organizeSettings(true);return;}
    let backupsError = '';
    let [s, backups] = await Promise.all([api('/settings'), api('/backups').catch(e => { backupsError = e.message; return []; })]);
    
    $('#content').innerHTML = 
        `<section class="panel"><h3>Izgled aplikacije</h3><p class="subtle">Izaberite temu. Podešavanje se pamti na ovom uređaju.</p><div class="themeChoices" role="group" aria-label="Tema aplikacije">${[['dark','☾','Tamna'],['light','☀','Svetla'],['system','◐','Sistemska']].map(([v,i,l]) => `<button type="button" class="themeChoice" data-theme-choice="${v}" aria-pressed="${window.AutoDeskTheme?.get() === v}"><span class="themePreview ${v}" aria-hidden="true"><i></i><i></i><i></i></span><span class="themeLabel">${l}</span><span class="themeCheck" aria-hidden="true">✓</span></button>`).join('')}</div><div class="festiveSetting"><button type="button" id="festiveToggle" class="festiveCard" aria-label="Praznični efekti" aria-pressed="${window.MotorCoreFestive?.get() !== false}"><span class="festiveIcon" aria-hidden="true">❄</span><span class="festiveCopy"><strong>Praznični efekti</strong><small>Sneg i praznične lampice</small></span><span class="festiveState">${window.MotorCoreFestive?.get() !== false ? 'Uključeno' : 'Isključeno'}</span><span class="festiveSwitch" aria-hidden="true"><i></i></span></button><p class="subtle">Podešavanje se pamti na ovom uređaju.</p></div></section>` +
        dailyNavSettings() + pitClientSettings() + pitDashboardSettings() + `<section class="panel"><h3>Dodatna evidencija</h3><p class="subtle">Termini, predračuni i prijemi čuvaju se u privatnom GitHub repozitorijumu.</p><button class="secondary" id="pitSupplementSync">Osveži / sinhronizuj</button> <button class="secondary" id="pitSupplementExport">Izvezi JSON</button></section>` +
        `<section class="panel"><h3>Podaci radionice</h3>` +
        `<p class="subtle">Promena između RSD i EUR preračunava sve radne naloge i cene usluga po fiksnom kursu 1 EUR = 120 RSD. Iznosi se zaokružuju na dve decimale. Ostale valute nisu dostupne za konverziju bez definisanog kursa.</p>` +
        `<form id="settingsForm"><div class="formGrid">` +
        field('Naziv radionice', 'workshop_name', s.workshop_name || 'Auto Dijagnostika Lazarević') +
        `<div class="field"><label for="f_currency">Valuta</label><select id="f_currency" name="currency">${['RSD', 'EUR'].map(c => `<option value="${c}" ${c === (s.currency || 'RSD') ? 'selected' : ''}>${c}</option>`).join('')}</select></div>` +
        `<div class="field"><label for="f_date_format">Format datuma</label><select id="f_date_format" name="date_format">${[['DD.MM.YYYY', '13.11.2026'], ['YYYY-MM-DD', '2026-11-13']].map(([v, l]) => `<option value="${v}" ${v === (s.date_format || 'DD.MM.YYYY') ? 'selected' : ''}>${l}</option>`).join('')}</select></div>` +
        textArea('Podaci radionice (adresa, telefon, PIB… – svaki u novom redu, štampa se u zaglavlju PDF-a)', 'workshop_info', s.workshop_info) +
        `<div class="field full orderNumberSettings"><h4>Numeracija radnih naloga</h4><div class="orderNumberGrid"><div class="field"><label for="f_next_order_number">Sledeći broj radnog naloga (${esc(s.order_year)})</label><input id="f_next_order_number" name="next_order_number" type="number" min="1" step="1" required value="${esc(s.next_order_number)}"><input type="hidden" name="order_year" value="${esc(s.order_year)}"></div><div class="field"><label>Primer broja naloga</label><output class="orderNumberPreview" id="orderNumberPreview" for="f_next_order_number">RN-${esc(s.next_order_number)}/${esc(String(s.order_year))}</output></div></div><p class="subtle">Brojač se vodi posebno za svaku godinu. Promena broja zahteva internet.</p><button type="button" class="secondary" id="renumberOrders">Migracija numeracije dokumenata</button><p class="subtle">Pregled i rezervna kopija pre promene brojeva.</p></div>` +
        `</div><div class="formActions"><button class="primary">Sačuvaj podešavanja</button></div></form></section>` +
        `<section class="panel"><h3>GitHub fotografije</h3><p class="subtle" id="photoTokenStatus">Provera tokena…</p><form id="photoTokenForm"><div class="field"><label for="photoTokenInput">Novi GitHub token</label><input id="photoTokenInput" type="password" autocomplete="off" maxlength="512" required></div><div class="formActions"><button class="secondary" type="button" id="photoTokenRemove">Obriši token sa uređaja</button><button class="primary">Sačuvaj token</button></div></form><p class="subtle">Token se ne sinhronizuje. U pregledaču se čuva lokalno bez sistemske enkripcije.</p></section>` +
        `<section class="panel"><h3>Promena lozinke</h3><form id="pwForm"><div class="formGrid">` +
        field('Trenutna lozinka', 'current', '', 'password', true) + `<div></div>` +
        field('Nova lozinka (min. 6 znakova)', 'next', '', 'password', true) +
        field('Ponovite novu lozinku', 'next2', '', 'password', true) +
        `</div><div class="formActions"><button class="primary">Promeni lozinku</button></div></form></section>` +
        `<section class="panel"><h3>Baza podataka i rezervne kopije</h3>` +
        `<div class="ad-settings-group"><h4>Uvoz i izvoz baze</h4><p class="subtle">Preuzmite kompletnu evidenciju ili uvezite prethodno izvezenu JSON kopiju. Uvoz zamenjuje podatke na svim uređajima.</p><button class="secondary" id="exportAll" type="button">Izvezi JSON</button> <label class="secondary" style="display:inline-block;padding:10px;cursor:pointer">Uvezi JSON<input type="file" id="importAll" accept=".json,application/json" hidden></label></div>` +
        `<div class="ad-settings-group"><h4>Rezervne kopije</h4>` +
        `<div class="field"><label for="f_backup_days">Automatska rezervna kopija na svakih</label><select id="f_backup_days" name="backup_days" form="settingsForm">${[[1, '1 dan'], [7, '7 dana'], [15, '15 dana'], [30, '30 dana']].map(([v, l]) => `<option value="${v}" ${v === (Number(s.backup_days) || 30) ? 'selected' : ''}>${l}</option>`).join('')}</select></div>` +
        `<button type="submit" form="settingsForm" class="secondary">Sačuvaj interval kopiranja</button>` +
        (backupsError ? `<p class="notice">Rezervne kopije nisu dostupne: ${esc(friendlyError(backupsError))}</p>` : '') +
        `<p class="subtle">Automatska kopija se pravi pri otvaranju aplikacije kada od poslednje prođe izabrani broj dana (podrazumevano 30). Čuva se poslednjih 10 automatskih i do 30 ručnih kopija. Kopije ne sadrže fotografije; za potpunu privatnu kopiju koristite „Izvezi JSON“ iznad.</p>` +
        `<button class="primary" id="backupNow">+ Napravi rezervnu kopiju</button>` +
        `<div id="backupsList" style="margin-top:20px">${backups.map(b => `<div class="toolbar"><span>${esc(new Date(b.ts).toLocaleString('sr-Latn-RS', { dateStyle: 'medium', timeStyle: 'short' }))} <small class="muted">· ${b.kind === 'auto' ? 'automatska' : b.kind === 'pre-restore' ? 'pre vraćanja' : 'ručna'}</small></span><span style="display:flex;gap:8px;flex-wrap:wrap"><button class="secondary" data-backup="${esc(b.name)}">Preuzmi</button><button class="secondary" data-restore="${esc(b.name)}">Vrati</button><button class="danger" data-delbackup="${esc(b.name)}">Obriši</button></span></div>`).join('') || '<p class="muted">Nema rezervnih kopija.</p>'}</div>` +
        `<p class="notice">Sačuvajte preuzetu kopiju na bezbednom mestu. Uvoz kompletne evidencije zamenjuje podatke u oblaku.</p></div></section>` +
        `<section class="panel"><h3>Mrežni pristup i čuvanje podataka</h3>` +
        `<p class="subtle">Aplikacija je objavljena na GitHub Pages, a podaci se sinhronizuju preko Firebase Firestore baze. Za sinhronizaciju je potreban internet.</p></section>`;
        
    $('#festiveToggle')?.addEventListener('click', e => {const festive=window.MotorCoreFestive;if(!festive)return;festive.set(!festive.get());e.currentTarget.setAttribute('aria-pressed',String(festive.get()));e.currentTarget.querySelector('.festiveState').textContent=festive.get()?'Uključeno':'Isključeno';});
    bindPitClientSettings();
    bindPitDashboardSettings();
    bindDailyNavSettings();
    $('#pitSupplementSync')?.addEventListener('click',()=>PitWorkshop.manualSync().catch(e=>toast(e.message)));
    $('#pitSupplementExport')?.addEventListener('click',()=>PitWorkshop.exportData().catch(e=>toast(e.message)));
    const refreshPhotoToken = async () => {
        const status = $('#photoTokenStatus');
        if (!status) return;
        try { status.textContent = await CloudSync.hasPhotoToken() ? 'Token je sačuvan na ovom uređaju.' : 'Token nije sačuvan.'; }
        catch (e) { status.textContent = 'Skladište tokena nije dostupno: ' + e.message; }
    };
    $('#photoTokenForm').onsubmit = async e => {
        e.preventDefault();
        try { await CloudSync.setPhotoToken($('#photoTokenInput').value); PitPolish.saved(e.target); $('#photoTokenInput').value = ''; await refreshPhotoToken(); toast('Token je sačuvan.'); } catch (err) { toast(err.message); }
    };
    $('#photoTokenRemove').onclick = async () => {
        try { await CloudSync.clearPhotoToken(); $('#photoTokenInput').value = ''; await refreshPhotoToken(); toast('Token je uklonjen sa uređaja.'); } catch (err) { toast(err.message); }
    };
    refreshPhotoToken();
    window.AutoDeskCatalogs?.mount(document.getElementById('content'));
    window.AutoDeskUpdates?.mount(document.getElementById('content'));
    organizeSettings();
    $('#f_next_order_number').addEventListener('input', e => {
        const n = e.target.valueAsNumber;
        $('#orderNumberPreview').textContent = Number.isSafeInteger(n) && n > 0 ? `RN-${n}/${String(s.order_year)}` : '—';
    });
    const renumber = $('#renumberOrders');
    if (renumber) renumber.onclick = async () => {
        renumber.disabled=true;
        try {
            const [orders,quotes]=await Promise.all([api('/orders/renumber'),PitWorkshop.previewQuoteMigration()]);
            const section=(label,p,k)=>`<section class="mcMigrationSection"><header><h3>${label}</h3><span class="subtle">${p.done?'Migracija je već izvršena.':p.plan.length+' '+(p.plan.length%100>=11&&p.plan.length%100<=14?'dokumenata':p.plan.length%10===1?'dokument':p.plan.length%10>=2&&p.plan.length%10<=4?'dokumenta':'dokumenata')}</span></header>${p.done?'':p.plan.length?`<div class="mcMigrationTable" tabindex="0" aria-label="Pregled: ${label}"><table><thead><tr><th>Datum</th><th>Stari broj</th><th>Novi broj</th></tr></thead><tbody>${p.plan.map(x=>`<tr><td>${esc(x.date)}</td><td>${esc(x.old||'—')}</td><td><strong>${esc(x.new)}</strong></td></tr>`).join('')}</tbody></table></div><div class="mcMigrationActions"><button type="button" class="secondary" data-migrate="${k}">Potvrdi migraciju</button></div>`:'<p class="subtle">Nema dokumenata za migraciju.</p>'}</section>`;
            const d=pitDialog('Migracija numeracije', '<p class="subtle mcMigrationIntro">Brojevi se menjaju od 2026. godine. Ranije poslati PDF dokumenti ostaju nepromenjeni. Dve evidencije se migriraju zasebno.</p>'+section('Radni nalozi',orders,'orders')+section('Predračuni',quotes,'quotes'));
            d.classList.add('mcMigrationDialog');
            d.querySelectorAll('[data-migrate]').forEach(btn=>btn.onclick=async()=>{btn.disabled=true;try{if(!await confirmInApp('Potvrdite promenu brojeva i izradu rezervne kopije.')){btn.disabled=false;return;}if(btn.dataset.migrate==='orders')await send('/orders/renumber','POST',{...orders,confirm:true});else await PitWorkshop.migrateQuotes(quotes);btn.textContent='Migracija završena';toast('Migracija završena.');}catch(e){toast(e.message);btn.disabled=false;}});
            d.addEventListener('close',()=>navigate('settings',true),{once:true});
        }catch(e){toast(e.message);}finally{renumber.disabled=false;}
    };
    $('#settingsForm').onsubmit = async e => {
        e.preventDefault();
        try {
            const payload = Object.fromEntries(new FormData(e.target).entries());
            if (Number(payload.next_order_number) === s.next_order_number) { delete payload.next_order_number; delete payload.order_year; }
            if (payload.currency !== s.currency) {
                if (!await confirmInApp('Svi postojeći iznosi u radnim nalozima i cenovniku biće trajno preračunati po kursu 1 EUR = 120 RSD. Zaokruživanje može uticati na iznose pri ponovnoj konverziji. Preporučuje se rezervna kopija. Nastaviti?')) return;
                await api('/backups', { method: 'POST' });
                payload.confirm_conversion = true;
            }
            await send('/settings', 'PUT', payload);
            PitPolish.saved(e.target);
            state.currency = payload.currency;
            state.dateFormat = payload.date_format === 'YYYY-MM-DD' ? 'YYYY-MM-DD' : 'DD.MM.YYYY';
            toast('Podešavanja sačuvana. Iznosi i valuta su ažurirani u celoj aplikaciji.');
            await navigate('settings');
        } catch (err) {
            toast(err.message);
        }
    };
    
    $('#exportAll').onclick = async () => { try { const blob=await LocalAPI.exportAll(); await NativeBridge.saveFile('autodesk-evidencija.json', blob); } catch(e){toast(e.message);} };
    $('#importAll').onchange = async e => { const file=e.target.files[0]; if(!file || !await confirmInApp('Uvoz će zameniti postojeću evidenciju na svim uređajima. Nastaviti?'))return; try { await LocalAPI.restore(file); toast('Podaci su uvezeni.'); await navigate('settings'); }catch(err){toast(err.message);} };
    $('#pwForm').onsubmit = async e => {
        e.preventDefault();
        const f = Object.fromEntries(new FormData(e.target).entries());
        if (f.next !== f.next2) return toast('Nove lozinke se ne poklapaju.');
        try {
            await CloudSync.changePassword(f.current, f.next);
            e.target.reset();
            PitPolish.saved(e.target);
            toast('Lozinka je promenjena.');
        } catch (err) {
            toast(err.message);
        }
    };

    const backupInfo=document.createElement('p');backupInfo.className='subtle';const latest=backups.map(b=>Number(new Date(b.ts))).filter(Number.isFinite).sort((a,b)=>b-a)[0];backupInfo.textContent='Poslednja rezervna kopija: '+(latest?new Date(latest).toLocaleString('sr-Latn-RS'):'Nema dostupnih podataka');$('#backupsList').before(backupInfo);
    $('#backupNow').onclick = async () => {
        try {
            await api('/backups', { method: 'POST' });
            toast('Rezervna kopija napravljena.');
            settingsPage();
        } catch (e) {
            toast(e.message);
        }
    };
    
    document.querySelectorAll('[data-backup]').forEach(b => b.onclick = () => download('/backups/' + encodeURIComponent(b.dataset.backup), b.dataset.backup + '.json'));
    document.querySelectorAll('[data-restore]').forEach(b => b.onclick = async () => {
        if (!await confirmInApp('Vratiti evidenciju iz ove kopije? Trenutno stanje se prvo čuva kao kopija „pre vraćanja“.')) return;
        try {
            await send('/backups/restore', 'POST', { name: b.dataset.restore });
            toast('Evidencija je vraćena iz kopije.');
            await navigate('dashboard');
        } catch (e) { toast(e.message); }
    });
    document.querySelectorAll('[data-delbackup]').forEach(b => b.onclick = async () => {
        if (!await confirmInApp('Obrisati ovu rezervnu kopiju?')) return;
        try { await api('/backups/' + encodeURIComponent(b.dataset.delbackup), { method: 'DELETE' }); settingsPage(); } catch (e) { toast(e.message); }
    });
}

function loginScreen() {
    const splash = $('#boot');
    document.body.innerHTML = `<div class="loginWrap"><div class="loginBox"><div class="brand"><img class="brandLogo" src="./assets/images/logo-mark.png" alt=""><div><strong translate="no">Auto dijagnostika <em>Lazarević</em></strong><small>Evidencija</small></div></div><h2>Prijava</h2><p>Prijavite se svojim nalogom.</p><form id="loginForm"><div class="field"><label>Email</label><input id="email" type="email" required autocomplete="username"></div><div class="field"><label>Lozinka</label><input id="password" type="password" required autocomplete="current-password"></div><button class="primary">Prijavi se</button></form><p><button type="button" class="secondary" id="resetPw">Zaboravljena lozinka?</button></p><p><a class="ad-download-login" href="./downloads.html">↓ Preuzimanje aplikacije i uputstva</a></p><p id="loginError" style="color:var(--red)"></p></div></div>`;
    if (splash) { document.body.append(splash); hideBoot(); }
    if (!CloudSync.ready) $('#loginError').textContent = 'Firebase nije dostupan. Proverite internet vezu i osvežite stranicu.';
    $('#resetPw').onclick = async () => {
        try {
            await CloudSync.resetPassword($('#email').value.trim());
            $('#loginError').style.color = 'var(--green)';
            $('#loginError').textContent = 'Poslat je email za postavljanje nove lozinke.';
        } catch (e) { $('#loginError').style.color = 'var(--red)'; $('#loginError').textContent = e.message; }
    };
    $('#loginForm').onsubmit = async e => {
        e.preventDefault();
        try { await CloudSync.login($('#email').value.trim(), $('#password').value); location.reload(); }
        catch (err) { $('#loginError').style.color = 'var(--red)'; $('#loginError').textContent = err.message; }
    };
}

async function init() {
    setBoot('Provera prijave…');
    const current=await CloudSync.waitForAuth();
    if (!current || current.uid!==window.AUTODESK_FIREBASE_CONFIG.ownerUid) {
        clearBootTimers();
        loginScreen();
        return;
    }
    setBoot('Učitavanje podataka…');
    const updateDateTime = () => {
        const now = new Date();
        const weekday = now.toLocaleDateString('sr-Latn-RS', { weekday: 'long' });
        $('#todayWeekday').textContent = weekday.charAt(0).toUpperCase() + weekday.slice(1);
        $('#todayDate').textContent = now.toLocaleDateString('sr-Latn-RS', { day: 'numeric', month: 'long' }).replace(/(\p{L})/u, letter => letter.toLocaleUpperCase('sr-Latn-RS'));
        $('#todayTime').textContent = now.toLocaleTimeString('sr-Latn-RS', { hour: '2-digit', minute: '2-digit', hour12: false });
    };
    let clockTimer;
    const syncClock = () => {
        clearTimeout(clockTimer);
        updateDateTime();
        clockTimer = setTimeout(syncClock, 1000 - (Date.now() % 1000));
    };
    syncClock();
    document.addEventListener('visibilitychange', () => { if (!document.hidden) syncClock(); });
    window.addEventListener('focus', syncClock);
    window.addEventListener('pageshow', syncClock);

    $('#quickOrder').onclick = async () => {
        try {
            await loadBase();
            orderForm();
        } catch (e) {
            toast(e.message);
        }
    };
    
    $('#logout').onclick = async () => {
        if (!await PitPolish.allowLeave(document)) return;
        if (LocalAPI.status().pending || PrivateCache.pendingCount()) { toast('Prvo sinhronizujte lokalne izmene.'); return; }
        await CloudSync.logout();
        location.reload();
    };
    
    PitPolish.init();
    syncStatus();
    $('#pitCommand').onclick = openPitCommand;
    $('#pit5Privacy').onclick=async()=>{if(pitClientModeOn()||!await PitPolish.allowLeave(document.querySelector('#content')))return;if(await confirmInApp('Uključiti Režim za klijente? Interni podaci i izmene biće nedostupni. Isključuje se u Podešavanjima.')){localStorage.setItem('pitClientMode','1');await navigate('dashboard');}};
    document.addEventListener('keydown',e=>{if(e.altKey&&e.key.toLowerCase()==='n'&&!pitClientModeOn()&&!document.querySelector('dialog[open]')&&$('#modal').classList.contains('hidden')&&state.renderedPage){e.preventDefault();$('#quickOrder').click();}});

    document.addEventListener('keydown', e => { if (!matchMedia('(max-width:760px)').matches && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k' && !e.altKey && !document.querySelector('dialog[open]') && $('#modal').classList.contains('hidden') && state.renderedPage) { e.preventDefault(); openPitCommand(); } });
    initCompactSidebar();
    const menuBtn = $('#menuBtn');
    const sidebar = $('#sidebar');
    const menuBackdrop = $('#menuBackdrop');
    menuBtn.onclick = () => setMenuOpen(!sidebar.classList.contains('open'));
    menuBackdrop.onclick = () => setMenuOpen(false);
    document.addEventListener('keydown', e => {
        if (e.key !== 'Escape' || document.querySelector('dialog[open]')) return;
        if (!$('#modal').classList.contains('hidden')) { closeModal(); }
        else if (sidebar.classList.contains('open')) setMenuOpen(false);
    });
    history.replaceState({ page: 'dashboard' }, '');
    window.addEventListener('popstate', onPopState);
    try {
        const cap = window.Capacitor, capApp = cap?.isNativePlatform?.() && cap.Plugins?.App;
        if (capApp?.addListener) capApp.addListener('backButton', () => { if (!handleNativeBack()) capApp.exitApp(); });
    } catch (e) { console.warn('Dugme „nazad“ nije povezano:', e.message); }
    await navigate('dashboard');
    hideBoot();
    
    if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
    
    PrivateCache.flush().catch(e => toast(e.message));
    LocalAPI.autoBackup().catch(e => console.warn('Automatska kopija nije napravljena:', e.message));

    // Povremena provera oblaka (jedno čitanje) i prikaz stanja veze.
    let cloudCheckRunning = false;
    setInterval(async () => { if (cloudCheckRunning || document.hidden || !navigator.onLine) return; cloudCheckRunning = true; try { if(LocalAPI.status().pending) await LocalAPI.refresh(); else await api('/settings'); } catch (e) { /* stanje se prikazuje ispod */ } finally { cloudCheckRunning = false; } syncStatus(); }, 60000);
    window.addEventListener('online', () => LocalAPI.refresh().then(syncStatus, syncStatus));
    window.addEventListener('offline', syncStatus);
    window.addEventListener('autodesk-private-sync', syncStatus);
}

init().catch(bootFail);

function pitDialog(title, html){
 const d=document.createElement('dialog');d.className='pitDialog';d.setAttribute('aria-labelledby','pitDialogTitle');d.innerHTML=`<div class="pitDialogHead"><div><span class="pitEyebrow">AUTODESK</span><h2 id="pitDialogTitle">${esc(title)}</h2></div><button class="pitClose" type="button" aria-label="Zatvori" data-close>✕</button></div><div class="pitDialogBody">${html}</div>`;document.body.append(d);d.querySelector('[data-close]').onclick=()=>PitPolish.requestClose(d);d.addEventListener('cancel',e=>{e.preventDefault();PitPolish.requestClose(d);});d.addEventListener('close',()=>d.remove(),{once:true});d.showModal();return d;
}
const pitNorm=s=>String(s??'').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/đ/g,'dj');
async function openPitCommand(){
 if(document.querySelector('dialog[open]')||!$('#modal').classList.contains('hidden')||!state.renderedPage)return;
 const d=pitDialog('Globalna pretraga', `<div class="pitSearchField"><span aria-hidden="true">⌕</span><input type="search" placeholder="Nalog, VIN, klijent, ECU, alat…" aria-label="Globalna pretraga" autocomplete="off"><button type="button" data-clear aria-label="Obriši pretragu">×</button></div><div class="pitSearchFilters" aria-label="Kategorije pretrage"></div><div class="pitSearchStatus" aria-live="polite"></div><div class="pitResults"></div>`);
 d.classList.add('pitSearchDialog');
 const input=d.querySelector('input'), out=d.querySelector('.pitResults'), filters=d.querySelector('.pitSearchFilters'), status=d.querySelector('.pitSearchStatus');let records=[], loading=true, failed=false, category='all';
 const searchIcon=paths=>`<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false" style="display:block;flex-shrink:0">${paths}</svg>`;
 const groups=[
 ['order','Radni nalozi',searchIcon('<rect x="8" y="3" width="8" height="4" rx="1"/><path d="M16 5h3a2 2 0 0 1 2 2v13a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7a2 2 0 0 1 2-2h3M9 11h7M9 15h7M9 18h7M6 11h.01M6 15h.01M6 18h.01"/>')],
 ['vehicle','Vozila',searchIcon('<path d="m5 10 1.5-5h11L19 10M5 10h14a2 2 0 0 1 2 2v5H3v-5a2 2 0 0 1 2-2ZM5 17v2M19 17v2M7 13.5h1M16 13.5h1"/>')],
 ['client','Klijenti',searchIcon('<circle cx="12" cy="7" r="4"/><path d="M4 21v-2a6 6 0 0 1 6-6h4a6 6 0 0 1 6 6v2"/>')]
 ];
 const historyKey='ad-search-history:'+ (CloudSync.currentUser()?.uid||'')+':'+pitClientModeOn();
 const recent=()=>{if(pitClientModeOn())return [];try{return JSON.parse(localStorage.getItem(historyKey)||'[]').filter(x=>typeof x==='string').slice(0,5);}catch{return [];}};
 const remember=()=>{const q=input.value.trim();if(q&&!pitClientModeOn())try{localStorage.setItem(historyKey,JSON.stringify([q,...recent().filter(x=>x!==q)].slice(0,5)));}catch{}};
 const highlight=(value,terms)=>{const text=String(value??'');const pattern=terms.map(t=>t.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|');if(!pattern)return esc(text);const re=new RegExp('('+pattern+')','gi');return text.split(re).map((part,i)=>i%2?'<mark class="ad-search-hit">'+esc(part)+'</mark>':esc(part)).join('');};
 const compact=s=>pitNorm(s).replace(/[^a-z0-9]/g,'');
 function render(){
   const q=pitNorm(input.value.trim()), terms=q.split(/\s+/).filter(Boolean);
   const matches=q?records.filter(x=>{const hay=x.hay;return terms.every(t=>hay.includes(t))||(compact(q)&&[x.label,x.extra].some(v=>compact(v).includes(compact(q))));}):[];
   const score=x=>{const label=pitNorm(x.label);return label===q?0:label.startsWith(q)?1:label.includes(q)?2:3;};
   matches.sort((a,b)=>score(a)-score(b));
   filters.replaceChildren();
   for(const [key,label] of [['all','Sve'],...groups]){const btn=document.createElement('button');btn.type='button';btn.className='pitSearchFilter';btn.setAttribute('aria-pressed',String(category===key));btn.textContent=label+(q?' · '+(key==='all'?matches.length:matches.filter(x=>x.kind===key).length):'');btn.onclick=()=>{category=key;render();filters.querySelector('[aria-pressed="true"]')?.focus();};filters.append(btn);}
   const visible=matches.filter(x=>category==='all'||x.kind===category);out.replaceChildren();
   status.textContent=loading?'Učitavanje evidencije…':failed?'Evidencija trenutno nije dostupna.':!q?'Pretražite evidenciju naloga, vozila i klijenata.':visible.length?`${visible.length} ${srCount(visible.length,'rezultat','rezultata','rezultata')}`:'Nema rezultata za unetu pretragu.';
   d.querySelector('[data-clear]').hidden=!input.value;
   if(!q&&recent().length){const section=document.createElement('section');section.className='pitSearchGroup';section.innerHTML='<h3>Poslednje pretrage</h3>';for(const term of recent()){const b=document.createElement('button');b.className='secondary';b.textContent=term;b.onclick=()=>{input.value=term;render();input.focus();};const row=document.createElement('div');row.className='pitSearchHistoryRow';b.type='button';const remove=document.createElement('button');remove.type='button';remove.className='pitSearchHistoryRemove';remove.textContent='×';remove.setAttribute('aria-label','Obriši iz istorije: '+term);remove.title='Obriši iz istorije';remove.onclick=e=>{e.stopPropagation();try{localStorage.setItem(historyKey,JSON.stringify(recent().filter(x=>x!==term)));}catch{}render();input.focus();};row.append(b,remove);section.append(row);}const clear=document.createElement('button');clear.className='ghost';clear.textContent='Obriši istoriju';clear.onclick=()=>{try{localStorage.removeItem(historyKey);}catch{}render();};section.append(clear);out.append(section);}
   for(const [key,label,mark] of groups){const rows=visible.filter(x=>x.kind===key);if(!rows.length)continue;const section=document.createElement('section');section.className='pitSearchGroup';const heading=document.createElement('h3');heading.textContent=label;section.append(heading);for(const x of rows.slice(0,40)){const b=document.createElement('button');b.type='button';b.className='pitResult';b.innerHTML=`<span class="pitSearchMark" aria-hidden="true">${mark}</span><span class="pitSearchCopy"><strong>${highlight(x.label,terms)}</strong><small>${highlight(x.sub,terms)}</small></span><span class="pitSearchArrow" aria-hidden="true">›</span>`;b.onclick=()=>{remember();d.close();x.run();};section.append(b);}if(rows.length>40){const hint=document.createElement('small');hint.className='subtle';hint.textContent='Prikazano 40 rezultata. Precizirajte pretragu.';section.append(hint);}out.append(section);}
 }
 d.querySelector('[data-clear]').onclick=()=>{input.value='';category='all';render();input.focus();};
 d.addEventListener('close',remember);input.oninput=render;input.onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();out.querySelector('button')?.click();}if(e.key==='ArrowDown'){e.preventDefault();out.querySelector('button')?.focus();}};
 out.onkeydown=e=>{if(!['ArrowDown','ArrowUp'].includes(e.key))return;const buttons=[...out.querySelectorAll('button')],i=buttons.indexOf(document.activeElement);if(i<0)return;e.preventDefault();if(e.key==='ArrowUp'&&i===0)input.focus();else buttons[Math.max(0,Math.min(buttons.length-1,i+(e.key==='ArrowDown'?1:-1)))]?.focus();};render();input.focus();
 try{const [clients,vehicles,orders]=await Promise.all([api('/clients'),api('/vehicles'),api('/orders')]);const vehicleIndex=new Map(vehicles.map(v=>[String(v.id),v])),clientIndex=new Map(clients.map(c=>[String(c.id),c])),owner=CloudSync.currentUser()?.uid,toolCache=!pitClientModeOn()&&owner?orderToolCache(owner):{};records=[...clients.map(c=>({kind:'client',label:c.name,sub:pitClientModeOn()?'Klijent':(c.phone||'Klijent'),extra:pitClientModeOn()?'':c.phone,run:()=>navigate('orders',false,false,{client_id:c.id})})),...vehicles.map(v=>({kind:'vehicle',label:formatVehicle({...v,registration:''}),sub:[String(v.registration||'').trim()||String(v.vin||'').trim(),clientIndex.get(String(v.client_id))?.name].filter(Boolean).join(' · '),extra:[v.registration,v.vin].filter(Boolean).join(' '),run:()=>Workspace31.vehicleProfile(v.id)})),...orders.map(o=>{const v=vehicleIndex.get(String(o.vehicle_id));const registration=String(o.vehicle_registration||v?.registration||'').trim(),vin=String(o.vehicle_vin||v?.vin||'').trim();const name=[o.vehicle_make||v?.make,o.vehicle_model||v?.model].filter(Boolean).join(' ')||String(o.vehicle_name||'').split(' · ')[0];return {kind:'order',label:o.order_number,sub:[name,o.client_name,registration||vin].filter(Boolean).join(' · '),extra:[o.description,registration,vin,...(pitClientModeOn()?[]:[o.complaint,o.dtc_codes,o.ecu_make,o.ecu_model,o.ecu_hw,o.ecu_sw,toolCache[orderToolFolder(o)]?.sig===orderToolSignature(o)?earningTools[toolCache[orderToolFolder(o)]?.kind]:null])].filter(Boolean).join(' '),run:()=>viewOrder(o.id)};})].map(x=>({...x,hay:pitNorm([x.label,x.sub,x.extra].join(' '))}));}catch{failed=true;}finally{loading=false;if(d.open)render();}
}
function pitDashboardEntries(){return [['workflow','Tok radnih naloga','.pitWorkflow','Statusi aktivnih naloga'],['calendar','Kalendar termina','.pit5-dash-calendar','Predstojeći zakazani termini'],['shortcuts','Brze prečice','.dashShortcutSection','Direktan pristup funkcijama'],['hero','Dnevni pregled','.hero','Dnevni promet i grafikon'],['kpis','Mesečni pokazatelji','.kpis','Finansije, vozila i klijenti'],['plan','Obaveštenja i nedavni nalozi','.pit5-dash-extra','Predstojeći termini, licence i poslednji pregledani nalozi']].filter(x=>!pitClientModeOn()||!['plan','calendar'].includes(x[0]));}
function pitDashboardHidden(){try{const x=JSON.parse(localStorage.getItem('pitDashHidden')||'[]');return Array.isArray(x)?x:[];}catch{return [];}}
function pitDashboardOrder(){try{const x=JSON.parse(localStorage.getItem('pitDashOrder')||'[]');return Array.isArray(x)?x:[];}catch{return [];}}
function orderedDashEntries(){const all=pitDashboardEntries(),ids=pitDashboardOrder();return [...ids.map(id=>all.find(x=>x[0]===id)).filter(Boolean),...all.filter(x=>!ids.includes(x[0]))];}
function setupPitDashboard(){const hidden=pitDashboardHidden(),root=$('#content'),items=orderedDashEntries().map(([id,,selector])=>[id,root.querySelector(selector)]).filter(x=>x[1]);for(const [id,el] of items)el.classList.toggle('pitDashHidden',hidden.includes(id));const anchor=root.querySelector('.dashIntro');if(anchor){let pos=anchor;for(const [,el] of items){pos.after(el);pos=el;}}}
function pitDashboardSettings(){const hidden=pitDashboardHidden();return `<section class="panel pitDashSettings"><div class="pitEyebrow">PERSONALIZACIJA</div><h3>Prikaz dashboarda</h3><p class="subtle">Uključite željene celine i prevucite ih za promenu redosleda. Izbor se pamti na ovom uređaju.</p><form id="pitDashForm"><div class="pitDashGrid">${orderedDashEntries().map(([id,label,,desc])=>`<div class="pit5-dash-option" data-dash-id="${id}"><button type="button" class="stGrip pitDashGrip" aria-label="Prevuci ${label}" title="Prevuci za promenu redosleda"><svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">${[6,12,18].map(y=>`<circle cx="9" cy="${y}" r="1.6"/><circle cx="15" cy="${y}" r="1.6"/>`).join('')}</svg></button><label class="pitDashChoice"><span><strong>${label}</strong><small>${desc}</small></span><input type="checkbox" role="switch" value="${id}" ${hidden.includes(id)?'':'checked'}><span class="pitSwitch" aria-hidden="true"></span></label></div>`).join('')}</div><div class="formActions"><button type="button" class="secondary" id="pitDashReset">Vrati podrazumevano</button><button class="primary" type="submit">Sačuvaj prikaz</button></div></form></section>`;}
function bindPitDashboardSettings(){const form=$('#pitDashForm');if(!form)return;const grid=form.querySelector('.pitDashGrid');let drag=null,frame=0;
function finish(cancel=false){if(!drag)return;cancelAnimationFrame(frame);const d=drag;drag=null;if(cancel)d.order.forEach(row=>grid.append(row));d.row.classList.remove('stDragging');d.ghost.remove();if(grid.hasPointerCapture(d.pointer))grid.releasePointerCapture(d.pointer);}
function move(){if(!drag)return;const d=drag;d.ghost.style.left=(d.x+12)+'px';d.ghost.style.top=(d.y+12)+'px';const target=document.elementFromPoint(d.x,d.y)?.closest('[data-dash-id]');if(!target||target===d.row||target.parentElement!==grid)return;const rows=[...grid.children];const from=rows.indexOf(d.row),to=rows.indexOf(target);if(d.lastTarget===target)return;d.lastTarget=target;from<to?target.after(d.row):target.before(d.row);}
function tick(){if(!drag)return;if(!grid.isConnected){finish(true);return;}const delta=drag.y<75?-12:drag.y>innerHeight-75?12:0;if(delta){let el=grid.parentElement;while(el&&el!==document.body&&!(el.scrollHeight>el.clientHeight&&/auto|scroll/.test(getComputedStyle(el).overflowY)))el=el.parentElement;if(el&&el!==document.body)el.scrollTop+=delta;else window.scrollBy(0,delta);move();}frame=requestAnimationFrame(tick);}
for(const row of grid.children){const h=row.querySelector('.pitDashGrip');h.onpointerdown=e=>{if(e.button!==0||drag)return;e.preventDefault();const ghost=document.createElement('div');ghost.className='stDragGhost';ghost.textContent=row.querySelector('strong').textContent;document.body.append(ghost);drag={row,ghost,pointer:e.pointerId,x:e.clientX,y:e.clientY,order:[...grid.children]};grid.setPointerCapture(e.pointerId);row.classList.add('stDragging');move();frame=requestAnimationFrame(tick);};h.onkeydown=e=>{if(!['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(e.key))return;e.preventDefault();const prev=['ArrowUp','ArrowLeft'].includes(e.key),other=prev?row.previousElementSibling:row.nextElementSibling;if(other){prev?other.before(row):other.after(row);h.focus();}};}
grid.onpointermove=e=>{if(drag?.pointer!==e.pointerId)return;drag.x=e.clientX;drag.y=e.clientY;const target=document.elementFromPoint(drag.x,drag.y)?.closest('[data-dash-id]');if(target===drag.row||!target)drag.lastTarget=null;move();};grid.onpointerup=e=>{if(drag?.pointer===e.pointerId)finish();};grid.onpointercancel=()=>finish(true);grid.onlostpointercapture=()=>finish(true);
form.onsubmit=e=>{e.preventDefault();try{const ids=[...grid.children].map(x=>x.dataset.dashId);const hidden=pitDashboardHidden().filter(x=>!ids.includes(x));localStorage.setItem('pitDashHidden',JSON.stringify([...hidden,...[...form.querySelectorAll('input:not(:checked)')].map(x=>x.value)]));localStorage.setItem('pitDashOrder',JSON.stringify([...ids,...pitDashboardOrder().filter(x=>!ids.includes(x))]));PitPolish.saved(form);toast('Prikaz dashboarda je sačuvan.','success');}catch{toast('Podešavanje nije moglo da se sačuva.');}};$('#pitDashReset').onclick=()=>{form.querySelectorAll('input').forEach(x=>x.checked=true);for(const [id] of pitDashboardEntries()){const row=[...grid.children].find(x=>x.dataset.dashId===id);if(row)grid.append(row);}form.requestSubmit();};}


// Uživo označi neispravan VIN u formama (vozila i novo vozilo u radnom nalogu).
document.addEventListener('input', e => {
    const el = e.target;
    if (!el?.matches?.('input[name="vin"], input[name="nv_vin"], input[data-vin]')) return;
    const bad = vinInvalid(el.value);
    el.classList.toggle('vin-invalid-input', bad);
    el.setCustomValidity(bad ? VIN_MSG : '');
    el.title = bad ? VIN_MSG + ' Upisano: ' + vinClean(el.value).length + '.' : '';
});

// Evidencija kupovina je u EUR, nezavisno od valute radnih naloga.
async function renderCreditPurchases(root){
    if(!root?.isConnected||pitClientModeOn())return;
    const names={bv:'BV-Files',stg:'STG-Files'}, rates={bv:100,stg:600};
    const eur=c=>(c/100).toLocaleString('sr-Latn-RS',{minimumFractionDigits:2,maximumFractionDigits:2})+' EUR';
    let rows, year=root.dataset.year??today().slice(0,4);
    try{rows=await api('/credit-purchases');}catch(e){root.textContent=e.message;return;}
    if(!root.isConnected||pitClientModeOn())return;
    const years=[...new Set([today().slice(0,4),...rows.map(r=>r.date.slice(0,4))])].sort().reverse();
    if(year&&!years.includes(year))year=today().slice(0,4);
    root.dataset.year=year;
    function render(){
        const selected=rows.filter(r=>!year||r.date.startsWith(year+'-')).sort((a,b)=>b.date.localeCompare(a.date)||b.id-a.id);
        const sum=(a,k)=>a.reduce((n,r)=>n+r[k],0);
        root.innerHTML=`<div class="credit-toolbar"><label>Godina <select data-credit-year><option value="">Sve godine</option>${years.map(y=>`<option ${year===y?'selected':''}>${esc(y)}</option>`).join('')}</select></label><button class="primary" data-credit-new>+ Nova kupovina</button></div><div class="credit-summary">${Object.keys(names).map(k=>{const a=selected.filter(r=>r.provider===k),q=sum(a,'quantity'),c=sum(a,'cents');return `<article class="panel"><div class="credit-brand"><h4>${names[k]}</h4><img src="./assets/images/tool-logos/${k==='bv'?'bvfiles.webp':'stgfiles-logo.webp'}" alt="" draggable="false"></div><small>Kupljeno kredita</small><strong>${q}</strong><small>Ukupno potrošeno</small><strong>${eur(c)}</strong><small>Prosečna cena kredita</small><b>${q?eur(c/q):'—'}</b></article>`;}).join('')}</div><h4>Istorija kupovina</h4><div class="credit-history">${selected.map(r=>`<article class="credit-row"><div><strong>${names[r.provider]}</strong><small>${esc(fd(r.date))}</small></div><div><small>Krediti</small><b>${r.quantity}</b></div><div><small>Plaćeno</small><b>${eur(r.cents)}</b></div><div><small>Po kreditu</small><b>${eur(r.cents/r.quantity)}</b></div><div class="credit-actions"><button class="secondary" data-credit-edit="${r.id}">Izmeni</button><button class="danger" data-credit-delete="${r.id}" aria-label="Obriši kupovinu">×</button></div></article>`).join('')||'<p class="subtle">Nema evidentiranih kupovina.</p>'}</div><div class="credit-total"><span>Ukupno potrošeno na kredite</span><strong>${eur(sum(selected,'cents'))}</strong></div><p class="subtle">Odvojena evidencija; iznosi nisu uključeni u troškove radnih naloga.</p>`;
        root.querySelector('[data-credit-year]').onchange=e=>{year=e.target.value;root.dataset.year=year;render();};
        root.querySelector('[data-credit-new]').onclick=()=>edit();
        root.querySelectorAll('[data-credit-edit]').forEach(b=>b.onclick=()=>edit(rows.find(r=>r.id===Number(b.dataset.creditEdit))));
        root.querySelectorAll('[data-credit-delete]').forEach(b=>b.onclick=async()=>{if(pitClientModeOn()||!confirm('Obrisati ovu kupovinu kredita?'))return;b.disabled=true;try{await api('/credit-purchases/'+b.dataset.creditDelete,{method:'DELETE'});await renderCreditPurchases(root);}catch(e){toast(e.message);b.disabled=false;}});
    }
    function edit(row){
        if(pitClientModeOn())return;
        const d=pitDialog(row?'Izmeni kupovinu':'Nova kupovina kredita',`<form class="credit-form"><label>Servis<select name="provider"><option value="bv">BV-Files</option><option value="stg">STG-Files</option></select></label><label>Datum kupovine<input name="date" type="date" required value="${esc(row?.date||today())}"></label><label>Količina kredita<input name="quantity" type="number" min="1" step="1" required value="${row?.quantity||''}"></label><label class="credit-custom"><input name="custom" type="checkbox"><span>Ručno unesi stvarno plaćeni iznos</span></label><label data-paid>Stvarno plaćeno (EUR)<input name="paid" type="number" min="0" step="0.01"></label><div class="credit-total"><span data-credit-preview></span></div><div class="formActions"><button type="button" class="secondary" data-cancel>Otkaži</button><button class="primary" type="submit">Sačuvaj</button></div></form>`);
        d.classList.add('pit5-extra-dialog','credit-purchase-dialog');
        d.style.setProperty('--extra-dialog-width','480px');
        const f=d.querySelector('form'), e=f.elements; e.provider.value=row?.provider||'bv';e.custom.checked=!!row&&row.cents!==row.quantity*rates[row.provider];e.paid.value=row?row.cents/100:'';
        const cents=()=>e.custom.checked?Math.round(Number(e.paid.value)*100):Number(e.quantity.value)*rates[e.provider.value];
        const update=()=>{const q=Number(e.quantity.value);if(!e.custom.checked)e.paid.value=q*rates[e.provider.value]/100;e.paid.disabled=!e.custom.checked;e.paid.required=e.custom.checked;d.querySelector('[data-paid]').hidden=!e.custom.checked;d.querySelector('[data-credit-preview]').textContent='Ukupno: '+eur(cents())+' · Po kreditu: '+(q>0?eur(cents()/q):'—');};
        f.oninput=update;f.onchange=update;update();d.querySelector('[data-cancel]').onclick=()=>d.close();
        f.onsubmit=async ev=>{ev.preventDefault();if(pitClientModeOn())return;const b=f.querySelector('[type=submit]');b.disabled=true;try{await send('/credit-purchases'+(row?'/'+row.id:''),row?'PUT':'POST',{provider:e.provider.value,date:e.date.value,quantity:Number(e.quantity.value),cents:cents()});d.close();await renderCreditPurchases(root);toast('Kupovina sačuvana.','success');}catch(err){toast(err.message);b.disabled=false;}};
    }
    render();
}
