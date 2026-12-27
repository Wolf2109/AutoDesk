'use strict';
/*
 * Dokumenti za štampu / čuvanje kao PDF (otvaraju se u novoj kartici, dugme „Štampaj / Sačuvaj kao PDF").
 *  - Izveštaj o radnim nalozima (A4 položeno)
 *  - Radni nalog za klijenta (A4 uspravno, sa fotografijama i mestima za potpis)
 *  - Servisna istorija vozila (A4 uspravno)
 *  - Servisna knjižica ličnog vozila (A4 uspravno, bez podataka radionice)
 * Dokument za klijenta ne prikazuje interne iznose (potrošeno / razlika); oni su samo u izveštaju.
 */
window.AutoDeskPrint = (() => {
  const STATUS = { received: 'Primljeno', in_progress: 'U radu', waiting: 'Čeka deo', done: 'Završeno', delivered: 'Završeno' };
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const thousands = n => String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const supported = c => ['EUR','RSD'].includes(c);
  const convert = (n, from, to) => from==='EUR'&&to==='RSD' ? Number(n)*120 : from==='RSD'&&to==='EUR' ? Number(n)/120 : Number(n)||0;
  const money = (cents, cur, target) => {
    if(supported(cur)&&supported(target)){cents=convert(cents,cur,target);cur=target;}

    const n = Math.round(Number(cents) || 0), a = Math.abs(n);
    return (n < 0 ? '-' : '') + thousands(Math.floor(a / 100)) + ',' + String(a % 100).padStart(2, '0') + ' ' + cur;
  };
  const makeDate = style => v => {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || ''));
    if (!m) return '';
    return style === 'YYYY-MM-DD' ? `${m[1]}-${m[2]}-${m[3]}` : `${m[3]}.${m[2]}.${m[1]}`;
  };
  const now = () => { const d = new Date(), p = x => String(x).padStart(2, '0'); return `${p(d.getDate())}.${p(d.getMonth() + 1)}.${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`; };
  const monthNames = ['Januar', 'Februar', 'Mart', 'April', 'Maj', 'Jun', 'Jul', 'Avgust', 'Septembar', 'Oktobar', 'Novembar', 'Decembar'];

  const field = (label, value) => value === null || value === undefined || value === '' ? '' : `<div class="field"><span>${esc(label)}</span><strong>${esc(value)}</strong></div>`;
  const card = (title, html, logo = '') => `<section class="info${logo ? ' vehicle-info' : ''}"><h3>${esc(title)}</h3>${logo ? `<img class="vehicle-logo" src="${esc(logo)}" alt="">` : ''}${html}</section>`;
  async function vehicleLogo(make) {
    try {
      if (typeof VehicleBrandLogos === 'undefined') return '';
      const id = VehicleBrandLogos.lookupName(make);
      if (!id) return '';
      const response = await fetch('./brands/' + id + '.png');
      if (!response.ok) return '';
      const blob = await response.blob();
      return await new Promise((resolve,reject) => { const r = new FileReader(); r.onload = () => resolve(r.result); r.onerror = reject; r.readAsDataURL(blob); });
    } catch { return ''; }
  }
  const metric = (label, value, kind = '') => `<div class="metric ${kind}"><small>${esc(label)}</small><strong>${esc(value)}</strong></div>`;
  const section = (title, html) => html ? `<h2>${esc(title)}</h2>${html}` : '';
  const paragraph = v => String(v || '').trim() ? `<p class="paragraph">${esc(v)}</p>` : '';
  const codes = v => String(v || '').split(/[,;\n]+/).map(x => x.trim()).filter(Boolean);
  const pills = v => codes(v).map(c => `<span class="pill">${esc(c)}</span>`).join('');
  const sign = n => n < 0 ? 'neg' : 'pos';

  const css = landscape => `
@page{size:A4 ${landscape ? 'landscape' : 'portrait'};margin:12mm 0 14mm;@bottom-center{content:"Strana " counter(page) " od " counter(pages);font:9px Arial,sans-serif;color:#667085}}
@page:first{margin:0 0 14mm}
*{box-sizing:border-box}
body{margin:0;color:#E8ECF5;font:12px/1.45 Inter,Arial,sans-serif;background:#151922}
header{min-height:108px;background:linear-gradient(120deg,#3d242b 0%, #242a36 48%, #171c26 100%);border-bottom:1px solid #7c3f49;color:#fff;display:flex;align-items:center;padding:12px 38px;gap:20px;position:relative;overflow:hidden}
header::after{content:'';position:absolute;inset:0;background:linear-gradient(130deg,transparent 60%, rgba(216,87,103,.18) 60%, transparent 82%);pointer-events:none}
header img{width:74px;height:74px;object-fit:contain;flex:none;background:transparent;border:0;border-radius:0;padding:0;box-shadow:none}
header .shop{flex:1;font-size:10px;line-height:1.6;color:#C8CFDE;white-space:pre-line}
header .shop b{display:block;font-size:14px;color:#fff;margin-bottom:3px;letter-spacing:.02em;text-transform:none}
header .doc{text-align:right;max-width:50%;padding:0;min-width:0;overflow-wrap:anywhere}
header h1{font-size:18px;margin:0 0 7px;letter-spacing:.08em;text-transform:uppercase}
header .doc .no{color:#FF7A89;font-weight:800;font-size:15px}
header .doc .meta{color:#C8CFDE;font-size:10px;margin-top:3px}
main{padding:24px 38px 40px;background:#fff;min-height:calc(100vh - 108px);color:#1B2433}
h2{font-size:10px;letter-spacing:1px;text-transform:uppercase;color:#8E3341;border-bottom:1px solid #E2D7DA;padding-bottom:8px;margin:22px 0 12px;break-after:avoid}
h2:first-child{margin-top:0}
.metrics{display:flex;gap:10px;margin-bottom:16px}
.metric{flex:1;min-width:0;border-radius:14px;background:linear-gradient(180deg,#F8F9FC,#EEF2F7);padding:14px 12px 14px 16px;border:1px solid #E0E5EE;border-left:4px solid #D85767;box-shadow:0 10px 24px rgba(17,24,39,.06)}
.metric small{display:block;color:#667085;font-size:8.5px;letter-spacing:.7px;text-transform:uppercase;margin-bottom:6px}
.metric strong{font-size:14px;white-space:nowrap;color:#1F2937}
.metric.red{border-color:#C0392B}.metric.green{border-color:#17803D}.metric.navy{border-color:#2C3445}
.metric.pos strong,.pos{color:#17803D}.metric.neg strong,.neg{color:#C0392B}
.infoGrid{display:grid;grid-template-columns:1fr 1fr;gap:12px}
.info{background:linear-gradient(180deg,#F8FAFD,#F2F5FA);border-radius:16px;padding:16px;border:1px solid #E1E6EF;break-inside:avoid;box-shadow:0 10px 24px rgba(17,24,39,.05)}
.info h3{color:#8E3341;text-transform:uppercase;font-size:10px;letter-spacing:.8px;margin:0 0 12px;padding-left:10px;border-left:3px solid #D85767}
.field{display:flex;gap:8px;margin:6px 0;align-items:baseline}
.field span{color:#667085;min-width:84px;font-size:10.5px;font-weight:600}
.field strong{overflow-wrap:anywhere;color:#182230}
.paragraph{white-space:pre-wrap;line-height:1.6;margin:0;font-size:12.5px}
.pill{display:inline-block;margin:0 6px 6px 0;padding:5px 12px;border-radius:999px;border:1px solid #E3B1B9;background:#FCECEF;color:#8E3341;font-weight:800;font-size:11px}
.total{display:flex;align-items:center;justify-content:space-between;background:linear-gradient(120deg,#3D242B,#232833 55%,#171C26);color:#fff;border-radius:18px;padding:16px 20px;margin-top:22px;break-inside:avoid;border:1px solid #7C3F49;box-shadow:0 16px 32px rgba(17,24,39,.12)}
.total small{display:block;color:#C8CFDE;letter-spacing:.8px;font-size:10px;text-transform:uppercase}
.total strong{font-size:22px;color:#FF8795}
.next{margin-top:14px;background:#FFF4D6;border:1px solid #FFB81C;border-radius:6px;padding:10px 14px;break-inside:avoid}
.next small{display:block;color:#9A6700;font-weight:700;letter-spacing:.6px;font-size:10px;text-transform:uppercase;margin-bottom:3px}
.photos{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}
.photos div{background:#F4F6FA;border-radius:12px;border:1px solid #E2E7EF;aspect-ratio:4/3;display:flex;align-items:center;justify-content:center;overflow:hidden;break-inside:avoid}
.photos img{max-width:100%;max-height:100%}
.signs{display:flex;justify-content:space-between;gap:60px;margin-top:56px;break-inside:avoid}
.signs div{flex:1;border-top:1px solid #98A2B3;padding-top:5px;text-align:center;color:#667085;font-size:10px}
.thanks{margin-top:26px;text-align:center;color:#667085;font-size:10px}
table{border-collapse:collapse;width:100%;font-size:10.5px;table-layout:fixed}
th{background:linear-gradient(180deg,#2B3344,#1E2531);color:#fff;text-align:left;padding:10px 8px;font-size:8.5px;letter-spacing:.6px;text-transform:uppercase}
td{padding:9px 8px;border-bottom:1px solid #E4E8F0;vertical-align:top;overflow-wrap:anywhere}
td small{display:block;color:#667085;font-size:9px;margin-top:2px}
.r{text-align:right}
tbody tr:nth-child(even){background:#F9FAFC}
tr.sum td{background:#EEF2F7;font-weight:800;border-bottom:0}
.clamp{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;white-space:pre-line}
.pre{white-space:pre-line}
.dtc{color:#8E3341;font-weight:800;font-size:9px;display:block;margin-top:3px}
footer{border-top:1px solid #E4E8F0;margin-top:28px;padding-top:10px;color:#667085;font-size:9px}
.toolbar{position:sticky;top:0;z-index:5;background:#fff;padding:10px 20px;text-align:center;box-shadow:0 2px 8px #0002}
.toolbar button{background:linear-gradient(180deg,#2D3445,#1C2230);color:#fff;border:1px solid #394154;border-radius:999px;padding:10px 20px;cursor:pointer;font-size:13px}
@media screen and (max-width:600px){main{padding:16px}header{padding:12px 16px;gap:10px;flex-wrap:wrap}header .doc{max-width:100%;text-align:left}.infoGrid{grid-template-columns:1fr}.metrics{flex-wrap:wrap}.metric{min-width:120px}.metric strong{white-space:normal}.photos{grid-template-columns:repeat(2,1fr)}}
.page{max-width:${landscape ? 1122 : 794}px;margin:20px auto;background:#fff;box-shadow:0 18px 45px rgba(0,0,0,.22);border-radius:0;overflow:visible}
/* Vehicle badge and high-contrast payment total only. */
.vehicle-info{position:relative}.vehicle-info h3{padding-right:58px;min-height:42px;display:flex;align-items:center}.vehicle-logo{position:absolute;right:16px;top:12px;width:48px;height:42px;object-fit:contain}
.total{background:#fff;color:#111;border:2px solid #222;box-shadow:none}.total small{color:#111;font-weight:700}.total strong{color:#000;font-size:24px;font-weight:800}
@media print{
  body{background:#fff}.toolbar{display:none}.page{max-width:none;margin:0;box-shadow:none}
  header,th,.metric,.info,.total,.pill,tr.sum td,.vehicle-logo{-webkit-print-color-adjust:exact;print-color-adjust:exact}
  thead{display:table-header-group}tfoot{display:table-footer-group}tr{break-inside:avoid}main{min-height:0;padding:18px 30px 24px}.info,.metric,.total{box-shadow:none}h2,h3{break-after:avoid}footer{break-inside:avoid}.metric strong{white-space:normal;overflow-wrap:anywhere}
}`;

  function frame(ctx, { title, number, meta = [], body, landscape = false }) {
    const brand = 'Auto Dijagnostika Lazarević';
    const info = String(ctx.shop.workshop_info || '').trim().split(/\r?\n/).filter(line => line.trim().toLocaleLowerCase('sr-Latn') !== brand.toLocaleLowerCase('sr-Latn')).join('\n');
    return `<!doctype html><html lang="sr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)} ${esc(number)}</title><style>${css(landscape)}</style></head><body>
<div class="toolbar"><button onclick="window.print()">Štampaj / Sačuvaj kao PDF</button></div>
<div class="page"><header>${ctx.logo ? `<img src="${ctx.logo}" alt="">` : ''}
<div class="shop"><b>${esc(brand)}</b>${esc(info)}</div>
<div class="doc"><h1>${esc(title)}</h1><div class="no">${esc(number)}</div>${meta.map(m => `<div class="meta">${esc(m)}</div>`).join('')}</div></header>
<main>${body}<footer>${esc(ctx.name)} · Generisano ${esc(now())}</footer></main></div></body></html>`;
  }

  /* ---------- dokumenti ---------- */

  let logoCache = null;
  async function logoData() {
    if (logoCache !== null) return logoCache;
    try {
      const blob = await (await fetch('./assets/images/logo-mark.png')).blob();
      logoCache = await new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(r.result); r.onerror = reject; r.readAsDataURL(blob); });
    } catch { logoCache = ''; }
    return logoCache;
  }

  async function photosHtml(ids) {
    const imgs = [];
    for (const p of ids) {
      try { const data=await LocalAPI.photoData(p.id); if(data.startsWith('data:image/')) imgs.push(`<div><img src="${data}" alt=""></div>`); } catch { /* preskače se */ }
    }
    return imgs.length ? `<div class="photos">${imgs.join('')}</div>` : '';
  }

  async function dtcPrintDetails(o) {
    const saved=String(o.dtc_details||'').replace(/[ \t]*\[(?:Generic|OEM)\](?=[ \t]*$)/gim,'');
    let db=null;try{if(window.DTC)db=await window.DTC.load();}catch{}
    const lines=saved.split('\n').filter(x=>x.trim()), used=new Set(), output=[];
    for(const c of codes(o.dtc_codes)){
      const match=lines.findIndex((l,i)=>!used.has(i)&&l.toUpperCase().startsWith(c+' '));
      if(match>=0){used.add(match);output.push(lines[match]);}
      else {const found=db&&window.DTC.lookup(db,o.vehicle_make,c);if(found)output.push(c+' — '+found.description);}
    }
    lines.forEach((l,i)=>{if(!used.has(i))output.push(l);});
    return output.join('\n');
  }

  async function orderDoc(ctx, id, includePhotos = true, includeIntake = false, descriptions = true) {
    const o = await LocalAPI.call('/orders/' + id), d = ctx.date;
    const vehicle = [o.vehicle_make, o.vehicle_model].filter(Boolean).join(' ');
    const engine = [o.vehicle_engine, PowerUnits.format(o.vehicle_power), o.vehicle_fuel].filter(Boolean).join(' · ');
    const km = o.mileage ?? o.vehicle_mileage;
    let intakeHtml='';
    if(includeIntake){
      intakeHtml=section('Potvrda o preuzimanju vozila',paragraph('Potpisom potvrđujem da sam preuzeo/la vozilo.'));
    }

    const body =
      `<div class="infoGrid">` +
      card('Klijent', field('Ime', o.client_name) + ((typeof pitClientModeOn==='function' && pitClientModeOn()) ? '' : field('Telefon', o.client_phone) + field('Email', o.client_email))) +
      card('Vozilo', field('Vozilo', vehicle) + field('Registracija', o.vehicle_registration) + field('VIN', o.vehicle_vin) + field('Godište', o.vehicle_year) + field('Motor', engine) + field('Kilometraža', km != null ? thousands(km) + ' km' : ''), await vehicleLogo(o.vehicle_make)) +
      `</div>` +
      section('Prijavljeni problem', paragraph(o.complaint)) +
      section('Dijagnostika – kodovi grešaka', pills(o.dtc_codes) + (descriptions ? paragraph(await dtcPrintDetails(o)) : '')) +
      section('Izvršeni radovi', paragraph(o.description)) +
      ((typeof pitClientModeOn==='function' && pitClientModeOn())?'':section('Napomena', paragraph(o.notes))) +
      `<div class="total"><div><small>Ukupno naplaćeno</small></div><strong>${esc(money(o.charged_amount, ctx.cur, ctx.target))}</strong></div>` +
      (includePhotos ? section('Fotografije', await photosHtml(o.photos)) : '') +
      intakeHtml +
      `<div class="signs"><div>Predao (radionica)</div><div>Preuzeo (klijent)</div></div>` +
      `<p class="thanks">Hvala na poverenju.</p>`;
    return frame(ctx, { title: 'RADNI NALOG', number: o.order_number, meta: ['Datum: ' + d(o.date), 'Status: ' + (STATUS[o.status] || '')], body });
  }

  async function historyDoc(ctx, id) {
    const [orders, vehicles, clients] = await Promise.all([LocalAPI.call('/orders?vehicle_id=' + id), LocalAPI.call('/vehicles'), LocalAPI.call('/clients')]);
    const v = vehicles.find(x => x.id === id) || {}, c = clients.find(x => x.id === v.client_id) || {}, d = ctx.date;
    const name = [v.make, v.model].filter(Boolean).join(' ');
    const total = orders.reduce((n, o) => n + (Number(o.charged_amount) || 0), 0);
    const rows = orders.map(o => `<tr><td><b>${esc(d(o.date))}</b></td><td>${esc(o.order_number)}</td><td class="r">${o.mileage != null ? esc(thousands(o.mileage)) : '–'}</td>` +
      `<td class="pre">${esc(o.description)}${o.dtc_codes ? `<span class="dtc">Kodovi: ${esc(o.dtc_codes)}</span>` : ''}</td><td class="r"><b>${esc(money(o.charged_amount, ctx.cur, ctx.target))}</b></td></tr>`).join('');
    const body =
      `<div class="infoGrid">` +
      card('Vozilo', field('Vozilo', name) + field('Registracija', v.registration) + field('VIN', v.vin) + field('Godište', v.year) + field('Motor', [v.engine, PowerUnits.format(v.power), v.fuel].filter(Boolean).join(' · ')) + field('Kilometraža', v.mileage != null ? thousands(v.mileage) + ' km' : ''), await vehicleLogo(v.make)) +
      card('Vlasnik', field('Ime', c.name) + ((typeof pitClientModeOn==='function' && pitClientModeOn()) ? '' : field('Telefon', c.phone) + field('Email', c.email))) +
      `</div><h2>Izvršeni servisi</h2>` +
      (orders.length
        ? `<table><colgroup><col width="12%"><col width="14%"><col width="11%"><col><col width="17%"></colgroup><thead><tr><th>Datum</th><th>Nalog</th><th class="r">Km</th><th>Izvršeni radovi</th><th class="r">Iznos</th></tr></thead><tbody>${rows}` +
          `<tr class="sum"><td colspan="3">UKUPNO</td><td>${orders.length} ${orders.length === 1 ? 'servis' : 'servisa'}</td><td class="r">${esc(money(total, ctx.cur, ctx.target))}</td></tr></tbody></table>`
        : '<p class="paragraph">Za ovo vozilo još nema radnih naloga.</p>');
    return frame(ctx, { title: 'SERVISNA ISTORIJA', number: name, meta: [v.registration || '', 'Servisa: ' + orders.length].filter(Boolean), body });
  }

  async function reportDoc(ctx, url) {
    const q = new URL(url, 'https://local.invalid').searchParams, from = q.get('from') || '2000-01-01', to = q.get('to') || '9999-12-31', d = ctx.date, cur = ctx.cur;
    const rows = await LocalAPI.call('/orders?from=' + from + '&to=' + to);
    const spent = rows.reduce((n, o) => n + (Number(o.spent_amount) || 0), 0), charged = rows.reduce((n, o) => n + (Number(o.charged_amount) || 0), 0), diff = charged - spent;
    const period = from <= '2000-01-01' && to >= '9999-12-31' ? 'Svi nalozi' : from <= '2000-01-01' ? 'do ' + d(to) : to >= '9999-12-31' ? 'od ' + d(from) : from === to ? d(from) : d(from) + ' – ' + d(to);

    const months = new Map();
    for (const o of rows) {
      const k = o.date.slice(0, 7), m = months.get(k) || { k, count: 0, spent: 0, charged: 0 };
      m.count++; m.spent += Number(o.spent_amount) || 0; m.charged += Number(o.charged_amount) || 0;
      months.set(k, m);
    }
    const monthly = months.size > 1
      ? `<h2>Pregled po mesecima</h2><table><colgroup><col><col width="12%"><col width="21%"><col width="21%"><col width="21%"></colgroup><thead><tr><th>Mesec</th><th class="r">Naloga</th><th class="r">Potrošeno</th><th class="r">Naplaćeno</th><th class="r">Razlika</th></tr></thead><tbody>` +
        [...months.values()].sort((a, b) => b.k.localeCompare(a.k)).slice(0, 24).map(m => `<tr><td>${esc(monthNames[+m.k.slice(5) - 1] + ' ' + m.k.slice(0, 4))}</td><td class="r">${m.count}</td><td class="r">${esc(money(m.spent, cur, ctx.target))}</td><td class="r">${esc(money(m.charged, cur, ctx.target))}</td><td class="r ${sign(m.charged - m.spent)}"><b>${esc(money(m.charged - m.spent, cur, ctx.target))}</b></td></tr>`).join('') +
        `<tr class="sum"><td>UKUPNO</td><td class="r">${rows.length}</td><td class="r">${esc(money(spent, cur, ctx.target))}</td><td class="r">${esc(money(charged, cur, ctx.target))}</td><td class="r">${esc(money(diff, cur, ctx.target))}</td></tr></tbody></table>`
      : '';

    const lines = rows.map(o => `<tr><td><b>${esc(o.order_number)}</b><small>${esc(STATUS[o.status] || '')}</small></td><td>${esc(d(o.date))}</td>` +
      `<td><b>${esc(o.client_name)}</b><small>${esc(o.vehicle_name)}</small></td><td><div class="clamp">${esc(o.description)}</div></td>` +
      `<td class="r">${esc(money(o.spent_amount, cur, ctx.target))}</td><td class="r">${esc(money(o.charged_amount, cur, ctx.target))}</td><td class="r ${sign(o.difference)}"><b>${esc(money(o.difference, cur, ctx.target))}</b></td></tr>`).join('');
    const body =
      `<div class="metrics">${metric('Broj naloga', rows.length, 'navy')}${metric('Naplaćeno', money(charged, cur, ctx.target))}${metric('Potrošeno', money(spent, cur, ctx.target), 'red')}${metric('Razlika', money(diff, cur, ctx.target), sign(diff) === 'neg' ? 'red neg' : 'green pos')}${metric('Prosek po nalogu', money(rows.length ? charged / rows.length : 0, cur, ctx.target), 'navy')}</div>` +
      monthly + `<h2>Pregled radnih naloga</h2>` +
      (rows.length
        ? `<table><colgroup><col width="9%"><col width="8%"><col width="20%"><col><col width="10%"><col width="10%"><col width="10%"></colgroup><thead><tr><th>Nalog</th><th>Datum</th><th>Klijent / Vozilo</th><th>Opis posla</th><th class="r">Potrošeno</th><th class="r">Naplaćeno</th><th class="r">Razlika</th></tr></thead><tbody>${lines}` +
          `<tr class="sum"><td colspan="4">UKUPNO (${rows.length})</td><td class="r">${esc(money(spent, cur, ctx.target))}</td><td class="r">${esc(money(charged, cur, ctx.target))}</td><td class="r">${esc(money(diff, cur, ctx.target))}</td></tr></tbody></table>`
        : '<p class="paragraph">Nema radnih naloga u izabranom periodu.</p>');
    return frame(ctx, { title: 'IZVEŠTAJ O RADNIM NALOZIMA', number: period, meta: ['Valuta: ' + (supported(cur)&&supported(ctx.target)?ctx.target:cur)], body, landscape: true });
  }

  async function render(url, w) {
    const settings = await LocalAPI.call('/settings');
    const ctx = { shop: settings, name: settings.workshop_name || 'Auto Dijagnostika Lazarević', cur: settings.currency || 'RSD', date: makeDate(settings.date_format), logo: await logoData(), target: new URLSearchParams(url.split('?')[1] || '').get('currency') };
    const order = url.match(/^\/orders\/(\d+)\/pdf(?:\?|$)/), history = url.match(/^\/vehicles\/(\d+)\/history\.pdf(?:\?|$)/);
    let html;
    if (order) html = await orderDoc(ctx, Number(order[1]), new URLSearchParams(url.split('?')[1] || '').get('photos') !== '0', new URLSearchParams(url.split('?')[1] || '').get('intake') === '1', new URLSearchParams(url.split('?')[1] || '').get('descriptions') !== '0');
    else if (history) html = await historyDoc(ctx, Number(history[1]));
    else if (url.startsWith('/export.pdf')) html = await reportDoc(ctx, url);
    else throw Error('Nepoznat dokument.');
    w.document.open(); w.document.write(html); w.document.close();
  }

  /* ---------- lična vozila (zasebna celina, bez podataka radionice) ---------- */

  function privateDoc(ctx, v, entries, vehicleMark = '') {
    const d = makeDate('DD.MM.YYYY');
    const list = entries.map(e=>supported(e.currency || 'RSD') && supported(ctx.target) ? {...e,amount:convert(Number(e.amount)||0,e.currency||'RSD',ctx.target),currency:ctx.target} : e).sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.km || 0) - (a.km || 0));
    const cents = e => Math.round((Number(e.amount) || 0) * 100), cur = e => e.currency || 'RSD';
    const totals = {};
    list.forEach(e => { totals[cur(e)] = (totals[cur(e)] || 0) + cents(e); });
    const currencies = Object.keys(totals).filter(c => totals[c] > 0);
    const lastKm = list.reduce((m, e) => Math.max(m, e.km || 0), 0);
    const from = list.length ? list[list.length - 1].date : '', to = list.length ? list[0].date : '';

    const rows = list.map(e => `<tr><td><b>${esc(d(e.date))}</b></td><td class="r">${e.km || e.km === 0 ? esc(thousands(e.km)) : '–'}</td><td>${esc(e.type)}</td>` +
      `<td><b>${esc(e.title)}</b>${e.notes ? `<small class="pre" style="font-size:10px">${esc(e.notes)}</small>` : ''}</td>` +
      `<td class="r"><b>${cents(e) ? esc(money(cents(e), cur(e))) : '–'}</b></td></tr>`).join('');
    const sums = currencies.map((c, i) => `<tr class="sum"><td colspan="4">UKUPNO (${esc(c)})${i === 0 ? ' · ' + list.length + (list.length === 1 ? ' unos' : ' unosa') : ''}</td><td class="r">${esc(money(totals[c], c))}</td></tr>`).join('');

    const years = new Map();
    list.forEach(e => {
      const y = String(e.date || '').slice(0, 4), r = years.get(y) || { y, count: 0, sums: {} };
      r.count++; r.sums[cur(e)] = (r.sums[cur(e)] || 0) + cents(e);
      years.set(y, r);
    });
    const yearly = years.size > 1
      ? `<h2>Pregled po godinama</h2><table><thead><tr><th>Godina</th><th class="r">Unosa</th>${currencies.map(c => `<th class="r">Ukupno (${esc(c)})</th>`).join('')}</tr></thead><tbody>` +
        [...years.values()].sort((a, b) => b.y.localeCompare(a.y)).map(r => `<tr><td><b>${esc(r.y)}</b></td><td class="r">${r.count}</td>${currencies.map(c => `<td class="r">${r.sums[c] ? esc(money(r.sums[c], c)) : '–'}</td>`).join('')}</tr>`).join('') +
        `</tbody></table>`
      : '';

    const body =
      `<div class="metrics">${metric('Broj unosa', list.length, 'navy')}${metric('Poslednja kilometraža', lastKm ? thousands(lastKm) + ' km' : '–')}${currencies.map(c => metric('Ukupno (' + c + ')', money(totals[c], c), 'green')).join('')}</div>` +
      `<div class="infoGrid">` +
      card('Vozilo', field('Vozilo', v.name) + field('Registracija', v.registration) + field('VIN', v.vin) + field('Godište', v.year), vehicleMark) +
      card('Evidencija', field('Prvi unos', d(from)) + field('Poslednji unos', d(to)) + field('Beleške', v.notes)) +
      `</div>` + yearly + `<h2>Servisi i troškovi</h2>` +
      (list.length
        ? `<table><colgroup><col width="12%"><col width="11%"><col width="15%"><col><col width="17%"></colgroup><thead><tr><th>Datum</th><th class="r">Km</th><th>Tip</th><th>Naslov i opis</th><th class="r">Iznos</th></tr></thead><tbody>${rows}${sums}</tbody></table>`
        : '<p class="paragraph">Za ovo vozilo još nema unosa.</p>');
    return frame(ctx, { title: 'SERVISNA KNJIŽICA', number: v.name || 'Vozilo', meta: [v.registration || '', 'Unosa: ' + list.length].filter(Boolean), body });
  }

  /** Pregledač: nova kartica. Android aplikacija: „prozor“ koji po završetku otvara sistemsku štampu / Sačuvaj kao PDF. */
  function openTarget() {
    if (window.NativeBridge && NativeBridge.isNative()) {
      let buf = '';
      return {
        document: {
          open() { buf = ''; },
          write(h) { buf += h; },
          close() {
            if (buf.includes('Priprema dokumenta')) return;
            const title = (buf.match(/<title>([^<]*)<\/title>/) || [])[1] || 'MotorCore OS';
            NativeBridge.printHtml(buf, title).catch(e => toast(e.message));
          },
          get body() { return { set textContent(m) { toast(m); } }; }
        }
      };
    }
    const w = window.open('', '_blank');
    if (!w) throw Error('Dozvolite otvaranje novih kartica za pregled dokumenta.');
    return w;
  }

  function chooseCurrency(callback) {
    if(typeof pitDialog !== 'function') return callback(undefined);
    const preferred=typeof displayCurrency==='function'?displayCurrency():'EUR';
    const d=pitDialog('Valuta PDF dokumenta',`<label class="ad-pdf-currency-row">Prikaži iznose u <select data-compact-select data-currency><option value="EUR" ${preferred==='EUR'?'selected':''}>EUR</option><option value="RSD" ${preferred==='RSD'?'selected':''}>RSD</option></select></label><p class="subtle">1 EUR = 120 RSD · samo prikaz, bez izmene evidencije.</p><div class="formActions"><button type="button" class="secondary" data-cancel>Otkaži</button><button type="button" class="primary" data-generate>Generiši PDF</button></div>`);
    d.querySelector('[data-cancel]').onclick=()=>d.close();
    d.querySelector('[data-generate]').onclick=()=>{const c=d.querySelector('[data-currency]').value;d.close();callback(c);};
  }
  /** Lična vozila: isti izgled dokumenta, ali bez zaglavlja i podataka radionice. Pozvati direktno iz klika. */
  function previewPrivate(vehicle, entries, target) {
    if(typeof pitClientModeOn==='function' && pitClientModeOn()) throw Error('Privatni dokument nije dostupan u režimu za klijente.');
    if(target===undefined && typeof pitDialog==='function') return chooseCurrency(c=>previewPrivate(vehicle,entries,c));
    const w = openTarget();
    w.document.write('<!doctype html><meta charset="utf-8"><title>MotorCore OS</title><body style="font:14px Arial;padding:30px;color:#444">Priprema dokumenta…</body>');
    w.document.close();
    logoData()
      .then(async logo => {
        const html = privateDoc({ shop: {}, name: 'Evidencija ličnih vozila', logo, target }, vehicle, entries, await vehicleLogo(vehicle.name));
        w.document.open(); w.document.write(html); w.document.close();
      })
      .catch(e => { w.document.body.textContent = 'Greška: ' + e.message; });
  }

  /** Mora se pozvati direktno iz klika (inače pregledač blokira novu karticu). */
  function preview(url) {
    if(typeof pitClientModeOn==='function' && pitClientModeOn() && !/^\/orders\/\d+\/pdf(?:\?|$)|^\/vehicles\/\d+\/history\.pdf(?:\?|$)/.test(url)) throw Error('Interni dokument nije dostupan u režimu za klijente.');
    if(!new URLSearchParams(url.split('?')[1]||'').has('currency') && typeof pitDialog==='function') return chooseCurrency(c=>preview(url+(url.includes('?')?'&':'?')+'currency='+c));
    const w = openTarget();
    w.document.write('<!doctype html><meta charset="utf-8"><title>MotorCore OS</title><body style="font:14px Arial;padding:30px;color:#444">Priprema dokumenta…</body>');
    w.document.close();
    render(url, w).catch(e => { w.document.body.textContent = 'Greška: ' + e.message; });
  }

  // Supplemental documents use the same print frame and never modify the work order.
  function previewWorkshop(kind, data, target) {
    if(typeof pitClientModeOn==='function' && pitClientModeOn()) throw Error('Dodatna evidencija nije dostupna u režimu za klijente.');
    if(!['quote','intake'].includes(kind)) throw Error('Nepoznat dokument.');
    if(kind==='quote' && target===undefined && typeof pitDialog==='function') return chooseCurrency(c=>previewWorkshop(kind,data,c));
    const w=openTarget();
    w.document.write('<!doctype html><meta charset="utf-8"><title>MotorCore OS</title><body style="font:14px Arial;padding:30px">Priprema dokumenta…</body>');w.document.close();
    (async()=>{
      const settings=await LocalAPI.call('/settings');
      if(typeof pitClientModeOn==='function' && pitClientModeOn()) throw Error('Dodatna evidencija nije dostupna.');
      const ctx={shop:settings,name:settings.workshop_name||'Auto Dijagnostika Lazarević',cur:settings.currency||'RSD',date:makeDate(settings.date_format),logo:await logoData()};
      if(typeof pitClientModeOn==='function' && pitClientModeOn()) throw Error('Dodatna evidencija nije dostupna.');
      const identity='<div class="infoGrid">'+card('Klijent',field('Ime',data.clientName)+field('Telefon',data.customer?.phone)+field('Email',data.customer?.email))+card('Vozilo',field('Vozilo',data.vehicleName)+field('VIN',data.vehicleDetails?.vin)+field('Motor',data.vehicleDetails?.engine)+field('Gorivo',data.vehicleDetails?.fuel),await vehicleLogo(data.vehicleName))+'</div>';
      let html;
      if(kind==='quote'){
        const cur=data.currency||ctx.cur,lines=data.lines||[],subtotal=lines.reduce((n,l)=>n+l.qty*l.unit,0),total=Math.max(0,subtotal-(data.discount||0));
        const body=identity+'<h2>Predloženi radovi i usluge</h2><table><thead><tr><th>Stavka</th><th class="r">Količina</th><th class="r">Jedinična cena</th><th class="r">Iznos</th></tr></thead><tbody>'+lines.map(l=>`<tr><td>${esc(l.label)}</td><td class="r">${esc(l.qty)}</td><td class="r">${esc(money(l.unit,cur,target))}</td><td class="r">${esc(money(l.qty*l.unit,cur,target))}</td></tr>`).join('')+`<tr class="sum"><td colspan="3">Međuzbir</td><td class="r">${esc(money(subtotal,cur,target))}</td></tr><tr><td colspan="3">Popust</td><td class="r">${esc(money(data.discount,cur,target))}</td></tr></tbody></table><div class="total"><small>Ukupna vrednost ponude</small><strong>${esc(money(total,cur,target))}</strong></div>`+section('Napomena',paragraph(data.notes))+'<p class="thanks">Ponuda nije fiskalni račun.</p>';
        html=frame(ctx,{title:'PONUDA / PREDRAČUN',number:'PN-'+String(data.id).slice(0,8).toUpperCase(),meta:['Datum: '+ctx.date(data.date),data.valid?'Važi do: '+ctx.date(data.valid):''].filter(Boolean),body});
      }else{
        const fuel=({empty:'Rezerva',quarter:'1/4',half:'1/2',three:'3/4',full:'Pun rezervoar'})[data.fuel]||data.fuel||'Nije evidentirano';
        const condition=({good:'Bez uočenih oštećenja',damage:'Postoje oštećenja',unknown:'Nije pregledano'})[data.condition]||data.condition||'Nije evidentirano';
        const body=identity+'<h2>Stanje vozila pri prijemu</h2>'+card('Podaci o prijemu',field('Kilometraža',data.mileage===''?'':String(data.mileage??'')+' km')+field('Gorivo',fuel)+field('Stanje',condition))+section('Uočena oštećenja',paragraph(data.damage))+section('Oprema i ključevi',paragraph(data.equipment))+section('Prijavljeni problem',paragraph(data.complaint));
        html=frame(ctx,{title:'ZAPISNIK O PRIJEMU VOZILA',number:data.orderNumber||'',meta:[data.arrival?'Prijem: '+new Date(data.arrival).toLocaleString('sr-Latn-RS'):''].filter(Boolean),body});
      }
      w.document.open();w.document.write(html);w.document.close();
    })().catch(e=>{w.document.open();w.document.write('<!doctype html><meta charset="utf-8"><p>'+esc(e.message)+'</p>');w.document.close();});
  }
  // Customer-facing estimate; use the existing print flow on desktop and Android.
  function performanceDoc(ctx, r, vehicleMark = '') {
    const valid = n => Number.isFinite(n) && n >= 0;
    const fmt = n => n.toLocaleString('sr-Latn-RS', {maximumFractionDigits:1});
    const val = (n, unit) => valid(n) ? fmt(n) + ' ' + unit : '—';
    const signed = n => (n > 0 ? '+' : '') + fmt(n);
    const delta = (a,b,u) => valid(a) && valid(b) ? signed(b-a)+' '+u+(a>0?' · '+signed((b-a)/a*100)+'%':'') : '—';
    const pairs = [['Snaga',r.stock_hp,r.stage1_hp,'KS'],['Obrtni moment',r.stock_nm,r.stage1_nm,'Nm']];
    const comparison = pairs.map(([label,a,b,u]) => {
      const max = Math.max(valid(a)?a:0,valid(b)?b:0,1);
      const bars = [['Fabrički',a,'#65758b'],['Stage 1 – procena',b,'#a47723']].map(([name,n,color]) => `<div style="margin:12px 0"><div style="display:flex;justify-content:space-between;gap:8px"><span>${esc(name)}</span><b>${esc(val(n,u))}</b></div><div style="height:9px;background:#e2e7ef;border-radius:5px;margin-top:5px"><div style="height:9px;width:${valid(n)?n/max*100:0}%;background:${color};border-radius:5px;print-color-adjust:exact;-webkit-print-color-adjust:exact"></div></div></div>`).join('');
      return card(label,bars+metric('Procenjena razlika',delta(a,b,u),'navy'));
    }).join('');
    const body = card('Podaci o vozilu',field('Marka',r.brand)+field('Model',r.model)+field('Generacija',r.generation)+field('Motor',r.engine),vehicleMark)+
      section('Fabričke i procenjene performanse','<div class="infoGrid">'+comparison+'</div>')+
      section('Važna napomena',paragraph('Prikazane Stage 1 vrednosti su informativne kataloške procene, a ne rezultat merenja konkretnog vozila. Stvarne vrednosti zavise od tehničkog stanja vozila i uslova merenja. Procena ne predstavlja garanciju rezultata.'));
    return frame(ctx,{title:'PROCENA SNAGE',number:[r.brand,r.model].filter(Boolean).join(' '),meta:['Stage 1 · informativna procena'],body});
  }

  function previewPerformance(row) {
    if (!row || typeof row !== 'object') throw Error('Izaberite motor za izvoz procene.');
    const r = {...row};
    const w = openTarget();
    w.document.write('<!doctype html><meta charset="utf-8"><title>MotorCore OS</title><body>Priprema dokumenta…</body>');
    w.document.close();
    (async()=>{
      let shop = {};
      try { shop = await LocalAPI.call('/settings') || {}; } catch { /* katalog radi i bez podešavanja */ }
      const ctx = {shop,name:shop.workshop_name||'Auto Dijagnostika Lazarević',logo:await logoData()};
      const html = performanceDoc(ctx,r,await vehicleLogo(r.brand));
      w.document.open();w.document.write(html);w.document.close();
    })().catch(e=>{w.document.body.textContent='Greška: '+e.message;});
  }
  return { preview, previewPrivate, previewWorkshop, previewPerformance };

})();
