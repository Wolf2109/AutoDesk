/* Hex editor: pregled i izmena binarnih fajlova (ECU), virtuelni prikaz za fajlove do 32 MB.
   HexEditor.open({ name, source: Blob|ArrayBuffer|Promise, onSave?: async (file, name) => void })  -> prozor preko cele aplikacije
   HexEditor.render(container)                                                                       -> zasebna stranica „Hex editor“ u navigaciji (sesija se pamti dok je aplikacija otvorena)
   Prikaz: HEX / DEC vrednosti, 8 ili 16 bita, redosled bajtova LO HI (Intel) / HI LO (Motorola), broj kolona (Auto ili ručno), ASCII on/off. */
(() => {
  'use strict';
  const RH = 24, MAX_BYTES = 32 * 1024 * 1024, MAX_UNDO = 20000, MAXH = 8000000, PREF_KEY = 'autodesk.hex.v1';
  const hexN = (n, d) => n.toString(16).toUpperCase().padStart(d, '0');
  const asc = b => (b < 32 || b > 126) ? '.' : b === 38 ? '&amp;' : b === 60 ? '&lt;' : b === 62 ? '&gt;' : String.fromCharCode(b);

  const DEFAULTS = { fmt: 'hex', afmt: 'hex', unit: 1, endian: 'lo', cols: 0, ascii: true };
  function loadPrefs() {
    const p = { ...DEFAULTS };
    try {
      const s = JSON.parse(localStorage.getItem(PREF_KEY));
      if (s && typeof s === 'object') {
        if (s.fmt === 'hex' || s.fmt === 'dec') p.fmt = s.fmt;
        if (s.afmt === 'hex' || s.afmt === 'dec') p.afmt = s.afmt;
        if (s.unit === 1 || s.unit === 2) p.unit = s.unit;
        if (s.endian === 'lo' || s.endian === 'hi') p.endian = s.endian;
        if (Number.isInteger(s.cols) && s.cols >= 0 && s.cols <= 128) p.cols = s.cols;
        if (typeof s.ascii === 'boolean') p.ascii = s.ascii;
      }
    } catch {}
    return p;
  }

  // Niz vrednosti -> bajtovi u redosledu u fajlu. 8 bit: svaka vrednost je bajt; 16 bit: svaka vrednost je reč (po izabranom LO HI / HI LO).
  function parseValues(s, fmt, unit, endian) {
    const t = String(s).replace(/0x/gi, ' ').trim();
    if (!t) return null;
    let tok = t.split(/[\s,;:-]+/).filter(Boolean), vals;
    const max = unit === 2 ? 65535 : 255, nd = unit * 2;
    if (fmt === 'hex') {
      if (tok.some(x => /[^0-9a-f]/i.test(x))) return null;
      if (tok.length === 1 && tok[0].length > nd) { if (tok[0].length % nd) return null; tok = tok[0].match(new RegExp('.{' + nd + '}', 'g')); }
      vals = tok.map(x => x.length > nd ? NaN : parseInt(x, 16));
    } else {
      if (tok.some(x => !/^\d{1,5}$/.test(x))) return null;
      vals = tok.map(Number);
    }
    if (!vals.length || vals.some(v => !Number.isInteger(v) || v < 0 || v > max)) return null;
    const out = new Uint8Array(vals.length * unit);
    vals.forEach((v, k) => {
      if (unit === 1) { out[k] = v; return; }
      const lo = v & 255, hi = v >> 8;
      out[k * 2] = endian === 'lo' ? lo : hi; out[k * 2 + 1] = endian === 'lo' ? hi : lo;
    });
    return out;
  }
  function parseAddr(s, afmt) {
    const t = String(s).trim();
    if (/^0x/i.test(t)) return /^[0-9a-f]{1,8}$/i.test(t.slice(2)) ? parseInt(t.slice(2), 16) : null;
    if (afmt === 'dec') return /^\d{1,9}$/.test(t) ? parseInt(t, 10) : null;
    return /^[0-9a-f]{1,8}$/i.test(t) ? parseInt(t, 16) : null;
  }

  function build(opts, embedded) {
    let data = new Uint8Array(0), orig = new Uint8Array(0), name = opts.name || 'fajl.bin';
    const P = loadPrefs(); let savePrefs = () => { try { localStorage.setItem(PREF_KEY, JSON.stringify(P)); } catch {} };
    let bpr = 16, cols = 16, cur = 0, nib = 0, decBuf = '', match = null, armed = false, loaded = false, loading = false, group = 0, offW = 6, chW = 7.8, savedF = 0, tipTimer = 0;
    let anchor = 0, range = null, selecting = false;
    const selected = i => range ? i >= range[0] && i <= range[1] : i === cur;
    const mod = new Set(), undo = [], redo = [];
    const prevFocus = embedded ? null : document.activeElement, prevOverflow = embedded ? '' : document.body.style.overflow;

    const ov = document.createElement('div');
    ov.className = 'hx' + (embedded ? ' hx-page' : ''); ov.tabIndex = -1;
    if (!embedded) { ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); }
    ov.setAttribute('aria-label', 'Hex editor');
    const seg = (label, p, items, extra = '') => `<div class="hx-seg" role="group" aria-label="${label}"${extra}><span class="hx-lab">${label}</span>${items.map(([v, t, tt]) => `<button type="button" class="secondary" data-p="${p}" data-v="${v}" aria-pressed="false"${tt ? ` title="${tt}"` : ''}>${t}</button>`).join('')}</div>`;
    ov.innerHTML = `
      <div class="hx-bar"><strong class="hx-title"></strong><span class="hx-spacer-flex"></span>
        <button type="button" class="secondary" data-a="file">Otvori fajl</button>
        <button type="button" class="secondary" data-a="repo">Iz repozitorijuma</button>
        <button type="button" class="secondary" data-a="undo" title="Poništi (Ctrl+Z)">Poništi</button>
        <button type="button" class="secondary" data-a="redo" title="Ponovi (Ctrl+Y)">Ponovi</button>
        <button type="button" class="secondary" data-a="dl">Preuzmi</button>
        <button type="button" class="secondary" data-a="save" hidden>Sačuvaj u nalog</button>
        <button type="button" class="secondary hx-fullscreen-btn" data-a="fullscreen" aria-pressed="false" title="Prikaži editor preko celog ekrana">⛶ Ceo ekran</button>
        <button type="button" class="danger" data-a="close">${embedded ? 'Zatvori fajl' : 'Zatvori'}</button></div>
      <div class="hx-opts">
        ${seg('Vrednosti', 'fmt', [['hex', 'HEX'], ['dec', 'DEC']])}
        ${seg('Širina', 'unit', [['1', '8 bit'], ['2', '16 bit']])}
        ${seg('Bajtovi', 'endian', [['lo', 'LO HI', 'LO HI: prvi u fajlu je niži bajt (Intel, little-endian)'], ['hi', 'HI LO', 'HI LO: prvi u fajlu je viši bajt (Motorola, big-endian)']], ' data-seg="endian"')}
        ${seg('Adrese', 'afmt', [['hex', 'HEX'], ['dec', 'DEC']])}
        <div class="hx-seg" role="group" aria-label="Broj kolona"><span class="hx-lab">Kolone</span>
          <button type="button" class="secondary" data-a="colsDec" aria-label="Manje kolona">−</button><output data-o="cols" class="hx-colsval">16</output><button type="button" class="secondary" data-a="colsInc" aria-label="Više kolona">+</button>
          <button type="button" class="secondary" data-p="cols" data-v="0" aria-pressed="false">Auto</button></div>
        <div class="hx-seg" role="group" aria-label="ASCII"><button type="button" class="secondary" data-p="ascii" data-v="toggle" aria-pressed="true">ASCII</button></div>
      </div>
      <div class="hx-tools">
        <label>Adresa <input data-i="goto" inputmode="text" autocomplete="off" spellcheck="false" placeholder="1A2B"></label><button type="button" class="secondary" data-a="goto">Idi</button>
        <label>Traži <input data-i="find" autocomplete="off" spellcheck="false" placeholder="DE AD BE EF"></label>
        <select data-i="mode" aria-label="Tip pretrage"><option value="hex">Hex</option><option value="dec">Dec</option><option value="text">Tekst</option></select>
        <button type="button" class="secondary" data-a="prev" aria-label="Prethodni">‹</button><button type="button" class="secondary" data-a="next" aria-label="Sledeći">›</button></div>
      <div class="hx-modes" role="group" aria-label="Prikaz fajla"><button type="button" class="secondary" data-graph="hex" aria-pressed="true">HEX</button><button type="button" class="secondary" data-graph="2d" aria-pressed="false">2D</button><button type="button" class="secondary" data-graph="3d" aria-pressed="false">3D</button><button type="button" class="secondary" data-map-open aria-pressed="false">Map Finder</button><button type="button" class="secondary" data-compare-open aria-pressed="false">Komparator</button></div>
      <div class="hx-wrap"><div class="hx-view"><div class="hx-space"><div class="hx-rows"></div></div></div>
        <div class="hx-graph" hidden><div class="hx-graph-tools"><button type="button" class="secondary" data-g="out">−</button><button type="button" class="secondary" data-g="in">+</button><button type="button" class="secondary" data-g="prev">‹</button><button type="button" class="secondary" data-g="next">›</button><label class="hx-dim">X <input type="number" min="2" max="64" value="16" data-dim="x"></label><label class="hx-dim">Y <input type="number" min="2" max="64" value="16" data-dim="y"></label><label><input type="checkbox" data-original> Original</label></div><canvas aria-label="Grafički prikaz vrednosti"></canvas><small class="hx-graph-label"></small></div>
        <div class="hx-map" hidden><div class="hx-map-tools"><button type="button" class="secondary" data-map-scan>Brzo skeniranje</button><button type="button" class="secondary" data-map-detail>Detaljno</button><button type="button" class="secondary" data-map-stop>Stop</button><button type="button" class="secondary" data-map-close>Zatvori</button></div><small data-map-status role="status">Potencijalne mape — heuristička procena, ne potvrđene ECU mape.</small><label>Minimalna ocena <select data-map-filter><option>72</option><option>80</option><option>90</option></select></label><div class="hx-map-results"></div></div><div class="hx-compare" hidden><div class="hx-compare-tools"><button type="button" class="secondary" data-c="pick">Otvori drugi fajl</button><button type="button" class="secondary" data-c="repo">Iz repozitorijuma</button><button type="button" class="secondary" data-c="original">Uporedi sa originalom</button><button type="button" class="secondary" data-c="refresh">Osveži</button><label><input type="checkbox" data-c="only"> Samo razlike</label><button type="button" class="secondary" data-c="close">Zatvori</button><input type="file" hidden data-c="file" data-no-drop></div><small data-c="summary" role="status"></small><div class="hx-compare-tools"><span data-c="position"></span><label><span data-c="addressLabel">Adresa</span> <input data-c="addr" placeholder="0"></label><button type="button" class="secondary" data-c="goto">Idi</button></div><div class="hx-compare-scroll"><div class="hx-compare-space"><table><thead><tr><th>Adresa</th><th>Trenutni fajl</th><th>Drugi fajl</th></tr></thead><tbody></tbody></table></div></div></div><div class="hx-tip" aria-hidden="true"></div>
        <div class="hx-empty"><p>Nije otvoren ECU fajl. Izaberite „Otvori fajl“ iz gornje trake.</p></div></div>
      <div class="hx-navrow"><button type="button" class="secondary" data-a="top" title="Početak fajla (Ctrl+Home)" aria-label="Početak fajla">⤒</button>
        <input type="range" class="hx-nav" data-i="nav" min="0" max="0" step="1" value="0" aria-label="Pozicija u fajlu">
        <button type="button" class="secondary" data-a="end" title="Kraj fajla (Ctrl+End)" aria-label="Kraj fajla">⤓</button><span class="hx-navlab"></span></div>
      <div class="hx-edit"><label>Upiši vrednosti od izabrane adrese <input title="Za više vrednosti: prevucite mišem ili Shift+klik; jedna vrednost popunjava ceo izbor." data-i="write" autocomplete="off" spellcheck="false" placeholder="npr. 00 FF 1A"></label><button type="button" class="secondary" data-a="write">Upiši</button></div>
      <div class="hx-foot"><span class="hx-info"></span><span class="hx-status" role="status"></span></div>
      <div class="hx-repo" hidden aria-hidden="true">
        <div class="hx-repo-card" role="dialog" aria-modal="true" aria-labelledby="hxRepoTitle">
          <div class="hx-repo-head"><div><strong id="hxRepoTitle">Otvori iz repozitorijuma</strong><small>Izaberi vozilo, zatim ECU fajl</small></div><button type="button" class="secondary hx-repo-close" data-a="repoClose" aria-label="Zatvori izbor fajla">✕</button></div>
          <div class="hx-repo-picker">
            <label class="hx-repo-field"><span>Vozilo</span><select data-i="repoVehicle" aria-label="Izaberi vozilo"><option value="">Izaberi vozilo…</option></select></label>
            <button type="button" class="secondary hx-repo-refresh" data-a="repoRefresh">Osveži</button>
          </div>
          <div class="hx-repo-section-head"><span>Fajlovi</span><small data-o="repoStatus" role="status"></small></div>
          <div class="hx-repo-list" data-o="repoList"></div>
        </div>
      </div>
      <input type="file" hidden data-i="pick" data-no-drop>`;
    const $ = s => ov.querySelector(s), $$ = s => [...ov.querySelectorAll(s)];
    const view = $('.hx-view'), space = $('.hx-space'), rowsEl = $('.hx-rows'), info = $('.hx-info'), status = $('.hx-status'), tip = $('.hx-tip'), emptyEl = $('.hx-empty'), nav = $('[data-i=nav]'), navLab = $('.hx-navlab'), findMode = $('[data-i=mode]');
    const repoEl = $('.hx-repo'), repoList = $('[data-o=repoList]'), repoStatus = $('[data-o=repoStatus]'), repoVehicle = $('[data-i=repoVehicle]');
    let repoRows = [], repoBusy = false, repoTarget = "main", repoSession = 0;
    $('.hx-title').textContent = embedded ? 'Hex editor' : name;
    if (opts.onSave) $('[data-a=save]').hidden = false;
    findMode.value = P.fmt;
    const say = (t, bad) => { status.textContent = t || ''; status.classList.toggle('hx-bad', !!bad); };

    // ---- geometrija i mapiranje skrola (za velike fajlove visina se ograničava) ----
    const digs = () => P.fmt === 'hex' ? P.unit * 2 : (P.unit === 1 ? 3 : 5);
    const gs = () => P.unit === 1 ? 4 : 2;
    const rowCount = () => Math.max(1, Math.ceil(data.length / bpr));
    const viewH = () => view.clientHeight || 400, viewRows = () => viewH() / RH;
    const spaceH = () => Math.min(rowCount() * RH, MAXH), scaled = () => rowCount() * RH > MAXH;
    function firstF() {
      if (!scaled()) return view.scrollTop / RH;
      const ms = Math.max(1, spaceH() - viewH()), span = Math.max(0, rowCount() - viewRows());
      return view.scrollTop / ms * span;
    }
    function scrollForRow(r) {
      r = Math.max(0, r); if (!scaled()) return r * RH;
      const span = Math.max(1, rowCount() - viewRows()), ms = Math.max(0, spaceH() - viewH());
      return Math.min(ms, r / span * ms);
    }
    const offText = o => P.afmt === 'hex' ? hexN(o, offW) : String(o).padStart(offW, '0');
    const cellSize = i => (P.unit === 2 && i + 1 < data.length) ? 2 : 1;
    const readCell = (i, sz = cellSize(i)) => sz === 2 ? (P.endian === 'lo' ? data[i] | data[i + 1] << 8 : data[i] << 8 | data[i + 1]) : data[i];
    function writeCell(i, v, g) {
      if (cellSize(i) === 2) { const lo = v & 255, hi = (v >> 8) & 255; put(i, P.endian === 'lo' ? lo : hi, g); put(i + 1, P.endian === 'lo' ? hi : lo, g); }
      else put(i, v & 255, g);
    }
    const cellText = (i, sz) => { const v = readCell(i, sz); return P.fmt === 'hex' ? hexN(v, sz * 2) : String(v); };

    function measure() {
      const s = document.createElement('span'); s.style.cssText = 'position:absolute;visibility:hidden;white-space:pre'; s.textContent = '0'.repeat(20);
      rowsEl.append(s); const w = s.getBoundingClientRect().width / 20; s.remove(); if (w > 2) chW = w;
    }
    function autoCols() {
      const u = P.unit, g = gs();
      const avail = (view.clientWidth || window.innerWidth) - 16 - 20 - offW * chW - 14 - (P.ascii ? 14 : 0);
      const per = digs() * chW + 6 + 8 / g + (P.ascii ? u * chW : 0);
      let n = Math.min(Math.floor(avail / per), 16 / u);
      if (n >= g) n -= n % g;
      return Math.max(1, n);
    }
    function layout() {
      const oldTop = Math.floor(firstF()) * bpr;
      measure();
      offW = P.afmt === 'hex' ? (data.length > 0xFFFFFF ? 8 : 6) : Math.max(6, String(Math.max(0, data.length - 1)).length);
      cols = P.cols || autoCols(); const oldBpr = bpr; bpr = cols * P.unit;
      space.style.height = spaceH() + 'px';
      rowsEl.dataset.f = P.fmt; rowsEl.style.setProperty('--d', digs());
      ov.classList.toggle('hx-u2', P.unit === 2); ov.classList.toggle('hx-noasc', !P.ascii);
      if (comparePanel.hidden) nav.max = Math.max(0, rowCount() - 1);
      if (loaded && bpr !== oldBpr) view.scrollTop = scrollForRow(Math.floor(oldTop / bpr));
      syncOpts();
    }
    function syncOpts() {
      for (const b of $$('[data-p]')) {
        const p = b.dataset.p, on = p === 'ascii' ? P.ascii : p === 'cols' ? P.cols === 0 : String(P[p]) === b.dataset.v;
        b.setAttribute('aria-pressed', String(on));
      }
      $$('[data-seg=endian] button').forEach(b => { b.disabled = P.unit === 1; });
      $('[data-seg=endian]').classList.toggle('hx-off', P.unit === 1);
      $('[data-o=cols]').textContent = cols;
      $('[data-i=goto]').placeholder = P.afmt === 'hex' ? '1A2B' : '6699';
      const w = $('[data-i=write]'), f = $('[data-i=find]'), two = P.unit === 2;
      w.placeholder = 'npr. ' + (P.fmt === 'hex' ? (two ? '00FF 1A2B' : '00 FF 1A') : (two ? '255 6699' : '0 255 26'));
      if (findMode.value !== 'text') f.placeholder = findMode.value === 'hex' ? (two ? 'DEAD BEEF' : 'DE AD BE EF') : (two ? '57005 48879' : '222 173 190');
      else f.placeholder = 'tekst';
    }

    let graphMode = 'hex', graphStart = 0, span = 256, angle = -.65, tilt = .65, zoom = 1, points = [], lastCur = -1;
    const graph = $('.hx-graph'), canvas = graph.querySelector('canvas'), ctx = canvas.getContext('2d');
    const dim = k => Math.max(2, Math.min(64, Math.round(+graph.querySelector(`[data-dim=${k}]`).value || 16)));
    const count = () => graphMode === '3d' ? dim('x') * dim('y') : span;
    const originalValue = i => cellSize(i) === 2 ? (P.endian === 'lo' ? orig[i] | orig[i+1]<<8 : orig[i]<<8 | orig[i+1]) : orig[i];
    function drawGraph() {
      if (graphMode === 'hex' || !ctx) return;
      if (cur !== lastCur) { if (cur < graphStart || cur >= graphStart + count()*P.unit) graphStart = cur; lastCur = cur; }
      graphStart = Math.max(0, Math.min(graphStart, Math.max(0,data.length-P.unit))); graphStart -= graphStart % P.unit;
      const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1); canvas.width = Math.round(w*dpr); canvas.height = Math.round(h*dpr); ctx.setTransform(dpr,0,0,dpr,0,0);
      ctx.clearRect(0,0,w,h); points = []; const max = P.unit===2?65535:255, n = Math.min(count(),Math.ceil((data.length-graphStart)/P.unit));
      const fg = getComputedStyle(ov).color; ctx.font='11px monospace'; ctx.fillStyle=fg;
      if (!n) { ctx.fillText('Otvorite ECU fajl.',12,24); return; }
      const val = j => readCell(graphStart+j*P.unit), addr = j => graphStart+j*P.unit;
      const changed = j => mod.has(addr(j)) || (P.unit===2 && mod.has(addr(j)+1));
      const original = graph.querySelector('[data-original]').checked;
      if (graphMode==='2d') {
        const x=j=>40+j/Math.max(1,n-1)*(w-54), y=v=>h-25-v/max*(h-45);
        for(let k=0;k<=4;k++){const v=max*k/4;ctx.strokeStyle='#7775';ctx.beginPath();ctx.moveTo(40,y(v));ctx.lineTo(w-14,y(v));ctx.stroke();ctx.fillStyle=fg;ctx.fillText(String(Math.round(v)),2,y(v)+3);}
        const line=(get,color)=>{ctx.strokeStyle=color;ctx.beginPath();for(let j=0;j<n;j++){const a=x(j),b=y(get(j));j?ctx.lineTo(a,b):ctx.moveTo(a,b);}ctx.stroke();};
        if(original)line(j=>originalValue(addr(j)),'#9ca3af');line(val,'#38bdf8');
        for(let j=0;j<n;j++){points.push({x:x(j),y:y(val(j)),j});if(changed(j)||addr(j)===cur){ctx.fillStyle=addr(j)===cur?'#facc15':'#ef4444';ctx.fillRect(x(j)-2,y(val(j))-2,5,5);}}
      } else {
        const nx=dim('x'),ny=dim('y'), scale=Math.min(w*.65,h*.65)*zoom;
        const project=(j,v)=>{const a=(j%nx)/(nx-1)-.5,b=Math.floor(j/nx)/(ny-1)-.5;const rx=a*Math.cos(angle)-b*Math.sin(angle),ry=a*Math.sin(angle)+b*Math.cos(angle);return {x:w/2+rx*scale,y:h*.58+ry*scale*tilt-v/max*scale*.65,j,depth:ry};};
        points=Array.from({length:n},(_,j)=>project(j,val(j)));const faces=[];
        for(let j=0;j<n;j++)if(j%nx<nx-1&&j+nx+1<n)faces.push([j,j+1,j+nx+1,j+nx]);
        faces.sort((a,b)=>a.reduce((t,j)=>t+points[j].depth,0)-b.reduce((t,j)=>t+points[j].depth,0));
        for(const f of faces){ctx.beginPath();f.forEach((j,k)=>k?ctx.lineTo(points[j].x,points[j].y):ctx.moveTo(points[j].x,points[j].y));ctx.closePath();ctx.fillStyle=`hsla(${220-220*f.reduce((t,j)=>t+val(j),0)/(4*max)},80%,50%,.78)`;ctx.fill();ctx.strokeStyle='#17202b88';ctx.stroke();}
        if(original){ctx.strokeStyle='#a3a3a3';for(let j=0;j<n;j++){const a=project(j,originalValue(addr(j)));for(const k of [j%nx<nx-1?j+1:n,j+nx])if(k<n){const b=project(k,originalValue(addr(k)));ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();}}}
        for(const p of points)if(changed(p.j)||addr(p.j)===cur||!faces.length){ctx.fillStyle=addr(p.j)===cur?'#facc15':changed(p.j)?'#ef4444':'#38bdf8';ctx.fillRect(p.x-2,p.y-2,5,5);}
      }
      $('.hx-graph-label').textContent=`0x${hexN(graphStart,1)} – 0x${hexN(addr(n-1),1)} · ${n} vrednosti · žuto: izbor, crveno: izmena`;
    }
    const mapPanel=$('.hx-map'), mapStatus=$('[data-map-status]'), mapList=$('.hx-map-results');
    let mapWorker=null,mapResults=[];
    function stopMap(){if(mapWorker){mapWorker.terminate();mapWorker=null;mapStatus.textContent='Skeniranje zaustavljeno.';}}
    function resetMap(){stopMap();mapResults=[];mapList.replaceChildren();mapStatus.textContent='Pokrenite skeniranje učitanog fajla.';}
    function showMaps(){mapList.replaceChildren();for(const m of mapResults.filter(m=>m.score>=+$('[data-map-filter]').value)){const row=document.createElement('div');row.className='hx-map-row';const preview=document.createElement('canvas');preview.width=80;preview.height=48;const c=preview.getContext('2d');const vals=Array.from({length:m.x*m.y},(_,j)=>{const i=m.a+j*m.u;return m.u===1?data[i]:m.e==='lo'?data[i]+256*data[i+1]:256*data[i]+data[i+1];});const lo=Math.min(...vals),hi=Math.max(...vals);vals.forEach((v,j)=>{c.fillStyle=`hsl(${220-220*(v-lo)/Math.max(1,hi-lo)},75%,50%)`;c.fillRect(j%m.x*80/m.x,Math.floor(j/m.x)*48/m.y,Math.ceil(80/m.x),Math.ceil(48/m.y));});row.append(preview);const label=document.createElement('span');label.textContent=`0x${hexN(m.a,6)} · ${m.x}×${m.y} · ${m.u*8} bit ${m.u===2?(m.e==='lo'?'LO HI':'HI LO'):''} · ocena ${m.score}/100`;row.append(label);for(const mode of ['hex','2d','3d']){const btn=document.createElement('button');btn.type='button';btn.className='secondary';btn.textContent=mode.toUpperCase();btn.onclick=()=>{mapPanel.hidden=true;P.unit=m.u;P.endian=m.e;layout();graph.querySelector('[data-dim=x]').value=m.x;graph.querySelector('[data-dim=y]').value=m.y;span=m.x*m.y;setCur(m.a,true);switchGraph(mode);};row.append(btn);}mapList.append(row);}}
    function scanMaps(detailed){if(mobileViews.matches)return;resetMap();if(!data.length){mapStatus.textContent='Prvo otvorite fajl.';return;}try{const worker=new Worker(new URL('./src/js/map-finder-worker.js',document.baseURI));mapWorker=worker;worker.onmessage=({data:m})=>{if(mapWorker!==worker)return;mapStatus.textContent=`Skeniranje: ${m.progress}%`;if(m.results){mapResults=m.results;showMaps();mapStatus.textContent=`${mapResults.length} kandidata (najviše 300). Ocena nije verovatnoća; proverite ručno.`;worker.terminate();mapWorker=null;}};worker.onerror=()=>{stopMap();mapStatus.textContent='Skeniranje nije uspelo.';};const copy=data.slice();worker.postMessage({buffer:copy.buffer,detailed},[copy.buffer]);}catch(e){mapStatus.textContent='Web Worker nije dostupan: '+e.message;}}
    const mobileViews=window.matchMedia('(max-width:640px), (hover:none) and (pointer:coarse) and (max-width:950px)');
    const comparePanel=$('.hx-compare'), C=k=>comparePanel.querySelector(`[data-c="${k}"]`);
    let other=null, otherName='', diffRows=[], compareToken=0, compareBusy=false, compareBpr=0;
    const compareScroll=comparePanel.querySelector('.hx-compare-scroll'), compareSpace=comparePanel.querySelector('.hx-compare-space'), compareTable=comparePanel.querySelector('table'), CRH=30, CH=30;
    function closeCompare(){comparePanel.hidden=true;syncMapMode();render();}
    function resetCompare(){compareToken++;compareBusy=false;other=null;diffRows=[];compareScroll.scrollTop=0;compareSpace.style.height='0px';C('summary').textContent='Otvorite drugi fajl za poređenje.';C('position').textContent='';comparePanel.querySelector('tbody').replaceChildren();closeCompare();}
    function compareGeometry(){const total=C('only').checked?diffRows.length:Math.ceil(Math.max(data.length,other?.length||0)/bpr), h=compareScroll.clientHeight||400, height=Math.min(MAXH,total*CRH+CH), maxScroll=Math.max(0,height-h), maxRow=Math.max(0,total-Math.max(1,(h-CH)/CRH));return {total,h,height,maxScroll,maxRow};}
    function syncCompareNav(g,first){nav.max=Math.max(0,Math.ceil(g.maxRow));nav.value=Math.min(+nav.max,first);const a=(C('only').checked?diffRows[first]??0:first)*bpr;navLab.textContent=g.total?(P.afmt==='hex'?'0x'+hexN(a,offW):String(a)):'';}
    function drawCompare(){if(compareBusy||!other||comparePanel.hidden)return; if(compareBpr!==bpr){scanCompare();return;}const only=C('only').checked,g=compareGeometry();compareSpace.style.height=g.height+'px';const top=compareScroll.scrollTop, f=g.maxScroll?top/g.maxScroll*g.maxRow:0, first=Math.floor(f+1e-8), count=Math.ceil(g.h/CRH)+2;compareTable.style.top=Math.max(0,top-(f-first)*CRH)+'px';syncCompareNav(g,first);C('position').textContent=`${P.fmt.toUpperCase()} · ${P.unit*8} bit${P.unit===2?' · '+(P.endian==='lo'?'LO HI':'HI LO'):''} · red ${g.total?first+1:0} / ${g.total}`;C('addressLabel').textContent=P.afmt.toUpperCase()+' adresa';const body=compareTable.querySelector('tbody');body.replaceChildren();const frag=document.createDocumentFragment();for(let j=first;j<Math.min(g.total,first+count);j++){const a=(only?diffRows[j]:j)*bpr,tr=document.createElement('tr'),addr=document.createElement('td'),link=document.createElement('button');link.className='secondary';link.textContent=offText(a);link.onclick=()=>{switchGraph('hex');setCur(Math.min(a,data.length-1),true);};link.disabled=a>=data.length;addr.append(link);tr.append(addr);for(const bytes of [data,other]){const td=document.createElement('td');for(let i=a;i<Math.min(a+bpr,Math.max(data.length,other.length));i+=P.unit){const cell=document.createElement('span'),sz=Math.min(P.unit,bytes.length-i);let v=sz===2?(P.endian==='lo'?bytes[i]|bytes[i+1]<<8:bytes[i]<<8|bytes[i+1]):bytes[i];cell.textContent=sz<=0?'--':P.fmt==='hex'?hexN(v,sz*2):String(v);cell.style.minWidth=(P.fmt==='hex'?P.unit*2:P.unit===2?5:3)+'ch';for(let k=0;k<P.unit;k++)if(data[i+k]!==other[i+k])cell.className='hx-diff';td.append(cell);}tr.append(td);}frag.append(tr);}body.append(frag);}
    compareScroll.addEventListener('scroll',drawCompare,{passive:true});
    async function scanCompare(){if(!loaded||!other)return;const token=++compareToken, stride=bpr;compareBpr=stride;compareBusy=true;diffRows=[];nav.max=0;nav.value=0;navLab.textContent="";compareScroll.scrollTop=0;comparePanel.querySelector('tbody').replaceChildren();C('position').textContent='';let changed=0,added=0,missing=0;const n=Math.max(data.length,other.length);for(let a=0;a<n;a+=stride){let different=false;for(let i=a;i<Math.min(a+stride,n);i++){if(data[i]!==other[i]){different=true;if(i>=data.length)added++;else if(i>=other.length)missing++;else changed++;}}if(different)diffRows.push(a/stride);if(a%262144<stride){C('summary').textContent=`Poređenje ${Math.floor(a/Math.max(1,n)*100)}%`;await new Promise(r=>setTimeout(r,0));if(token!==compareToken)return;}}compareBusy=false;if(stride!==bpr){scanCompare();return;}C('summary').textContent=`${name} (${data.length} B) ↔ ${otherName} (${other.length} B) · ${changed} različitih bajtova · ${added} samo u drugom · ${missing} samo u trenutnom`;drawCompare();}
    $('[data-compare-open]').onclick=()=>{if(mobileViews.matches)return;if(!comparePanel.hidden)return closeCompare();if(!loaded)return say('Prvo otvorite fajl.',true);switchGraph('hex');comparePanel.hidden=false;syncMapMode();if(other)scanCompare();else {nav.max=0;nav.value=0;navLab.textContent="";C('summary').textContent='Otvorite drugi fajl za poređenje.';}};
    C('repo').onclick=()=>loadRepo(false,'compare');C('pick').onclick=()=>C('file').click();C('file').onchange=async()=>{const f=C('file').files[0];C('file').value='';if(!f)return;if(f.size>MAX_BYTES){C('summary').textContent='Fajl je veći od 32 MB.';return;}const token=++compareToken;compareBusy=false;try{const buf=await f.arrayBuffer();if(token!==compareToken)return;other=new Uint8Array(buf);otherName=f.name;scanCompare();}catch(e){C('summary').textContent='Učitavanje nije uspelo.';}};
    C('original').onclick=()=>{other=orig.slice();otherName='Original';scanCompare();};C('refresh').onclick=scanCompare;C('close').onclick=closeCompare;C('only').onchange=()=>{compareScroll.scrollTop=0;drawCompare();};C('goto').onclick=()=>{if(!other||compareBusy)return;const a=parseAddr(C('addr').value,P.afmt);if(a==null||a>=Math.max(data.length,other.length))return;C('only').checked=false;drawCompare();const g=compareGeometry();compareScroll.scrollTop=g.maxRow?Math.min(g.maxScroll,Math.floor(a/bpr)/g.maxRow*g.maxScroll):0;drawCompare();};
    function syncMapMode(){ $('[data-compare-open]').setAttribute('aria-pressed',String(!comparePanel.hidden)); $('[data-map-open]').setAttribute('aria-pressed',String(!mapPanel.hidden && comparePanel.hidden)); $$('[data-graph]').forEach(b=>b.setAttribute('aria-pressed',String(comparePanel.hidden && mapPanel.hidden && b.dataset.graph===graphMode))); }
    $('[data-map-open]').onclick=()=>{if(!mobileViews.matches){comparePanel.hidden=true;mapPanel.hidden=!mapPanel.hidden;syncMapMode();}};$('[data-map-close]').onclick=()=>{mapPanel.hidden=true;syncMapMode();};$('[data-map-scan]').onclick=()=>scanMaps(false);$('[data-map-detail]').onclick=()=>scanMaps(true);$('[data-map-stop]').onclick=stopMap;$('[data-map-filter]').onchange=showMaps;
    function switchGraph(mode){comparePanel.hidden=true;if(mobileViews.matches)mode='hex';mapPanel.hidden=true;graphMode=mode;graph.hidden=mode==='hex';view.style.visibility=mode==='hex'?'':'hidden';graphStart=cur;lastCur=cur;syncMapMode();graph.classList.toggle('is3d',mode==='3d');drawGraph();}
    $$('[data-graph]').forEach(b=>b.addEventListener('click',()=>switchGraph(b.dataset.graph)));
    graph.addEventListener('change',drawGraph);
    graph.addEventListener('click',e=>{const g=e.target.dataset.g;if(!g)return;if(g==='in'||g==='out'){const f=g==='in'?.5:2;if(graphMode==='2d')span=Math.max(16,Math.min(4096,span*f));else zoom=Math.max(.4,Math.min(3,zoom/f));}else {graphStart=Math.max(0,Math.min(data.length-P.unit,graphStart+(g==='next'?1:-1)*count()*P.unit));}drawGraph();});
    let drag=null;canvas.addEventListener('pointerdown',e=>{drag={x:e.clientX,y:e.clientY,a:angle,t:tilt,m:false};canvas.setPointerCapture(e.pointerId);});
    canvas.addEventListener('pointermove',e=>{if(!drag)return;const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(Math.hypot(dx,dy)>5)drag.m=true;if(drag.m&&graphMode==='3d'){angle=drag.a+dx*.012;tilt=Math.max(.15,Math.min(1,drag.t+dy*.005));drawGraph();}});
    canvas.addEventListener('pointercancel',()=>drag=null);
    canvas.addEventListener('pointerup',e=>{if(!drag)return;if(!drag.m&&points.length){const r=canvas.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;let best=points[0],dist=Infinity;for(const p of points){const d=graphMode==='2d'?Math.abs(p.x-x):Math.hypot(p.x-x,p.y-y);if(d<dist){dist=d;best=p;}}setCur(graphStart+best.j*P.unit);}drag=null;});
    canvas.addEventListener('wheel',e=>{if(graphMode!=='3d')return;e.preventDefault();zoom=Math.max(.4,Math.min(3,zoom*(e.deltaY>0?.9:1.1)));drawGraph();},{passive:false});
    // ---- crtanje ----
    function render() {
      if (embedded && !ov.isConnected) return;
      const rows = rowCount(), f = firstF(), start = Math.max(0, Math.floor(f) - 1), end = Math.min(rows, start + Math.ceil(viewH() / RH) + 3);
      const u = P.unit, dg = digs(), curSz = data.length ? cellSize(cur) : 1;
      let h = '';
      for (let r = start; r < end; r++) {
        const o = r * bpr; let hx = '', tx = '';
        for (let c = 0; c < cols; c++) {
          const i = o + c * u;
          if (i >= data.length) { hx += `<i class="p">${'0'.repeat(dg)}</i>`; continue; }
          const sz = cellSize(i); let cls = '';
          if (mod.has(i) || (sz === 2 && mod.has(i + 1))) cls += ' m';
          if (match && i < match.start + match.len && i + sz > match.start) cls += ' f';
          if (selected(i)) cls += ' c';
          hx += `<i data-i="${i}"${cls ? ` class="${cls.trim()}"` : ''}>${cellText(i, sz)}</i>`;
          if (P.ascii) for (let k = 0; k < sz; k++) {
            const j = i + k; let a = '';
            if (mod.has(j)) a += ' m';
            if (match && j >= match.start && j < match.start + match.len) a += ' f';
            if (selected(j - j % u)) a += ' c';
            tx += `<i data-i="${j}"${a ? ` class="${a.trim()}"` : ''}>${asc(data[j])}</i>`;
          }
        }
        h += `<div class="hx-row"><span class="hx-off">${offText(o)}</span><span class="hx-hex">${hx}</span>${P.ascii ? `<span class="hx-asc">${tx}</span>` : ''}</div>`;
      }
      rowsEl.style.transform = `translateY(${view.scrollTop + (start - f) * RH}px)`;
      rowsEl.innerHTML = h;
      savedF = f;
      const top = Math.floor(f);
      if (comparePanel.hidden) { nav.max=Math.max(0,rowCount()-1); if (+nav.value !== top) nav.value = top;
      navLab.textContent = data.length ? (P.afmt === 'hex' ? '0x' + hexN(top * bpr, offW) : String(top * bpr)) : ''; } else if(!other||compareBusy){nav.max=0;nav.value=0;navLab.textContent='';}
      emptyEl.hidden = data.length > 0 || loading || graphMode !== "hex";
      drawGraph();
    }
    let raf = 0; const schedule = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; render(); }); };
    function reveal(i, center) {
      const r = Math.floor(i / bpr), f = firstF(), vr = viewRows();
      if (center) view.scrollTop = scrollForRow(r - vr / 2 + 1);
      else {
        const top = Math.ceil(f - 1e-6), bot = Math.floor(f + vr + 1e-6);
        if (r < top) view.scrollTop = scrollForRow(r - 1); else if (r + 1 > bot) view.scrollTop = scrollForRow(r + 2 - vr);
      }
      render();
    }
    function refreshInfo() {
      $('[data-a=undo]').disabled = !undo.length; $('[data-a=redo]').disabled = !redo.length;
      if (!data.length) { info.textContent = ''; return; }
      const sz = cellSize(cur); let val;
      if (sz === 2) { const v = readCell(cur, 2); val = `16 bit ${P.endian === 'lo' ? 'LO HI' : 'HI LO'}: ${hexN(v, 4)} = ${v} (bajtovi ${hexN(data[cur], 2)} ${hexN(data[cur + 1], 2)})`; }
      else val = `8 bit: ${hexN(data[cur], 2)} = ${data[cur]}`;
      info.textContent = (range ? `Izabrano ${(range[1]-range[0])/P.unit+1} vrednosti · 0x${hexN(range[0],1)}–0x${hexN(range[1],1)} · ` : "") + `Pozicija 0x${hexN(cur, 1)} (${cur}) · ${val} · ukupno ${data.length.toLocaleString('sr-RS')} B · izmenjeno ${mod.size}`;
    }
    function setCur(i, center, extend = false) {
      if (!data.length) return;
      i = Math.max(0, Math.min(data.length - 1, i)); cur = i - i % P.unit; if (extend) range = [Math.min(anchor, cur), Math.max(anchor, cur)]; else { anchor = cur; range = null; } nib = 0; decBuf = ''; reveal(cur, center); refreshInfo();
    }
    function onScroll() {
      schedule();
      if (!data.length) return;
      tip.textContent = (P.afmt === 'hex' ? '0x' + hexN(Math.floor(firstF()) * bpr, offW) : String(Math.floor(firstF()) * bpr));
      tip.classList.add('on'); clearTimeout(tipTimer); tipTimer = setTimeout(() => tip.classList.remove('on'), 900);
    }

    // ---- izmene ----
    function put(i, v, g) {
      if (data[i] === v) return;
      undo.push({ i, o: data[i], n: v, g }); if (undo.length > MAX_UNDO) { const oldest=undo[0].g; while(undo.length && undo[0].g===oldest) undo.shift(); } redo.length = 0;
      data[i] = v; data[i] !== orig[i] ? mod.add(i) : mod.delete(i); armed = false;
    }
    function step(from, to) {
      const e = from.pop(); if (!e) return;
      const g = e.g; let x = e;
      for (;;) {
        const val = from === undo ? x.o : x.n; data[x.i] = val; data[x.i] !== orig[x.i] ? mod.add(x.i) : mod.delete(x.i); to.push(x);
        const nx = from[from.length - 1]; if (g == null || !nx || nx.g !== g) break; x = from.pop();
      }
      setCur(x.i); say('');
    }
    function writeBytes() {
      if (!data.length) return say('Prvo otvorite fajl.', true);
      const b = parseValues($('[data-i=write]').value, P.fmt, P.unit, P.endian);
      if (!b) return say(P.fmt === 'hex' ? 'Unesite vrednosti u hex formatu, ' + $('[data-i=write]').placeholder + '.' : 'Unesite decimalne vrednosti (0–' + (P.unit === 2 ? 65535 : 255) + ') razdvojene razmakom.', true);
      if (range && range[0] !== range[1]) {
        const [lo, hi] = range, len = hi-lo+P.unit;
        if (hi+P.unit > data.length) return say('Izbor sadrži nepotpunu vrednost.', true);
        if (b.length !== P.unit && b.length !== len) return say('Unesite jednu vrednost za ceo izbor ili tačno '+len/P.unit+' vrednosti.', true);
        if (len > MAX_UNDO) return say('Izaberite najviše '+Math.floor(MAX_UNDO/P.unit)+' vrednosti po izmeni.', true);
        const g = ++group; for(let k=0;k<len;k++) put(lo+k,b[k%b.length],g);
        render(); refreshInfo(); return say(`Upisano ${len/P.unit} vrednosti.`);
      }
      if (cur + b.length > data.length) return say('Upis prelazi kraj fajla.', true);
      const g = ++group; b.forEach((v, k) => put(cur + k, v, g));
      setCur(cur + b.length - 1); render(); say(`Upisano ${b.length} B.`);
    }
    function find(dir) {
      if (!data.length) return say('Prvo otvorite fajl.', true);
      const raw = $('[data-i=find]').value; if (!raw.trim()) return say('Unesite šta se traži.', true);
      const mode = findMode.value, pat = mode === 'text' ? new TextEncoder().encode(raw) : parseValues(raw, mode, P.unit, P.endian);
      if (!pat || !pat.length) return say('Neispravan niz vrednosti.', true);
      const n = data.length, m = pat.length; let from = match ? (dir > 0 ? match.start + 1 : match.start - 1) : (dir > 0 ? cur : cur - 1);
      const at = i => { for (let k = 1; k < m; k++) if (data[i + k] !== pat[k]) return false; return true; };
      let found = -1;
      for (let pass = 0; pass < 2 && found < 0; pass++) {
        if (dir > 0) { let i = from < 0 ? 0 : from; while ((i = data.indexOf(pat[0], i)) !== -1 && i + m <= n) { if (at(i)) { found = i; break; } i++; } }
        else { let i = Math.min(from, n - m); while (i >= 0 && (i = data.lastIndexOf(pat[0], i)) !== -1) { if (i + m <= n && at(i)) { found = i; break; } i--; } }
        from = dir > 0 ? 0 : n - m;
      }
      if (found < 0) { match = null; render(); return say('Nije pronađeno.', true); }
      match = { start: found, len: m }; setCur(found, true); say(`Pronađeno na 0x${hexN(found, 1)} (${found}).`);
    }

    // ---- fajl ----
    const currentBlob = () => new Blob([data], { type: 'application/octet-stream' });
    function outName() {
      if (!mod.size) return name;
      return /\.[^.\\/]{1,8}$/.test(name) ? name.replace(/(\.[^.]+)$/, '_edit$1') : name + '_edit';
    }
    async function download() {
      if (!data.length) return say('Nema fajla za preuzimanje.', true);
      const blob = currentBlob(), fn = outName();
      if (globalThis.NativeBridge?.saveFile) { await NativeBridge.saveFile(fn, blob, 'application/octet-stream'); return; }
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = fn; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    }
    async function saveToOrder() {
      const fn = outName();
      if (!mod.size) return say('Nema izmena za čuvanje.', true);
      const btn = $('[data-a=save]'); btn.disabled = true; say('Čuvanje u nalog…');
      try { await opts.onSave(new File([data], fn, { type: 'application/octet-stream' }), fn); orig = data.slice(); mod.clear(); armed = false; say('Sačuvano kao novi fajl: ' + fn); render(); refreshInfo(); }
      catch (e) { say(e.message || 'Čuvanje nije uspelo.', true); }
      finally { btn.disabled = false; }
    }
    function setData(buf, nm) {
      if (buf.byteLength > MAX_BYTES) { say('Fajl je veći od 32 MB.', true); return false; }
      resetCompare(); resetMap(); data = new Uint8Array(buf); orig = data.slice(); mod.clear(); undo.length = 0; redo.length = 0; match = null; range = null; anchor = 0; cur = 0; nib = 0; decBuf = ''; armed = false; loaded = true; loading = false;
      if (nm) { name = nm; $('.hx-title').textContent = nm; }
      graphStart = 0; lastCur = -1; view.scrollTop = 0; layout(); render(); refreshInfo(); say(data.length ? '' : 'Fajl je prazan.'); return true;
    }
    async function loadFile(f) {
      if (!f) return;
      if (mod.size && !armed) { armed = true; return say('Postoje nesačuvane izmene. Izaberite fajl ponovo za odbacivanje.', true); }
      if (f.size > MAX_BYTES) return say('Fajl je veći od 32 MB.', true);
      loading = true; say('Učitavanje…'); try { setData(await f.arrayBuffer(), f.name); } catch (e) { loading = false; say(e.message || 'Fajl nije moguće učitati.', true); }
    }
    const repoFilename = x => String(x?.name || '').split('--').slice(2).join('--') || String(x?.name || 'fajl.bin');
    const repoCategory = x => String(x?.name || '').split('--')[0] || '';
    const repoOrderLabel = o => o?.order_number ? String(o.order_number) : 'Nalog ' + String(o?.id || '');
    const repoVehicleLabel = o => [o?.vehicle_make, o?.vehicle_model, o?.vehicle_engine].filter(Boolean).join(' ') || 'Vozilo';
    function closeRepo() { repoSession++; repoEl.hidden = true; repoEl.setAttribute('aria-hidden', 'true'); }
    const repoVehicleKey = o => String(o?.vehicle_id || o?.vehicle_vin || [o?.vehicle_make, o?.vehicle_model, o?.vehicle_engine, o?.registration].filter(Boolean).join('|') || o?.id || 'vehicle');
    function fillRepoVehicles() {
      if (!repoVehicle) return;
      const previous = repoVehicle.value;
      const vehicles = new Map();
      for (const { o } of repoRows) {
        const key = repoVehicleKey(o);
        if (!vehicles.has(key)) vehicles.set(key, { o, count: 0 });
        vehicles.get(key).count++;
      }
      repoVehicle.replaceChildren();
      const first = document.createElement('option'); first.value = ''; first.textContent = vehicles.size ? 'Izaberi vozilo…' : 'Nema vozila'; repoVehicle.append(first);
      [...vehicles.entries()].sort((a,b) => repoVehicleLabel(a[1].o).localeCompare(repoVehicleLabel(b[1].o), 'sr')).forEach(([key, v]) => {
        const opt = document.createElement('option'); opt.value = key;
        const plate = v.o?.registration ? ' · ' + v.o.registration : '';
        opt.textContent = repoVehicleLabel(v.o) + plate + ' (' + v.count + ')';
        repoVehicle.append(opt);
      });
      if (previous && vehicles.has(previous)) repoVehicle.value = previous;
      else if (vehicles.size === 1) repoVehicle.value = vehicles.keys().next().value;
    }
    function drawRepo() {
      if (!repoList) return;
      repoList.replaceChildren();
      const selected = String(repoVehicle?.value || '');
      const matches = selected ? repoRows.filter(({ o }) => repoVehicleKey(o) === selected) : [];
      if (!matches.length) {
        const p = document.createElement('div'); p.className = 'hx-repo-empty';
        if (repoBusy) p.textContent = 'Učitavanje repozitorijuma…';
        else if (!repoRows.length) p.textContent = 'Nema ECU fajlova u repozitorijumu.';
        else p.innerHTML = '<strong>Izaberi vozilo</strong><span>Fajlovi za izabrano vozilo će se pojaviti ovde.</span>';
        repoList.append(p);
        repoStatus.textContent = repoRows.length ? repoRows.length + ' fajlova ukupno' : '';
        return;
      }
      repoStatus.textContent = matches.length + (matches.length === 1 ? ' fajl' : ' fajlova');
      for (const { o, x } of matches) {
        const row = document.createElement('button'); row.type = 'button'; row.className = 'hx-repo-row';
        const main = document.createElement('span'); main.className = 'hx-repo-main';
        const fn = document.createElement('b'); fn.textContent = repoFilename(x);
        const meta = document.createElement('small');
        const ecu = [o?.ecu_make, o?.ecu_model].filter(Boolean).join(' ');
        meta.textContent = [repoOrderLabel(o), ecu, Math.max(1, Math.ceil((x.size || 0) / 1024)) + ' KB'].filter(Boolean).join(' · ');
        const tag = document.createElement('span'); tag.className = 'hx-repo-tag'; tag.textContent = repoCategory(x).startsWith('mod') ? 'MOD' : 'ORI';
        main.append(fn, meta); row.append(main, tag);
        row.addEventListener('click', async () => {
          if (repoBusy) return;
          const target = repoTarget, session = repoSession, token = compareToken;
          if (target !== "compare" && mod.size && !armed) { armed = true; closeRepo(); return say('Postoje nesačuvane izmene. Ponovo izaberite fajl iz repozitorijuma za odbacivanje.', true); }
          repoBusy = true; row.disabled = true; repoStatus.textContent = 'Učitavanje fajla…';
          try {
            const blob = await CloudSync.orderFileRequest(o, 'GET', x);
            if (blob.size > MAX_BYTES) throw Error('Fajl je veći od 32 MB.');
            const buf = await blob.arrayBuffer();
            if (session !== repoSession || repoEl.hidden) return;
            if (target === 'compare') {
              if (!loaded || comparePanel.hidden || token !== compareToken) { closeRepo(); return; }
              other = new Uint8Array(buf); otherName = repoFilename(x); closeRepo(); scanCompare();
            } else { setData(buf, repoFilename(x)); closeRepo(); say('Učitan fajl iz repozitorijuma.'); }
          } catch (e) { repoStatus.textContent = e.message || 'Fajl nije moguće učitati.'; }
          finally { repoBusy = false; row.disabled = false; }
        });
        repoList.append(row);
      }
    }
    async function loadRepo(force = false, target = "main") {
      if (repoBusy) return;
      if (typeof api !== 'function' || !globalThis.CloudSync?.orderFileRequest) return say('Repozitorijum trenutno nije dostupan.', true);
      repoTarget = target; repoSession++;
      $('#hxRepoTitle').textContent = target === 'compare' ? 'Izaberi drugi fajl za poređenje' : 'Otvori iz repozitorijuma';
      repoEl.hidden = false; repoEl.setAttribute('aria-hidden', 'false'); repoStatus.textContent = '';
      if (repoRows.length && !force) { fillRepoVehicles(); drawRepo(); requestAnimationFrame(() => repoVehicle?.focus()); return; }
      repoBusy = true; repoStatus.textContent = 'Učitavanje GitHub arhive…'; drawRepo();
      try {
        if (typeof pitClientModeOn === 'function' && pitClientModeOn()) throw Error('Repozitorijum nije dostupan u Klijent modu.');
        const orders = await api('/orders'), rows = [];
        if (orders.length) {
          const archive = await CloudSync.orderFileRequest(orders[0], 'ARCHIVE');
          if (archive !== null) {
            const byFolder = new Map();
            for (const x of archive) { if (!byFolder.has(x.folder)) byFolder.set(x.folder, []); byFolder.get(x.folder).push(x); }
            for (const o of orders) { const folder = String(o.id) + '_' + String(o.created_at || o.date || '').replace(/[^a-zA-Z0-9-]/g, '_'); for (const x of byFolder.get(folder) || []) rows.push({ o, x }); }
          } else {
            for (const o of orders) { const files = await CloudSync.orderFileRequest(o, 'LIST'); for (const x of files) rows.push({ o, x }); }
          }
        }
        repoRows = rows.sort((a, b) => String(b.o?.date || '').localeCompare(String(a.o?.date || '')));
        repoStatus.textContent = repoRows.length ? repoRows.length + ' fajlova' : '';
      } catch (e) { repoRows = []; repoStatus.textContent = e.message || 'Repozitorijum nije moguće učitati.'; }
      finally { repoBusy = false; fillRepoVehicles(); drawRepo(); requestAnimationFrame(() => repoVehicle?.focus()); }
    }
    function unload() {
      resetCompare(); resetMap();
      data = new Uint8Array(0); orig = data; mod.clear(); undo.length = 0; redo.length = 0; match = null; range = null; anchor = 0; cur = 0; nib = 0; decBuf = ''; armed = false; loaded = false; name = 'fajl.bin';
      $('.hx-title').textContent = 'Hex editor'; graphStart = 0; lastCur = -1; view.scrollTop = 0; layout(); render(); refreshInfo(); say('');
    }
    function close() {
      if (mod.size && !armed) { armed = true; return say(embedded ? 'Postoje nesačuvane izmene. Pritisnite Zatvori fajl ponovo za odbacivanje.' : 'Postoje nesačuvane izmene. Pritisnite Zatvori ponovo za odbacivanje.', true); }
      if (embedded) { if (data.length) unload(); return; }
      compareToken++; stopMap(); cancelAnimationFrame(raf); ro.disconnect(); document.removeEventListener('keydown', onKey, true); document.removeEventListener('fullscreenchange', syncFullscreen); window.removeEventListener('resize', fit);
      if (document.fullscreenElement === ov) document.exitFullscreen().catch(() => {});
      ov.remove(); document.body.style.overflow = prevOverflow; try { prevFocus?.focus?.(); } catch {}
    }

    // ---- podešavanja prikaza ----
    function setPref(p, v) {
      if (p === 'ascii') P.ascii = !P.ascii;
      else if (p === 'unit') P.unit = +v === 2 ? 2 : 1;
      else if (p === 'cols') P.cols = Math.max(0, Math.min(128, (+v) | 0));
      else if (p === 'endian') P.endian = v === 'hi' ? 'hi' : 'lo';
      else P[p] = v === 'dec' ? 'dec' : 'hex';
      if (p === 'fmt' && findMode.value !== 'text') findMode.value = P.fmt;
      if (p === 'unit' && data.length) { cur -= cur % P.unit; anchor=cur; range=null; }
      nib = 0; decBuf = ''; savePrefs(); layout(); render(); drawCompare();
      if (data.length && comparePanel.hidden) { reveal(cur, true); refreshInfo(); }
    }
    findMode.addEventListener('change', syncOpts);

    const actions = {
      file: () => $('[data-i=pick]').click(), repo: () => loadRepo(false), repoClose: closeRepo, repoRefresh: () => loadRepo(true, repoTarget), undo: () => step(undo, redo), redo: () => step(redo, undo), dl: () => download().catch(e => say(e.message, true)),
      fullscreen: async () => { if (!embedded) return; try { if (document.fullscreenElement === ov) await document.exitFullscreen(); else if (ov.requestFullscreen) await ov.requestFullscreen(); else return say('Ceo ekran nije podržan u ovom pregledaču.', true); } catch { say('Nije moguće aktivirati prikaz preko celog ekrana.', true); } },
      save: saveToOrder, close, write: writeBytes, prev: () => find(-1), next: () => find(1),
      top: () => setCur(0), end: () => setCur(data.length - 1),
      colsDec: () => setPref('cols', Math.max(1, cols - 1)), colsInc: () => setPref('cols', Math.min(128, cols + 1)),
      goto: () => { const a = parseAddr($('[data-i=goto]').value, P.afmt); if (a == null || a >= data.length) return say('Adresa je van opsega fajla.', true); say(''); setCur(a, true); }
    };
    ov.addEventListener('click', e => {
      const b = e.target.closest('[data-a],[data-p]'); if (!b || b.disabled) return;
      if (b.dataset.a) actions[b.dataset.a]?.(); else setPref(b.dataset.p, b.dataset.v);
    });
    const fsButton = $('[data-a=fullscreen]');
    const syncFullscreen = () => { const active = document.fullscreenElement === ov; fsButton?.setAttribute('aria-pressed', String(active)); if (fsButton) fsButton.textContent = active ? '⛶ Izađi iz celog ekrana' : '⛶ Ceo ekran'; requestAnimationFrame(() => { fit(); layout(); render(); }); };
    document.addEventListener('fullscreenchange', syncFullscreen);
    $('[data-i=pick]').addEventListener('change', e => { const f = e.target.files?.[0]; e.target.value = ''; loadFile(f); });
    // Prevlačenje fajla je podržano samo na desktopu i samo kada je editor prazan.
    // Na telefonima se ne registruju drop akcije; fajl se otvara preko birača fajlova.
    const desktopDropEnabled = embedded && window.matchMedia('(min-width: 641px) and (pointer: fine)').matches;
    if (desktopDropEnabled) {
      const dropTarget = $('.hx-view');
      const hasFiles = e => Array.from(e.dataTransfer?.types || []).includes('Files');
      dropTarget.addEventListener('dragenter', e => {
        if (data.length || !hasFiles(e)) return;
        e.preventDefault(); ov.classList.add('hx-drop');
      });
      dropTarget.addEventListener('dragover', e => {
        if (data.length || !hasFiles(e)) return;
        e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; ov.classList.add('hx-drop');
      });
      dropTarget.addEventListener('dragleave', e => {
        if (!dropTarget.contains(e.relatedTarget)) ov.classList.remove('hx-drop');
      });
      dropTarget.addEventListener('drop', e => {
        if (data.length || !hasFiles(e)) return;
        e.preventDefault(); ov.classList.remove('hx-drop');
        const f = e.dataTransfer.files?.[0];
        if (f) loadFile(f);
      });
    }
    repoVehicle?.addEventListener('change', drawRepo);
    repoEl?.addEventListener('pointerdown', e => { if (e.target === repoEl) closeRepo(); });
    for (const k of ['goto', 'find', 'write']) $(`[data-i=${k}]`).addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); actions[k === 'find' ? 'next' : k]?.(); } });
    nav.addEventListener('input', () => { if(!comparePanel.hidden){if(other&&!compareBusy){const g=compareGeometry();compareScroll.scrollTop=g.maxRow?Math.min(g.maxScroll,+nav.value/g.maxRow*g.maxScroll):0;drawCompare();}return;} if (data.length) { view.scrollTop = scrollForRow(+nav.value); if(graphMode!=="hex") { graphStart = +nav.value*bpr; lastCur=cur; } render(); onScroll(); } });
    view.addEventListener('scroll', onScroll, { passive: true });
    rowsEl.addEventListener('pointerdown', e => { const t = e.target.closest('i[data-i]'); if (t && e.button===0) { selecting=e.pointerType==='mouse'; if(selecting)e.preventDefault(); setCur(+t.dataset.i, false, e.shiftKey); ov.focus({ preventScroll: true }); } });
    view.addEventListener('pointermove', e => { if (!selecting || !(e.buttons&1)) { selecting=false; return; } const t=document.elementFromPoint(e.clientX,e.clientY)?.closest('i[data-i]'); if(t && rowsEl.contains(t) && +t.dataset.i-(+t.dataset.i%P.unit)!==cur) setCur(+t.dataset.i,false,true); });
    view.addEventListener('pointerleave',()=>selecting=false);
    view.addEventListener('pointerup',()=>selecting=false);
    view.addEventListener('pointercancel',()=>selecting=false);
    const ro = new ResizeObserver(() => { if (ov.isConnected) { fit(); layout(); render(); drawCompare(); } }); ro.observe(view);

    function fit() {
      if (mobileViews.matches && (graphMode !== 'hex' || !mapPanel.hidden || mapWorker || !comparePanel.hidden)) { stopMap(); switchGraph('hex'); }
      if (!embedded || !ov.isConnected) return;
      let pad = 6; const dn = document.getElementById('dailyNav');
      if (dn) { const cs = getComputedStyle(dn); if (cs.display !== 'none' && cs.position === 'fixed') pad += dn.offsetHeight; }
      ov.style.height = Math.max(420, window.innerHeight - ov.getBoundingClientRect().top - pad) + 'px';
    }
    window.addEventListener('resize', fit);

    function onKey(e) {
      if (!ov.isConnected) return;
      const t = e.target, tag = t.tagName;
      if (e.key === 'Escape' && repoEl && !repoEl.hidden) { e.preventDefault(); e.stopPropagation(); return closeRepo(); }
      if (!comparePanel.hidden) { if(e.key==='Escape'){e.preventDefault();closeCompare();} return; }
      if (!embedded && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); return close(); }
      if (embedded && !(ov.contains(t) || t === document.body)) return;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA' || !loaded || !data.length) return;
      const u = P.unit, page = Math.max(1, Math.floor(view.clientHeight / RH) - 1) * bpr, ctrl = e.ctrlKey || e.metaKey;
      const move = { ArrowLeft: -u, ArrowRight: u, ArrowUp: -bpr, ArrowDown: bpr, PageUp: -page, PageDown: page }[e.key];
      if (move !== undefined) { e.preventDefault(); return setCur(cur + move, false, e.shiftKey); }
      if (e.key === 'Home') { e.preventDefault(); return setCur(ctrl ? 0 : cur - cur % bpr); }
      if (e.key === 'End') { e.preventDefault(); return setCur(ctrl ? data.length - 1 : Math.min(data.length - 1, cur - cur % bpr + bpr - u)); }
      if (ctrl && e.key.toLowerCase() === 'z') { e.preventDefault(); return step(undo, redo); }
      if (ctrl && e.key.toLowerCase() === 'y') { e.preventDefault(); return step(redo, undo); }
      if (graphMode !== 'hex') return;
      if (range && range[0] !== range[1] && !ctrl && !e.altKey && (/^[0-9a-f]$/i.test(e.key) || e.key==='Backspace')) { e.preventDefault(); $('[data-i=write]').focus(); say('Unesite vrednost za izbor i pritisnite Enter.'); return; }
      if (ctrl || e.altKey || e.key.length !== 1 && e.key !== 'Backspace') return;
      const sz = cellSize(cur), advance = () => { if (cur + sz < data.length) setCur(cur + sz); else { render(); refreshInfo(); } };
      if (P.fmt === 'hex' && /^[0-9a-f]$/i.test(e.key)) {
        e.preventDefault(); const nd = sz * 2, shift = 4 * (nd - 1 - nib), d = parseInt(e.key, 16), v = readCell(cur, sz);
        if (nib === 0) ++group;   // cela vrednost se poništava odjednom
        writeCell(cur, (v & ~(15 << shift) & 0xFFFF) | (d << shift), group);
        if (++nib >= nd) { nib = 0; advance(); } else { render(); refreshInfo(); }
      } else if (P.fmt === 'dec' && /^[0-9]$/.test(e.key)) {
        e.preventDefault(); const max = sz === 2 ? 65535 : 255, maxD = String(max).length;
        let nb = decBuf + e.key; if (+nb > max) nb = e.key;
        if (!decBuf) ++group;
        writeCell(cur, +nb, group);
        if (nb.length >= maxD || +nb * 10 > max) advance(); else { decBuf = nb; render(); refreshInfo(); }
      } else if (P.fmt === 'dec' && e.key === 'Backspace') {
        e.preventDefault(); decBuf = decBuf.slice(0, -1); writeCell(cur, +(decBuf || 0), ++group); render(); refreshInfo();
      }
    }
    document.addEventListener('keydown', onKey, true);

    function attach() {
      layout();
      requestAnimationFrame(() => {
        fit(); layout();
        if (loaded) view.scrollTop = scrollForRow(savedF);
        render(); refreshInfo();
      });
    }
    layout(); render(); refreshInfo();
    if (!embedded) {
      document.body.append(ov); document.body.style.overflow = 'hidden'; ov.focus();
      loading = !!opts.source; say(loading ? 'Učitavanje…' : '');
      Promise.resolve(opts.source).then(src => src?.arrayBuffer ? src.arrayBuffer() : src).then(buf => { if (buf) setData(buf); else { loading = false; say('Otvorite fajl dugmetom „Otvori fajl“.'); } layout(); render(); })
        .catch(e => { loading = false; render(); say(e.message || 'Fajl nije moguće učitati.', true); });
    }
    return { close, el: ov, mount(container) { container.replaceChildren(ov); attach(); } };
  }

  let page = null;
  globalThis.HexEditor = {
    open: (opts = {}) => { const h = build(opts, false); return { close: h.close }; },
    render: container => { page ||= build({}, true); page.mount(container); }
  };
})();
