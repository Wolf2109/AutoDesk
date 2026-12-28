/* Hex editor: pregled i izmena binarnih fajlova (ECU), virtuelni prikaz za fajlove do 32 MB.
   HexEditor.open({ name, source: Blob|ArrayBuffer|Promise, onSave?: async (file, name) => void })  -> prozor preko cele aplikacije
   HexEditor.render(container)                                                                       -> zasebna stranica „Hex editor“ u navigaciji (sesija se pamti dok je aplikacija otvorena)
   Prikaz: HEX / DEC vrednosti, 8 ili 16 bita, redosled bajtova LO HI (Intel) / HI LO (Motorola), broj kolona (Auto ili ručno), ASCII on/off. */
(() => {
  'use strict';
  const fileWord = n => n % 100 >= 11 && n % 100 <= 14 ? 'fajlova' : n % 10 === 1 ? 'fajl' : n % 10 >= 2 && n % 10 <= 4 ? 'fajla' : 'fajlova';
  const RH = 24, MAX_BYTES = 32 * 1024 * 1024, MAX_UNDO = 20000, MAXH = 8000000, PREF_KEY = 'autodesk.hex.v1';
  const hexN = (n, d) => n.toString(16).toUpperCase().padStart(d, '0');
  const asc = b => (b < 32 || b > 126) ? '.' : b === 38 ? '&amp;' : b === 60 ? '&lt;' : b === 62 ? '&gt;' : String.fromCharCode(b);

  const DEFAULTS = { fmt: 'hex', afmt: 'hex', unit: 1, type: 'uint', endian: 'lo', cols: 0, ascii: true };
  function loadPrefs() {
    const p = { ...DEFAULTS };
    try {
      const s = JSON.parse(localStorage.getItem(PREF_KEY));
      if (s && typeof s === 'object') {
        if (s.fmt === 'hex' || s.fmt === 'dec') p.fmt = s.fmt;
        if (s.afmt === 'hex' || s.afmt === 'dec') p.afmt = s.afmt;
        if ([1,2,4].includes(s.unit)) p.unit = s.unit;
        if(p.unit===2 && s.type==='signed16') p.type=s.type;
        if(p.unit===4 && ['signed','float'].includes(s.type)) p.type=s.type;
        if (s.endian === 'lo' || s.endian === 'hi') p.endian = s.endian;
        if (Number.isInteger(s.cols) && s.cols >= 0 && s.cols <= 128) p.cols = s.cols;
        if (typeof s.ascii === 'boolean') p.ascii = s.ascii;
      }
    } catch {}
    return p;
  }

  // Niz vrednosti -> bajtovi u redosledu u fajlu. 8 bit: svaka vrednost je bajt; 16 bit: svaka vrednost je reč (po izabranom LO HI / HI LO).
  const width = mode => mode === 'signed16' ? 2 : mode === 'float' || mode === 'signed' ? 4 : Number(mode);
  const rawRead = (bytes,i,n,e) => { let v=0; for(let k=0;k<n;k++) v=v*256+bytes[i+(e==='lo'?n-1-k:k)]; return v; };
  function numeric(bytes,i,n,e,type) {
    if(n===2 && type==='signed16') return new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength).getInt16(i,e==='lo');
    if(n!==4 || type==='uint') return rawRead(bytes,i,n,e);
    const d=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
    return type==='float'?d.getFloat32(i,e==='lo'):d.getInt32(i,e==='lo');
  }
  function parseValues(s, fmt, unit, endian, type='uint') {
    const t=String(s).trim(); if(!t)return null;
    let tok=t.split(/[\s,;]+/), nd=unit*2;
    if(fmt==='hex') {tok=tok.map(x=>x.replace(/^0x/i,''));if(tok.length===1&&tok[0].length>nd&&tok[0].length%nd===0)tok=tok[0].match(new RegExp('.{'+nd+'}','g'));}
    const out=new Uint8Array(tok.length*unit), d=new DataView(out.buffer);
    for(let k=0;k<tok.length;k++){
      const x=tok[k], v=fmt==='hex'?parseInt(x,16):Number(x), float=fmt!=='hex'&&unit===4&&type==='float', signed=fmt!=='hex'&&((unit===4&&type==='signed')||(unit===2&&type==='signed16'));
      if(!(fmt==='hex'?new RegExp('^[0-9a-f]{1,'+nd+'}$','i').test(x):/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(x))||!Number.isFinite(v))return null;
      if(float){if(!Number.isFinite(Math.fround(v)))return null;d.setFloat32(k*unit,v,endian==='lo');continue;}
      if(!Number.isInteger(v)||v<(signed?-(2**(8*unit-1)):0)||v>(signed?2**(8*unit-1)-1:2**(8*unit)-1))return null;
      for(let j=0;j<unit;j++)out[k*unit+(endian==='lo'?j:unit-1-j)]=(v>>> (8*j))&255;
    }return out;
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
    let mod = new Set(), undo = [], redo = [], marks = new Set();
    const tabs=[]; let active=-1, recoveryTimer, physicalMap=null;
    let searchGeneration=0, savedMaps=[];
    let showChanges = false, rangeStart = null, markKey = null, markGeneration = 0, changePage = 0, findKey = null;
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
      <div class="hx-tabs" data-o="tabs"></div><div class="hx-opts">
        ${seg('Vrednosti', 'fmt', [['hex', 'HEX'], ['dec', 'DEC']])}
        ${seg('Širina', 'unit', [['1', '8 bit'], ['2', '16 bit'], ['signed16','Int16'], ['4', '32 bit'], ['signed','Int32'], ['float','Float32']])}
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
        <select data-i="mode" aria-label="Tip pretrage"><option value="hex">Hex</option><option value="dec">Dec</option><option value="text">Tekst</option><option value="wild">HEX ??</option></select>
        <button type="button" class="secondary" data-a="prev" aria-label="Prethodni">‹</button><button type="button" class="secondary" data-a="next" aria-label="Sledeći">›</button><button type="button" class="secondary hx-desktop-edit" aria-expanded="false">Izmeni vrednosti</button></div>
      <div class="hx-modes" role="group" aria-label="Prikaz fajla"><button type="button" class="secondary" data-graph="hex" aria-pressed="true">HEX</button><button type="button" class="secondary" data-graph="2d" aria-pressed="false">2D</button><button type="button" class="secondary" data-graph="3d" aria-pressed="false">3D</button><button type="button" class="secondary" data-graph="table" aria-pressed="false">Table</button><button type="button" class="secondary" data-map-open aria-pressed="false">Map Finder</button><button type="button" class="secondary" data-compare-open aria-pressed="false">Komparator</button></div>
      <div class="hx-wrap"><div class="hx-view"><div class="hx-space"><div class="hx-rows"></div></div></div>
        <div class="hx-graph" hidden><div class="hx-graph-tools"><button type="button" class="secondary" data-g="out">−</button><button type="button" class="secondary" data-g="in">+</button><button type="button" class="secondary" data-g="prev">‹</button><button type="button" class="secondary" data-g="next">›</button><label class="hx-dim">X <input type="number" min="1" max="64" value="16" data-dim="x"></label><label class="hx-dim">Y <input type="number" min="1" max="64" value="16" data-dim="y"></label><label><input type="checkbox" data-original> Original</label><label><input type="checkbox" data-autoscale checked> Auto skala</label><label class="hx-surface"><select data-native-select data-surface aria-label="3D prikaz"><option value="surface">Površina</option><option value="wire">Mreža</option></select></label><button type="button" class="secondary" data-g="reset">Reset</button><button type="button" class="secondary" data-g="hex">Idi na HEX</button></div><canvas aria-label="Grafički prikaz vrednosti"></canvas><div class="hx-table-panel" hidden><div class="hx-graph-tools"><label>HEX start <input data-t="start" size="8"></label><button type="button" class="secondary" data-t-action="go">Idi</button><label>Factor <input data-t="factor" type="number" step="any" value="1"></label><label>Offset <input data-t="offset" type="number" step="any" value="0"></label><select data-native-select data-t="mode" aria-label="Prikaz vrednosti"><option value="current">Modified</option><option value="original">Original</option><option value="diff">Difference</option></select><label class="hx-check"><input type="checkbox" data-t="heat" checked> Heatmap</label><button type="button" class="secondary" data-t-action="axes">X/Y ose</button><button type="button" class="secondary" data-t-action="copy">Kopiraj</button></div><div class="hx-table-scroll"><table></table></div><small data-t="info"></small></div><small class="hx-graph-hover" aria-live="off"></small><small class="hx-graph-label"></small></div>
        <div class="hx-map" hidden><div class="hx-map-tools"><button type="button" class="secondary" data-map-smart>Smart ECU</button><select data-smart-family aria-label="Smart ECU"><option value="auto">Auto ECU</option><option>EDC15P</option><option>EDC15VM</option><option>EDC16U1</option><option>EDC16U31</option><option>EDC16U34</option></select><button type="button" class="secondary" data-map-scan>Brzo skeniranje</button><button type="button" class="secondary" data-map-detail>Detaljno</button><button type="button" class="secondary" data-map-stop>Stop</button><button type="button" class="secondary" data-map-close>Zatvori</button></div><small data-map-status role="status">Potencijalne mape — heuristička procena, ne potvrđene ECU mape.</small><label>ECU familija <select data-map-family><option value="auto">Auto (naziv fajla)</option><option value="generic">Generički</option><option>EDC15</option><option>EDC16</option><option>EDC17</option><option>MED9</option><option>MED17</option><option>ME7</option><option>MD1</option><option>MG1</option><option>SID</option><option>PCR2.1</option><option>SIMOS</option><option>DCM3</option><option>DCM6</option><option>DCM7</option><option>Denso</option><option>MJD6</option><option>MJD8</option><option>MJD9</option><option>V46</option><option>V56</option><option>DCU</option></select></label><label>Format <select data-map-format><option value="all">Svi</option><option value="16hi">16-bit BE</option><option value="16lo">16-bit LE</option></select></label><small>Profili su oznake familije; strukture nisu verifikovane. Format je ručni filter.</small><label>Minimalna ocena <select data-map-filter><option>72</option><option>80</option><option>90</option></select></label><div class="hx-map-results"></div></div><div class="hx-compare" hidden><div class="hx-compare-tools"><button type="button" class="secondary" data-c="tabs" hidden>Uporedi otvorene fajlove</button><button type="button" class="secondary" data-c="split" aria-pressed="false">Podeljeni editor</button><span data-c="choices"></span><button type="button" class="secondary" data-c="pick">Otvori drugi fajl</button><button type="button" class="secondary" data-c="repo">Iz repozitorijuma</button><button type="button" class="secondary" data-c="original">Uporedi sa originalom</button><button type="button" class="secondary" data-c="refresh">Osveži</button><label><input type="checkbox" data-c="only"> Samo razlike</label><button type="button" class="secondary" data-c="close">Zatvori</button><input type="file" hidden data-c="file" data-no-drop></div><small data-c="summary" role="status"></small><div class="hx-compare-tools"><span data-c="position"></span><label><span data-c="addressLabel">Adresa</span> <input data-c="addr" placeholder="0"></label><button type="button" class="secondary" data-c="goto">Idi</button></div><div class="hx-compare-scroll"><div class="hx-compare-space"><table><thead><tr><th>Adresa</th><th data-c="leftname">Trenutni fajl</th><th data-c="rightname">Drugi fajl</th></tr></thead><tbody></tbody></table></div></div></div><div class="hx-tip" aria-hidden="true"></div>
        <div class="hx-empty"><p>Nije otvoren ECU fajl. Izaberite „Otvori fajl“ iz gornje trake.</p></div></div>
      <div class="hx-navrow"><button type="button" class="secondary" data-a="top" title="Početak fajla (Ctrl+Home)" aria-label="Početak fajla">⤒</button>
        <input type="range" class="hx-nav" data-i="nav" min="0" max="0" step="1" value="0" aria-label="Pozicija u fajlu">
        <button type="button" class="secondary" data-a="end" title="Kraj fajla (Ctrl+End)" aria-label="Kraj fajla">⤓</button><span class="hx-navlab"></span></div>
      <div class="hx-edit"><label>Upiši vrednosti od izabrane adrese <input title="Za više vrednosti: prevucite mišem ili Shift+klik; jedna vrednost popunjava ceo izbor." data-i="write" type="text" inputmode="text" autocapitalize="characters" autocomplete="off" spellcheck="false" placeholder="npr. 00 FF 1A"></label><button type="button" class="secondary" data-a="write">Upiši</button><button type="button" class="secondary hx-key-toggle" data-a="keypad">HEX tastatura</button><div class="hx-keypad" hidden>${[..."0123456789ABCDEF", "⌫", "Razmak", "Obriši", "Upiši"].map(k=>`<button type="button" class="secondary" data-hx-key="${k}">${k}</button>`).join("")}</div></div>

      <div class="hx-foot"><span class="hx-info"></span><span class="hx-status" role="status"></span></div>
      <div class="hx-repo" hidden aria-hidden="true">
        <div class="hx-repo-card" role="dialog" aria-modal="true" aria-labelledby="hxRepoTitle">
          <div class="hx-repo-head"><div><strong id="hxRepoTitle">Otvori iz repozitorijuma</strong><small>Izaberi vozilo, zatim ECU fajl</small></div><button type="button" class="secondary hx-repo-close" data-a="repoClose" aria-label="Zatvori izbor fajla">✕</button></div>
          <div class="hx-repo-picker">
            <label class="hx-repo-field"><span>Vozilo</span><input data-i="repoSearch" type="search" placeholder="Pretraži vozila…" aria-label="Pretraži vozila"><select data-compact-select data-i="repoVehicle" aria-label="Izaberi vozilo"><option value="">Izaberi vozilo…</option></select></label>
            <button type="button" class="secondary hx-repo-refresh" data-a="repoRefresh">Osveži</button>
          </div>
          <div class="hx-repo-section-head"><span>Fajlovi</span><small data-o="repoStatus" role="status"></small></div>
          <div class="hx-repo-list" data-o="repoList"></div>
        </div>
      </div>
      <input type="file" hidden data-i="pick" data-no-drop>`;
    const removedPanel = document.createElement("div");
    removedPanel.innerHTML = `<details class="hx-extra"></details><div data-o="inspector"></div><div data-o="changes"></div><div data-o="marks"></div><div data-o="fileinfo"></div><div data-o="searchresults"></div><div data-o="savedmaps"></div><pre data-o="mapValues"></pre><input type="file" data-i="mapImport">`;
    const $ = s => ov.querySelector(s) || removedPanel.querySelector(s), $$ = s => [...ov.querySelectorAll(s)];
    const view = $('.hx-view'), space = $('.hx-space'), rowsEl = $('.hx-rows'), info = $('.hx-info'), status = $('.hx-status'), tip = $('.hx-tip'), emptyEl = $('.hx-empty'), nav = $('[data-i=nav]'), navLab = $('.hx-navlab'), findMode = $('[data-i=mode]');
    const editToggle = $('.hx-desktop-edit');
    function openWrite(){ov.classList.add('hx-write-open');editToggle.setAttribute('aria-expanded','true');$('[data-i=write]').focus();}
    editToggle.onclick=()=>{if(ov.classList.contains('hx-write-open')){ov.classList.remove('hx-write-open');editToggle.setAttribute('aria-expanded','false');}else openWrite();};
    const repoEl = $('.hx-repo'), repoList = $('[data-o=repoList]'), repoStatus = $('[data-o=repoStatus]'), repoVehicle = $('[data-i=repoVehicle]');
    let repoError = "";
    let repoRows = [], repoBusy = false, repoTarget = "main", repoSession = 0;
    $('.hx-title').textContent = embedded ? 'Hex editor' : name;
    if (opts.onSave) $('[data-a=save]').hidden = false;
    findMode.value = P.fmt;
    const say = (t, bad) => { status.textContent = t || ''; status.classList.toggle('hx-bad', !!bad); };

    // ---- geometrija i mapiranje skrola (za velike fajlove visina se ograničava) ----
    const digs = () => P.fmt === 'hex' ? P.unit * 2 : (P.unit === 1 ? 3 : P.unit===2?(P.type==='signed16'?6:5):P.type==='float'?24:11);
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
    const cellSize = i => Math.min(P.unit,data.length-i);
    const readCell = (i,sz=cellSize(i)) => numeric(data,i,sz,P.endian,P.type);
    function writeCell(i,v,g) {const n=cellSize(i);for(let k=0;k<n;k++)put(i+k,(v >>> (8*(P.endian==='lo'?k:n-1-k)))&255,g);}
    const cellText=(i,sz)=>P.fmt==='hex'?hexN(rawRead(data,i,sz,P.endian),sz*2):String(readCell(i,sz));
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
      ov.classList.toggle('hx-u2', P.unit > 1); ov.classList.toggle('hx-noasc', !P.ascii);
      if (comparePanel.hidden) nav.max = Math.max(0, rowCount() - 1);
      if (loaded && bpr !== oldBpr) view.scrollTop = scrollForRow(Math.floor(oldTop / bpr));
      syncOpts();
    }
    function syncOpts() {
      for (const b of $$('[data-p]')) {
        const p = b.dataset.p, on = p === 'ascii' ? P.ascii : p === 'cols' ? P.cols === 0 : String(p==='unit'&&P.type!=='uint'?P.type:P[p]) === b.dataset.v;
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
      if(P.unit===4){w.placeholder=P.fmt==='hex'?'3F800000 FFFFFFFF':P.type==='float'?'1.25 -2.5':P.type==='signed'?'-100 200':'4294967295 100';if(findMode.value==='dec')f.placeholder=w.placeholder;else if(findMode.value==='hex')f.placeholder='3F800000';}
      if(findMode.value==='wild') f.placeholder='AA ?? FF';
      if(P.fmt!=='hex') $('.hx-keypad').hidden=true;
      w.inputMode=P.fmt==='hex'?'text':P.type==='uint'?'numeric':'decimal';
      $('[data-a=keypad]').disabled=P.fmt!=='hex';
    }

    let graphMode = 'hex', graphStart = 0, span = 256, angle = -.65, tilt = .65, zoom = 1, points = [], lastCur = -1;
    const graph = $('.hx-graph'), canvas = graph.querySelector('canvas'), ctx = canvas.getContext('2d');
    const dim = k => Math.max(1, Math.min(64, Math.round(+graph.querySelector(`[data-dim=${k}]`).value || 16)));
    const count = () => ['3d','table'].includes(graphMode) ? dim('x') * dim('y') : span;
    const originalValue=i=>numeric(orig,i,cellSize(i),P.endian,P.type);
    function drawGraph() {
      if (graphMode === 'hex' || !ctx) return;
      if (cur !== lastCur) { if (cur < graphStart || cur >= graphStart + count()*P.unit) graphStart = cur; lastCur = cur; }
      graphStart = Math.max(0, Math.min(graphStart, Math.max(0,data.length-P.unit))); graphStart -= graphStart % P.unit;
      if(graphMode==='table'){drawTable();return;}
      const w = canvas.clientWidth, h = canvas.clientHeight; if (!w || !h) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1); canvas.width = Math.round(w*dpr); canvas.height = Math.round(h*dpr); ctx.setTransform(dpr,0,0,dpr,0,0);
      ctx.clearRect(0,0,w,h); points = []; const n = Math.min(count(),Math.floor((data.length-graphStart)/P.unit));
      const fg = getComputedStyle(ov).color; ctx.font='11px monospace'; ctx.fillStyle=fg;
      if (!n) { ctx.fillText('Otvorite ECU fajl.',12,24); return; }
      const val = j => readCell(graphStart+j*P.unit), addr = j => graphStart+j*P.unit;
      const changed = j => Array.from({length:cellSize(addr(j))},(_,k)=>mod.has(addr(j)+k)).some(Boolean);
      const original = graph.querySelector('[data-original]').checked; const values=Array.from({length:n},(_,j)=>val(j)); if(original)for(let j=0;j<n;j++)values.push(originalValue(addr(j))); if(values.some(v=>!Number.isFinite(v))){ctx.fillText('Grafik sadrži NaN/Infinity.',12,24);return;} const auto=graph.querySelector("[data-autoscale]").checked; const min=Math.min(...values, ...(auto?[]:[0])), max=Math.max(...values, ...(auto?[]:[1])), scaleValue=v=>(v-min)/(max-min||1);
      if (graphMode==='2d') {
        const pm=physicalMap&&physicalMap.a===graphStart&&physicalMap.u===P.unit&&physicalMap.e===P.endian?physicalMap:null;const x=j=>40+j/Math.max(1,n-1)*(w-54), y=v=>h-25-scaleValue(v)*(h-45);
        for(let k=0;k<=4;k++){const v=min+(max-min)*k/4;ctx.strokeStyle='#7775';ctx.beginPath();ctx.moveTo(40,y(v));ctx.lineTo(w-14,y(v));ctx.stroke();ctx.fillStyle=fg;ctx.fillText(String(Number((pm?v*(pm.factor??1)+(pm.offset??0):v).toPrecision(5))),2,y(v)+3);}
        const line=(get,color)=>{ctx.strokeStyle=color;ctx.beginPath();for(let j=0;j<n;j++){const a=x(j),b=y(get(j));j?ctx.lineTo(a,b):ctx.moveTo(a,b);}ctx.stroke();};
        if(original)line(j=>originalValue(addr(j)),'#9ca3af');line(val,'#38bdf8');
        for(let j=0;j<n;j++){points.push({x:x(j),y:y(val(j)),j});if(changed(j)||addr(j)===cur){ctx.fillStyle=addr(j)===cur?'#facc15':'#ef4444';ctx.fillRect(x(j)-2,y(val(j))-2,5,5);}}
      } else {
        const nx=dim('x'),ny=dim('y'), scale=Math.min(w*.65,h*.65)*zoom;
        const project=(j,v)=>{const a=(j%nx)/Math.max(1,nx-1)-.5,b=Math.floor(j/nx)/Math.max(1,ny-1)-.5;const rx=a*Math.cos(angle)-b*Math.sin(angle),ry=a*Math.sin(angle)+b*Math.cos(angle);return {x:w/2+rx*scale,y:h*.58+ry*scale*tilt-scaleValue(v)*scale*.65,j,depth:ry};};
        points=Array.from({length:n},(_,j)=>project(j,val(j)));const faces=[];
        for(let j=0;j<n;j++)if(j%nx<nx-1&&j+nx+1<n)faces.push([j,j+1,j+nx+1,j+nx]);
        faces.sort((a,b)=>a.reduce((t,j)=>t+points[j].depth,0)-b.reduce((t,j)=>t+points[j].depth,0));
        for(const f of faces){ctx.beginPath();f.forEach((j,k)=>k?ctx.lineTo(points[j].x,points[j].y):ctx.moveTo(points[j].x,points[j].y));ctx.closePath();ctx.fillStyle=`hsla(${220-220*f.reduce((t,j)=>t+scaleValue(val(j)),0)/4},80%,50%,.78)`;if(graph.querySelector("[data-surface]").value!=="wire")ctx.fill();ctx.strokeStyle=graph.querySelector("[data-surface]").value==="wire"?"#38bdf8":"#17202b88";ctx.stroke();}
        if(original){ctx.strokeStyle='#a3a3a3';for(let j=0;j<n;j++){const a=project(j,originalValue(addr(j)));for(const k of [j%nx<nx-1?j+1:n,j+nx])if(k<n){const b=project(k,originalValue(addr(k)));ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();}}}
        for(const p of points)if(changed(p.j)||addr(p.j)===cur||!faces.length){ctx.fillStyle=addr(p.j)===cur?'#facc15':changed(p.j)?'#ef4444':'#38bdf8';ctx.fillRect(p.x-2,p.y-2,5,5);}
      }
      $('.hx-graph-label').textContent=`0x${hexN(graphStart,1)} – 0x${hexN(addr(n-1),1)} · ${n} vrednosti · žuto: izbor, crveno: izmena${physicalMap&&graphMode==='2d'&&physicalMap.a===graphStart?' · '+(physicalMap.unitLabel||'fizička skala'):''}`;
    }
    const tp=graph.querySelector('.hx-table-panel'), tt=tp.querySelector('table'), T=k=>tp.querySelector(`[data-t="${k}"]`);
    let axesX=[],axesY=[];
    function drawTable(){
      T('start').value=hexN(graphStart,6);
      const x=dim('x'),y=dim('y'),f=Number(T('factor').value),o=Number(T('offset').value),mode=T('mode').value;
      const n=Math.min(x*y,Math.max(0,Math.floor((data.length-graphStart)/P.unit)));
      const vals=Array.from({length:n},(_,j)=>{const a=graphStart+j*P.unit,v=readCell(a),old=originalValue(a);return mode==='diff'?(v-old)*f:(mode==='original'?old:v)*f+o;});
      const finite=vals.filter(Number.isFinite),lo=finite.length?Math.min(...finite):0,hi=finite.length?Math.max(...finite):0;
      const head=document.createElement('thead'),hr=head.insertRow();for(let c=-1;c<x;c++){const h=document.createElement('th');h.textContent=c<0?'Y / X':String(axesX.length===x?axesX[c]:c+1);hr.append(h);}
      const body=document.createElement('tbody');for(let r=0;r<y;r++){const tr=body.insertRow(),h=document.createElement('th');h.textContent=String(axesY.length===y?axesY[r]:r+1);tr.append(h);for(let c=0;c<x;c++){const j=(physicalMap?.a===graphStart&&physicalMap.x===x&&physicalMap.y===y&&physicalMap.metadata?.rows_reversed?y-1-r:r)*x+c,a=graphStart+j*P.unit,td=tr.insertCell(),v=vals[j];td.textContent=j<n&&Number.isFinite(v)?String(Number(v.toPrecision(8))):'—';if(j>=n)continue;td.dataset.addr=a;td.title=`0x${hexN(a,6)} · RAW ${readCell(a)} · Original ${originalValue(a)}`;if(T('heat').checked&&Number.isFinite(v)){td.style.background=`hsl(${210-210*(v-lo)/(hi-lo||1)},55%,30%)`;td.style.color='#fff';}if(selected(a))td.classList.add('hx-table-selected');if(Array.from({length:P.unit},(_,k)=>mod.has(a+k)).some(Boolean))td.classList.add('hx-table-changed');}}
      tt.replaceChildren(head,body);T('info').textContent=`${n}/${x*y} vrednosti · Min ${lo} · Max ${hi} · Shift+klik: opseg · izmena preko postojećeg HEX/DEC polja (RAW)`;
      $('.hx-graph-label').textContent=`0x${hexN(graphStart,6)} · ${x} × ${y} · ${P.unit*8} bit`;
    }
    tt.addEventListener('click',e=>{const cell=e.target.closest('[data-addr]');if(cell)setCur(+cell.dataset.addr,false,e.shiftKey);});
    tp.addEventListener('click',async e=>{const a=e.target.dataset.tAction;if(a==='go'){const v=parseAddr(T('start').value,'hex');if(!Number.isInteger(v)||v<0||v+P.unit>data.length||v%P.unit)return say('Neispravna ili neporavnata adresa.',true);graphStart=v;setCur(v,true);}
      if(a==='axes'){const x=prompt('X osa: vrednosti odvojene razmakom (prazno = indeksi)',axesX.join(' '));if(x===null)return;const y=prompt('Y osa: vrednosti odvojene razmakom (prazno = indeksi)',axesY.join(' '));if(y===null)return;const parse=v=>v.trim()?v.trim().split(/\s+/).map(Number):[];const xx=parse(x),yy=parse(y);if((xx.length&&xx.length!==dim('x'))||(yy.length&&yy.length!==dim('y'))||[...xx,...yy].some(v=>!Number.isFinite(v)))return say('Neispravne ose.',true);axesX=xx;axesY=yy;drawTable();}
      if(a==='copy'){try{await navigator.clipboard.writeText(Array.from(tt.rows,r=>Array.from(r.cells,c=>c.textContent).join('\t')).join('\n'));say('Tabela kopirana.');}catch{say('Kopiranje nije dostupno.',true);}}});
    const mapPanel=$('.hx-map'), mapStatus=$('[data-map-status]'), mapList=$('.hx-map-results');
    let mapWorker=null,mapResults=[];
    function stopMap(){if(mapWorker){mapWorker.terminate();mapWorker=null;mapStatus.textContent='Skeniranje zaustavljeno.';}}
    function resetMap(){stopMap();mapResults=[];mapList.replaceChildren();mapStatus.textContent='Pokrenite skeniranje učitanog fajla.';}
    function showMaps(){mapList.replaceChildren();for(const m of mapResults.filter(m=>m.smart||m.score>=+$('[data-map-filter]').value)){const row=document.createElement('div');row.className='hx-map-row';const preview=document.createElement('canvas');preview.width=80;preview.height=48;const c=preview.getContext('2d');const vals=Array.from({length:m.x*m.y},(_,j)=>{const i=m.a+j*m.u;return numeric(data,i,m.u,m.e,m.type||'uint');});const lo=Math.min(...vals),hi=Math.max(...vals);vals.forEach((v,j)=>{c.fillStyle=`hsl(${220-220*(v-lo)/Math.max(1,hi-lo)},75%,50%)`;c.fillRect(j%m.x*80/m.x,Math.floor(j/m.x)*48/m.y,Math.ceil(80/m.x),Math.ceil(48/m.y));});row.append(preview);const label=document.createElement('span');label.textContent=`${m.smart?m.title+" · "+m.category+" · "+m.unitLabel+" · "+(m.metadata?.codeblock_id!=null?"CB "+m.metadata.codeblock_id+" · ":""):""}0x${hexN(m.a,6)} · ${m.x}×${m.y} · ${m.type==='signed16'?'Int16':m.u*8+' bit'} ${m.u===2?(m.e==='lo'?'LO HI':'HI LO'):''} · ${m.smart?"Smart kandidat":"ocena "+m.score+"/100"}${m.smart?"":m.evidence?" · dimenzije + ose":" · oblik"}${m.axes?` · moguće ose X: 0x${hexN(m.axes.x,6)}, Y: 0x${hexN(m.axes.y,6)}`:""}`;row.append(label);const save=document.createElement('button');save.type='button';save.className='secondary';save.textContent='Sačuvaj mapu';save.onclick=()=>{const title=prompt('Naziv kandidata za mapu', m.title||'Mapa '+hexN(m.a,6));if(!title?.trim())return;savedMaps=savedMaps.filter(x=>!(x.a===m.a&&x.u===m.u&&(x.type||'uint')===(m.type||'uint')&&x.e===m.e&&x.x===m.x&&x.y===m.y));savedMaps.push({...m,title:title.trim().slice(0,120)});persistMaps();drawSavedMaps();};row.append(save);for(const mode of ['hex','2d','3d','table']){const btn=document.createElement('button');btn.type='button';btn.className='secondary';btn.textContent=mode.toUpperCase();btn.onclick=()=>{mapPanel.hidden=true;P.unit=m.u;P.type=m.type||'uint';P.endian=m.e;layout();graph.querySelector('[data-dim=x]').value=m.x;graph.querySelector('[data-dim=y]').value=m.y;span=m.x*m.y;setCur(m.a,true);graphStart=m.a;physicalMap=m.smart?m:null;T("factor").value=m.factor??1;T("offset").value=m.offset??0;axesX=[];axesY=[];if(m.smart){const md=m.metadata;const axis=(k,n)=>{const fixed=md[k+"_axis_values"];if(Array.isArray(fixed)&&fixed.length===n&&fixed.every(Number.isFinite))return fixed.slice();const a=md[k+"_axis_address"];if(!Number.isInteger(a)||a<0||a+n*2>data.length)return [];return Array.from({length:n},(_,i)=>numeric(data,a+i*2,2,m.e,"uint")*(md[k+"_axis_correction"]??1)+(md[k+"_axis_offset"]??0));};axesX=axis("x",m.x);axesY=axis("y",m.y);}switchGraph(mode);};row.append(btn);}mapList.append(row);}}
    function scanMaps(detailed,smart=false){if(mobileViews.matches)return;resetMap();if(!data.length){mapStatus.textContent='Prvo otvorite fajl.';return;}try{const worker=new Worker(new URL(smart?'./src/js/smart-map-worker.js':'./src/js/map-finder-worker.js',document.baseURI));mapWorker=worker;worker.onmessage=({data:m})=>{if(mapWorker!==worker)return;if(m.error){stopMap();mapStatus.textContent=m.error;return;}mapStatus.textContent=`Skeniranje: ${m.progress}%`;if(m.results){mapResults=m.results;showMaps();mapStatus.textContent=m.smart?`${mapResults.length} Smart kandidata · ${m.family} · proverite ručno.`:`${mapResults.length} ${mapResults.length%100>=11&&mapResults.length%100<=14?'kandidata':mapResults.length%10===1?'kandidat':'kandidata'} (najviše 300). Profil: ${m.family || "generic"} (${m.familySource || "generic"}). Ocena nije verovatnoća; proverite ručno.`;worker.terminate();mapWorker=null;}};worker.onerror=()=>{stopMap();mapStatus.textContent='Skeniranje nije uspelo.';};const copy=data.slice();worker.postMessage({buffer:copy.buffer,detailed,family:smart?$('[data-smart-family]').value:$('[data-map-family]').value,filename:name,format:$('[data-map-format]').value},[copy.buffer]);}catch(e){mapStatus.textContent='Web Worker nije dostupan: '+e.message;}}
    const mobileViews=window.matchMedia('(max-width:640px), (hover:none) and (pointer:coarse) and (max-width:950px)');
    const comparePanel=$('.hx-compare'), C=k=>comparePanel.querySelector(`[data-c="${k}"]`);
    let other=null, otherName='', diffRows=[], compareToken=0, compareBusy=false, compareBpr=0;
    const compareScroll=comparePanel.querySelector('.hx-compare-scroll'), compareSpace=comparePanel.querySelector('.hx-compare-space'), compareTable=comparePanel.querySelector('table'), CRH=30, CH=30;
    let splitCompare=false;
    function setSplit(value){splitCompare=value;comparePanel.classList.toggle('hx-split',value);C('split').setAttribute('aria-pressed',String(value));drawCompare();}
    C('split').onclick=()=>setSplit(!splitCompare);
    function compareTab(i){if(mobileViews.matches||loading||i===active||!tabs[i])return;stash();switchGraph('hex');other=tabs[i].data;otherName=tabs[i].name;comparePanel.hidden=false;C('choices').replaceChildren();C('only').checked=false;setSplit(true);syncMapMode();scanCompare();}
    function chooseCompareTab(){const choices=C('choices');choices.replaceChildren();const candidates=tabs.map((t,i)=>({t,i})).filter(x=>x.i!==active);if(candidates.length===1)return compareTab(candidates[0].i);for(const {t,i} of candidates){const b=document.createElement('button');b.type='button';b.className='secondary';b.textContent=t.name;b.onclick=()=>compareTab(i);choices.append(b);}}
    C('tabs').onclick=chooseCompareTab;
    function closeCompare(){C('choices').replaceChildren();comparePanel.hidden=true;syncMapMode();render();}
    function resetCompare(){compareToken++;compareBusy=false;other=null;diffRows=[];compareScroll.scrollTop=0;compareSpace.style.height='0px';C('summary').textContent='Otvorite drugi fajl za poređenje.';C('position').textContent='';comparePanel.querySelector('tbody').replaceChildren();closeCompare();}
    function compareGeometry(){const total=C('only').checked?diffRows.length:Math.ceil(Math.max(data.length,other?.length||0)/bpr), h=compareScroll.clientHeight||400, height=Math.min(MAXH,total*CRH+CH), maxScroll=Math.max(0,height-h), maxRow=Math.max(0,total-Math.max(1,(h-CH)/CRH));return {total,h,height,maxScroll,maxRow};}
    function syncCompareNav(g,first){nav.max=Math.max(0,Math.ceil(g.maxRow));nav.value=Math.min(+nav.max,first);const a=(C('only').checked?diffRows[first]??0:first)*bpr;navLab.textContent=g.total?(P.afmt==='hex'?'0x'+hexN(a,offW):String(a)):'';}
    function drawCompare(){if(compareBusy||!other||comparePanel.hidden)return; if(compareBpr!==bpr){scanCompare();return;}C('leftname').textContent=name;C('rightname').textContent=otherName;const only=C('only').checked,g=compareGeometry();compareSpace.style.height=g.height+'px';const top=compareScroll.scrollTop, f=g.maxScroll?top/g.maxScroll*g.maxRow:0, first=Math.floor(f+1e-8), count=Math.ceil(g.h/CRH)+2;compareTable.style.top=Math.max(0,top-(f-first)*CRH)+'px';syncCompareNav(g,first);C('position').textContent=`${P.fmt.toUpperCase()} · ${P.type==='float'?'Float32':P.type==='signed16'?'Int16':P.type==='signed'?'Int32':P.unit*8+' bit'}${P.unit>1?' · '+(P.endian==='lo'?'LO HI':'HI LO'):''} · red ${g.total?first+1:0} / ${g.total}`;C('addressLabel').textContent=P.afmt.toUpperCase()+' adresa';const body=compareTable.querySelector('tbody');body.replaceChildren();const frag=document.createDocumentFragment();for(let j=first;j<Math.min(g.total,first+count);j++){const a=(only?diffRows[j]:j)*bpr,tr=document.createElement('tr'),addr=document.createElement('td'),link=document.createElement('button');link.className='secondary';link.textContent=offText(a);link.onclick=()=>{switchGraph('hex');setCur(Math.min(a,data.length-1),true);};link.disabled=a>=data.length;addr.append(link);tr.append(addr);for(const bytes of [data,other]){const td=document.createElement('td');if(splitCompare){const offset=document.createElement('span');offset.className='hx-split-offset';offset.textContent=offText(a);td.append(offset);}for(let i=a;i<Math.min(a+bpr,Math.max(data.length,other.length));i+=P.unit){const cell=document.createElement('span'),sz=Math.min(P.unit,bytes.length-i);let v=sz>0?numeric(bytes,i,sz,P.endian,P.type):0;cell.textContent=sz<=0?'--':P.fmt==='hex'?hexN(rawRead(bytes,i,sz,P.endian),sz*2):String(v);cell.style.minWidth=digs()+'ch';for(let k=0;k<P.unit;k++)if(data[i+k]!==other[i+k])cell.className='hx-diff';td.append(cell);}tr.append(td);}frag.append(tr);}body.append(frag);}
    compareScroll.addEventListener('scroll',drawCompare,{passive:true});
    async function scanCompare(){if(!loaded||!other)return;const token=++compareToken, stride=bpr;compareBpr=stride;compareBusy=true;diffRows=[];nav.max=0;nav.value=0;navLab.textContent="";compareScroll.scrollTop=0;comparePanel.querySelector('tbody').replaceChildren();C('position').textContent='';let changed=0,added=0,missing=0;const n=Math.max(data.length,other.length);for(let a=0;a<n;a+=stride){let different=false;for(let i=a;i<Math.min(a+stride,n);i++){if(data[i]!==other[i]){different=true;if(i>=data.length)added++;else if(i>=other.length)missing++;else changed++;}}if(different)diffRows.push(a/stride);if(a%262144<stride){C('summary').textContent=`Poređenje ${Math.floor(a/Math.max(1,n)*100)}%`;await new Promise(r=>setTimeout(r,0));if(token!==compareToken)return;}}compareBusy=false;if(stride!==bpr){scanCompare();return;}C('summary').textContent=`${name} (${data.length} B) ↔ ${otherName} (${other.length} B) · ${changed} različitih bajtova · ${added} samo u drugom · ${missing} samo u trenutnom`;drawCompare();}
    $('[data-compare-open]').onclick=()=>{if(mobileViews.matches)return;if(!comparePanel.hidden)return closeCompare();if(!loaded)return say('Prvo otvorite fajl.',true);switchGraph('hex');comparePanel.hidden=false;syncMapMode();if(other)scanCompare();else {nav.max=0;nav.value=0;navLab.textContent="";C('summary').textContent='Otvorite drugi fajl za poređenje.';}};
    C('repo').onclick=()=>loadRepo(false,'compare');C('pick').onclick=()=>C('file').click();C('file').onchange=async()=>{const f=C('file').files[0];C('file').value='';if(!f)return;if(f.size>MAX_BYTES){C('summary').textContent='Fajl je veći od 32 MB.';return;}const token=++compareToken;compareBusy=false;try{const buf=await f.arrayBuffer();if(token!==compareToken)return;other=new Uint8Array(buf);otherName=f.name;scanCompare();}catch(e){C('summary').textContent='Učitavanje nije uspelo.';}};
    C('original').onclick=()=>{other=orig.slice();otherName='Original';scanCompare();};C('refresh').onclick=scanCompare;C('close').onclick=closeCompare;C('only').onchange=()=>{compareScroll.scrollTop=0;drawCompare();};C('goto').onclick=()=>{if(!other||compareBusy)return;const a=parseAddr(C('addr').value,P.afmt);if(a==null||a>=Math.max(data.length,other.length))return;C('only').checked=false;drawCompare();const g=compareGeometry();compareScroll.scrollTop=g.maxRow?Math.min(g.maxScroll,Math.floor(a/bpr)/g.maxRow*g.maxScroll):0;drawCompare();};
    function syncMapMode(){ $('[data-compare-open]').setAttribute('aria-pressed',String(!comparePanel.hidden)); $('[data-map-open]').setAttribute('aria-pressed',String(!mapPanel.hidden && comparePanel.hidden)); $$('[data-graph]').forEach(b=>b.setAttribute('aria-pressed',String(comparePanel.hidden && mapPanel.hidden && b.dataset.graph===graphMode))); }
    $('[data-map-open]').onclick=()=>{if(!mobileViews.matches){comparePanel.hidden=true;mapPanel.hidden=!mapPanel.hidden;syncMapMode();}};$('[data-map-close]').onclick=()=>{mapPanel.hidden=true;syncMapMode();};$('[data-map-smart]').onclick=()=>scanMaps(false,true);$('[data-map-scan]').onclick=()=>scanMaps(false);$('[data-map-detail]').onclick=()=>scanMaps(true);$('[data-map-stop]').onclick=stopMap;$('[data-map-filter]').onchange=showMaps;
    function switchGraph(mode){comparePanel.hidden=true;if(mobileViews.matches)mode='hex';mapPanel.hidden=true;graphMode=mode;graph.hidden=mode==='hex';view.style.visibility=mode==='hex'?'':'hidden';if(graphMode==='hex'||cur<graphStart||cur>=graphStart+count()*P.unit)graphStart=cur;lastCur=cur;$(".hx-graph-hover").textContent="";syncMapMode();graph.classList.toggle('is3d',mode==='3d');graph.classList.toggle('istable',mode==='table');canvas.hidden=mode==='table';tp.hidden=mode!=='table';if(mode==='table')span=dim('x')*dim('y');drawGraph();}
    $$('[data-graph]').forEach(b=>b.addEventListener('click',()=>switchGraph(b.dataset.graph)));
    graph.addEventListener('change',drawGraph);
    graph.addEventListener('click',e=>{const g=e.target.dataset.g;if(!g)return;if(g==="hex"){switchGraph("hex");setCur(cur,true);return;}if(g==="reset"){angle=-.65;tilt=.65;zoom=1;span=256;graphStart=cur;drawGraph();return;}if(g==='in'||g==='out'){const f=g==='in'?.5:2;if(graphMode==='2d')span=Math.max(16,Math.min(4096,span*f));else zoom=Math.max(.4,Math.min(3,zoom/f));}else {graphStart=Math.max(0,Math.min(data.length-P.unit,graphStart+(g==='next'?1:-1)*count()*P.unit));}drawGraph();});
    const nearest=e=>{const r=canvas.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;let best=null,dist=Infinity;for(const p of points){const d=graphMode=== "2d"?Math.abs(p.x-x):Math.hypot(p.x-x,p.y-y);if(d<dist){dist=d;best=p;}}return best;};
    let drag=null;canvas.addEventListener('pointerdown',e=>{drag={x:e.clientX,y:e.clientY,a:angle,t:tilt,start:graphStart,m:false};canvas.setPointerCapture(e.pointerId);});
    canvas.addEventListener('pointermove',e=>{if(!drag){const p=nearest(e);if(p){const a=graphStart+p.j*P.unit,v=readCell(a),o=originalValue(a);$(".hx-graph-hover").textContent=`0x${hexN(a,6)} · RAW ${v} · Original ${o} · Δ ${v-o} · X ${p.j%dim("x")+1}, Y ${Math.floor(p.j/dim("x"))+1}`;}return;}const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(Math.hypot(dx,dy)>5)drag.m=true;if(drag.m&&graphMode==='3d'){angle=drag.a+dx*.012;tilt=Math.max(.15,Math.min(1,drag.t+dy*.005));drawGraph();}else if(drag.m&&graphMode==="2d"&&!e.shiftKey){graphStart=Math.max(0,Math.min(Math.max(0,data.length-P.unit),drag.start-Math.round(dx/Math.max(1,canvas.clientWidth-54)*span)*P.unit));drawGraph();}});
    canvas.addEventListener('pointerleave',()=>{$(".hx-graph-hover").textContent="";});
    canvas.addEventListener('pointercancel',()=>drag=null);
    canvas.addEventListener('pointerup',e=>{if(!drag)return;if(!drag.m&&points.length){const r=canvas.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;let best=points[0],dist=Infinity;for(const p of points){const d=graphMode==='2d'?Math.abs(p.x-x):Math.hypot(p.x-x,p.y-y);if(d<dist){dist=d;best=p;}}setCur(graphStart+best.j*P.unit,false,e.shiftKey);}drag=null;});
    canvas.addEventListener('wheel',e=>{if(graphMode==='hex')return;e.preventDefault();if(graphMode==='2d'){const p=nearest(e),old=span;span=Math.max(16,Math.min(4096,Math.round(span*(e.deltaY>0?1.25:.8))));if(p)graphStart=Math.max(0,graphStart+Math.round(p.j*(1-span/old))*P.unit);drawGraph();return;}zoom=Math.max(.4,Math.min(3,zoom*(e.deltaY>0?.9:1.1)));drawGraph();},{passive:false});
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
          if (Array.from({length:sz},(_,k)=>mod.has(i+k)).some(Boolean)) cls += ' m';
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
    function refreshExtra() {
      const out = $('[data-o=inspector]'), list = $('[data-o=changes]');
      out.textContent = ''; list.replaceChildren();
      if (!data.length) return;
      const dv = new DataView(data.buffer, data.byteOffset, data.byteLength), le = P.endian === 'lo';
      const parts = ['0x'+hexN(cur, 1), 'U8: '+dv.getUint8(cur), 'I8: '+dv.getInt8(cur)];
      if (cur+2<=data.length) parts.push('U16: '+dv.getUint16(cur,le), 'I16: '+dv.getInt16(cur,le));
      if (cur+4<=data.length) parts.push('U32: '+dv.getUint32(cur,le), 'I32: '+dv.getInt32(cur,le), 'Float32: '+dv.getFloat32(cur,le));
      out.textContent = parts.join(' · ');
      if (showChanges) {
        const addresses=Array.from(mod).sort((a,b)=>a-b), pages=Math.max(1,Math.ceil(addresses.length/50));
        changePage=Math.min(changePage,pages-1);
        const button=(label,fn)=>{const b=document.createElement('button');b.type='button';b.className='secondary';b.textContent=label;b.onclick=fn;return b;};
        list.append(document.createTextNode(`${addresses.length} izmenjenih bajtova · ${changePage+1}/${pages} `));
        if(changePage>0) list.append(button('‹',()=>{changePage--;refreshExtra();}));
        if(changePage+1<pages) list.append(button('›',()=>{changePage++;refreshExtra();}));
        for(const i of addresses.slice(changePage*50,changePage*50+50)){
          const row=document.createElement('div');row.className='hx-change-row';
          row.append(button('0x'+hexN(i,1)+' '+hexN(orig[i],2)+' → '+hexN(data[i],2),()=>setCur(i,true)),button('Vrati',()=>{put(i,orig[i],++group);setCur(i,true);render();refreshInfo();}));list.append(row);
        }
      }
    }
    function saveMarks(){if(!markKey)return;try{localStorage.setItem(markKey,JSON.stringify([...marks]));}catch{say('Oznake nije moguće trajno sačuvati.',true);}}
    async function restoreMarks(){const token=++markGeneration;markKey=null;try{const digest=await crypto.subtle.digest('SHA-256',orig);if(token!==markGeneration)return;markKey='autodesk.hex.marks.'+Array.from(new Uint8Array(digest),b=>hexN(b,2)).join('');const saved=JSON.parse(localStorage.getItem(markKey)||'[]');if(Array.isArray(saved))for(const i of saved)if(Number.isInteger(i)&&i>=0&&i<data.length)marks.add(i);drawMarks();saveMarks();try{const items=JSON.parse(localStorage.getItem(markKey+'.maps')||'[]');if(Array.isArray(items))savedMaps=[...savedMaps,...items.filter(validMap).filter(m=>!savedMaps.some(x=>x.a===m.a&&x.u===m.u&&(x.type||'uint')===(m.type||'uint')&&x.e===m.e&&x.x===m.x&&x.y===m.y))];}catch{}drawSavedMaps();persistMaps();}catch{if(token===markGeneration)say('Trajne oznake nisu dostupne u ovom okruženju.',true);}}
    function drawMarks() { const list=$('[data-o=marks]'); list.replaceChildren(); for(const i of [...marks].sort((a,b)=>a-b)){ const b=document.createElement('button'); b.type='button'; b.className='secondary'; b.textContent='0x'+hexN(i,1); b.onclick=()=>setCur(i,true); const x=document.createElement('button'); x.type='button'; x.className='secondary'; x.textContent='×'; x.setAttribute('aria-label','Ukloni oznaku '+b.textContent); x.onclick=()=>{marks.delete(i);drawMarks();saveMarks();}; list.append(b,x); } }

    function refreshInfo() {
      $('[data-a=undo]').disabled = !undo.length; $('[data-a=redo]').disabled = !redo.length;
      if (!data.length) { info.textContent = ''; return; }
      const sz = cellSize(cur); let val;
      val = `${sz*8} bit: ${hexN(rawRead(data,cur,sz,P.endian),sz*2)} = ${readCell(cur,sz)}`;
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
      data[i] = v; if(!recoveryTimer){invalidateSearch();queueRecovery();} data[i] !== orig[i] ? mod.add(i) : mod.delete(i); armed = false;
    }
    function step(from, to) {
      const e = from.pop(); if (!e) return; invalidateSearch();
      const g = e.g; let x = e;
      for (;;) {
        const val = from === undo ? x.o : x.n; data[x.i] = val; data[x.i] !== orig[x.i] ? mod.add(x.i) : mod.delete(x.i); to.push(x);
        const nx = from[from.length - 1]; if (g == null || !nx || nx.g !== g) break; x = from.pop();
      }
      setCur(x.i); queueRecovery(); say('');
    }
    function writeBytes() {
      if (!data.length) return say('Prvo otvorite fajl.', true);
      const b = parseValues($('[data-i=write]').value, P.fmt, P.unit, P.endian, P.type);
      if (!b) return say(P.fmt === 'hex' ? 'Unesite vrednosti u hex formatu, ' + $('[data-i=write]').placeholder + '.' : 'Unesite validne decimalne vrednosti za izabrani format.', true);
      if (range && range[0] !== range[1]) {
        const [lo, hi] = range, len = hi-lo+P.unit;
        if (hi+P.unit > data.length) return say('Izbor sadrži nepotpunu vrednost.', true);
        if (b.length !== P.unit && b.length !== len) return say('Unesite jednu vrednost za ceo izbor ili tačno '+len/P.unit+' vrednosti.', true);
        if (len > MAX_UNDO) return say('Izaberite najviše '+Math.floor(MAX_UNDO/P.unit)+' vrednosti po izmeni.', true);
        const g = ++group; for(let k=0;k<len;k++) put(lo+k,b[k%b.length],g);
        render(); refreshInfo(); return say(`Upisano ${len/P.unit} vrednosti.`);
      }
      if (b.length > MAX_UNDO) return say('Previše bajtova za jednu izmenu.', true);
      if (cur + b.length > data.length) return say('Upis prelazi kraj fajla.', true);
      const g = ++group; b.forEach((v, k) => put(cur + k, v, g));
      setCur(cur + b.length - 1); render(); say(`Upisano ${b.length} B.`);
    }
    function find(dir) {
      if (!data.length) return say('Prvo otvorite fajl.', true);
      const raw = $('[data-i=find]').value; if (!raw.trim()) return say('Unesite šta se traži.', true);
      const mode = findMode.value, key=JSON.stringify([raw,mode,P.unit,P.endian,P.type]); if(key!==findKey){match=null;findKey=key;}
      const wild=mode==='wild'?raw.trim().split(/\s+/):null;
      const pat = wild ? (wild.every(x=>/^(?:[0-9a-f]{2}|\?\?)$/i.test(x))&&wild.some(x=>x!=='??')?wild.map(x=>x==='??'?-1:parseInt(x,16)):null) : mode === 'text' ? new TextEncoder().encode(raw) : parseValues(raw, mode, P.unit, P.endian, P.type);
      if (!pat || !pat.length) return say('Neispravan niz vrednosti.', true);
      const n = data.length, m = pat.length; let from = match ? (dir > 0 ? match.start + 1 : match.start - 1) : (dir > 0 ? cur : cur - 1);
      const at = i => { for (let k = 0; k < m; k++) if (pat[k]!==-1 && data[i + k] !== pat[k]) return false; return true; };
      let found = -1;
      for (let pass = 0; pass < 2 && found < 0; pass++) {
        if(wild){for(let i=dir>0?Math.max(0,from):Math.min(from,n-m);i>=0&&i<=n-m;i+=dir){if(at(i)){found=i;break;}}}
        else if (dir > 0) { let i = from < 0 ? 0 : from; while ((i = data.indexOf(pat[0], i)) !== -1 && i + m <= n) { if (at(i)) { found = i; break; } i++; } }
        else { let i = Math.min(from, n - m); while (i >= 0 && (i = data.lastIndexOf(pat[0], i)) !== -1) { if (i + m <= n && at(i)) { found = i; break; } i--; } }
        from = dir > 0 ? 0 : n - m;
      }
      if (found < 0) { match = null; render(); return say('Nije pronađeno.', true); }
      match = { start: found, len: m }; setCur(found, true); say(`Pronađeno na 0x${hexN(found, 1)} (${found}).`);
    }

    function invalidateSearch(){$('[data-o=mapValues]').textContent="";searchGeneration++;$('[data-o=searchresults]').replaceChildren();$('[data-o=fileinfo]').textContent='';}
    function clearAnalysis(){$('[data-o=mapValues]').textContent="";invalidateSearch();savedMaps=[];drawSavedMaps();}
    function validMap(m){return m&&typeof m.title==='string'&&Number.isInteger(m.a)&&m.a>=0&&[1,2,4].includes(m.u)&&(!m.type||m.type==='uint'||(m.u===2&&m.type==='signed16')||(m.u===4&&['float','signed'].includes(m.type)))&&['lo','hi'].includes(m.e)&&[m.x,m.y].every(n=>Number.isInteger(n)&&n>=1&&n<=64)&&m.a+m.x*m.y*m.u<=data.length;}
    function persistMaps(){if(!markKey)return;try{localStorage.setItem(markKey+'.maps',JSON.stringify(savedMaps));}catch{say('Mape nisu trajno sačuvane.',true);}}
    function exportMaps(){if(!markKey||!savedMaps.length)return say('Nema mapa za izvoz.',true);const a=document.createElement('a');const url=URL.createObjectURL(new Blob([JSON.stringify({version:1,fileKey:markKey,maps:savedMaps},null,2)],{type:'application/json'}));a.href=url;a.download=name+'.maps.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),4000);}
    $('[data-i=mapImport]').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f||!markKey)return say('Prvo otvorite ECU fajl.',true);const key=markKey;try{if(f.size>1048576)throw Error('JSON je prevelik.');const j=JSON.parse(await f.text());if(key!==markKey)return;if(j.version!==1||j.fileKey!==key||!Array.isArray(j.maps)||j.maps.length>1000||!j.maps.every(validMap))throw Error('Mape nisu kompatibilne sa ovim fajlom.');for(const m of j.maps){if(!savedMaps.some(x=>x.a===m.a&&x.u===m.u&&(x.type||'uint')===(m.type||'uint')&&x.e===m.e&&x.x===m.x&&x.y===m.y))savedMaps.push({a:m.a,u:m.u,type:m.type||'uint',e:m.e,x:m.x,y:m.y,title:m.title.slice(0,120),factor:Number.isFinite(m.factor)?m.factor:1,offset:Number.isFinite(m.offset)?m.offset:0,unitLabel:String(m.unitLabel||'').slice(0,40)});}persistMaps();drawSavedMaps();say('Mape uvezene.');}catch(err){say(err.message,true);}};
    function manualMap(){
      if(!loaded||!data.length)return say('Prvo otvorite fajl.',true);
      const title=prompt('Naziv mape','Mapa '+hexN(cur,6));if(!title?.trim())return;
      const addr=prompt('Početna adresa (HEX)',hexN(cur,6));if(addr===null)return;
      const dims=prompt('Dimenzije X Y (2–64)','16 16');if(dims===null)return;
      const [x,y,...rest]=dims.trim().split(/\s+/).map(Number);
      const m={title:title.trim().slice(0,120),a:parseAddr(addr,'hex'),x,y,u:P.unit,type:P.type,e:P.endian,factor:1,offset:0,unitLabel:''};
      if(rest.length||!validMap(m))return say('Neispravna adresa ili dimenzije mape.',true);
      if(savedMaps.some(v=>v.a===m.a&&v.x===x&&v.y===y&&v.u===m.u&&(v.type||'uint')===(m.type||'uint')&&v.e===m.e))return say('Mapa već postoji.',true);
      savedMaps.push(m);persistMaps();drawSavedMaps();
    }
    function showPhysical(m){
      if(!validMap(m))return;
      const dv=new DataView(data.buffer,data.byteOffset,data.byteLength), lines=[m.title+' · '+(m.unitLabel||'bez jedinice')+' · nepotvrđena interpretacija'];
      for(let y=0;y<m.y;y++){const row=[];for(let x=0;x<m.x;x++){const a=m.a+(y*m.x+x)*m.u;const raw=numeric(data,a,m.u,m.e,m.type||'uint');const v=raw*(m.factor??1)+(m.offset??0);row.push((Number.isFinite(v)?String(Number(v.toPrecision(8))):'—').padStart(12));}lines.push(row.join(' '));}
      $('[data-o=mapValues]').textContent=lines.join('\n');
    }
    function mapRaw(m,j){const dv=new DataView(data.buffer,data.byteOffset,data.byteLength);return numeric(data,m.a+j*m.u,m.u,m.e,m.type||'uint');}
    function mapCSV(m){if(!validMap(m))return;const lines=[];for(let y=0;y<m.y;y++)lines.push(Array.from({length:m.x},(_,x)=>mapRaw(m,y*m.x+x)*(m.factor??1)+(m.offset??0)).join(','));const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([lines.join('\n')],{type:'text/csv'}));a.download='map-'+hexN(m.a,6)+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),4000);}
    function bulkMap(m){if(!validMap(m))return;const input=prompt('Promena svih RAW vrednosti u procentima (npr. 5 ili -5)');if(input===null||!input.trim())return;const pct=Number(input);if(!Number.isFinite(pct))return say('Neispravna vrednost.',true);const vals=Array.from({length:m.x*m.y},(_,j)=>{const v=mapRaw(m,j)*(1+pct/100);return m.type==='float'?v:Math.round(v);});const bytes=parseValues(vals.join(' '),'dec',m.u,m.e,m.type||'uint');if(!bytes)return say('Vrednost van opsega; ništa nije izmenjeno.',true);if(!confirm('Izmeniti '+vals.length+' vrednosti?'))return;const g=++group;bytes.forEach((v,j)=>put(m.a+j,v,g));render();refreshInfo();queueRecovery();}
    function drawSavedMaps(){$('[data-o=mapValues]').textContent="";const el=$('[data-o=savedmaps]');el.replaceChildren();if(!savedMaps.length)return;el.append(document.createTextNode('Sačuvani kandidati za mape:'));for(const m of savedMaps){const row=document.createElement('div');row.className='hx-change-row';const b=document.createElement('button');b.type='button';b.className='secondary';b.textContent=`${m.title} · 0x${hexN(m.a,6)} · ${m.x}×${m.y}`;b.onclick=()=>{switchGraph('hex');setPref('unit',m.type&&m.type!=='uint'?m.type:String(m.u));setPref('endian',m.e);setCur(m.a,true);};const x=document.createElement('button');x.type='button';x.className='secondary';x.textContent='Ukloni';x.onclick=()=>{savedMaps=savedMaps.filter(v=>v!==m);persistMaps();drawSavedMaps();};const edit=document.createElement('button');edit.type='button';edit.className='secondary';edit.textContent='Parametri';edit.onclick=()=>{const f=prompt('Faktor',String(m.factor??1));if(f===null)return;const o=prompt('Offset',String(m.offset??0));if(o===null)return;const u=prompt('Merna jedinica',m.unitLabel||'');if(u===null)return;if(!f.trim()||!o.trim()||!Number.isFinite(Number(f))||!Number.isFinite(Number(o)))return say('Neispravni parametri.',true);m.factor=Number(f);m.offset=Number(o);m.unitLabel=u.slice(0,40);persistMaps();drawSavedMaps();};const info=document.createElement('small');info.textContent=`raw × ${m.factor??1} + ${m.offset??0} ${m.unitLabel||''}`;const values=document.createElement("button");values.type="button";values.className="secondary";values.textContent="Vrednosti";values.onclick=()=>showPhysical(m);const csv=document.createElement("button");csv.className="secondary";csv.textContent="CSV";csv.onclick=()=>mapCSV(m);const bulk=document.createElement("button");bulk.className="secondary";bulk.textContent="Grupna izmena";bulk.onclick=()=>bulkMap(m);const plot=document.createElement("button");plot.className="secondary";plot.textContent="Fizički 2D";plot.hidden=mobileViews.matches;plot.onclick=()=>{if(mobileViews.matches)return;setPref("unit",String(m.u));setPref("endian",m.e);setCur(m.a,true);span=m.x*m.y;physicalMap=m;switchGraph("2d");};const tableBtn=document.createElement("button");tableBtn.className="secondary";tableBtn.textContent="Table";tableBtn.hidden=mobileViews.matches;tableBtn.onclick=()=>{setPref("unit",m.type&&m.type!=="uint"?m.type:String(m.u));setPref("endian",m.e);graph.querySelector("[data-dim=x]").value=m.x;graph.querySelector("[data-dim=y]").value=m.y;T("factor").value=m.factor??1;T("offset").value=m.offset??0;setCur(m.a,true);graphStart=m.a;switchGraph("table");};row.append(b,edit,values,csv,bulk,plot,tableBtn,x,info);el.append(row);}}
    async function findAll(){
      if(!data.length)return say('Prvo otvorite fajl.',true);
      const raw=$('[data-i=find]').value, mode=findMode.value;
      const wild=raw.trim().split(/\s+/);const pat=mode==='wild'?(wild.every(x=>/^(?:[0-9a-f]{2}|\?\?)$/i.test(x))&&wild.some(x=>x!=='??')?wild.map(x=>x==='??'?-1:parseInt(x,16)):null):mode==='text'?new TextEncoder().encode(raw):parseValues(raw,mode,P.unit,P.endian,P.type);
      if(!pat?.length||pat.length>4096)return say('Neispravan niz ili više od 4096 bajtova.',true);
      const token=++searchGeneration, el=$('[data-o=searchresults]');$('.hx-extra').open=true;el.textContent='Pretraga…';const hits=[];let count=0;
      for(let i=0;i<=data.length-pat.length;i++){let k=0;while(k<pat.length&&(pat[k]===-1||pat[k]===data[i+k]))k++;if(k===pat.length){count++;if(hits.length<1000)hits.push(i);}if(i%16384===0){await new Promise(r=>setTimeout(r,0));if(token!==searchGeneration)return;}}
      el.textContent=`${count} ${count%100>=11&&count%100<=14?'rezultata':count%10===1?'rezultat':'rezultata'} · prikazano ${hits.length}`;for(const i of hits){const b=document.createElement('button');b.type='button';b.className='secondary';b.textContent='0x'+hexN(i,6);b.onclick=()=>{match={start:i,len:pat.length};setCur(i,true);};el.append(b);}
    }
    function ecuIds(bytes){const found=new Set();let run='';const flush=()=>{for(const m of run.matchAll(/(?:HW|SW)[ :_=-]{0,3}[A-Z0-9][A-Z0-9._-]{4,24}|\b0[0-9]{9}\b/gi)){if(found.size<30)found.add(m[0]);}run='';};for(const b of bytes){if(b>=32&&b<=126){run+=String.fromCharCode(b);if(run.length>=256)flush();}else if(run)flush();if(found.size>=30)break;}if(run)flush();return [...found];}
    async function fileInfo(){if(!data.length)return say('Prvo otvorite fajl.',true);const el=$('[data-o=fileinfo]'),snapshot=data.slice(),token=searchGeneration;el.textContent='Računanje…';let crc=0xffffffff,sum=0;for(let i=0;i<snapshot.length;i++){const b=snapshot[i];sum=(sum+b)>>>0;crc^=b;for(let j=0;j<8;j++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);if(i%262144===0){await new Promise(r=>setTimeout(r,0));if(token!==searchGeneration)return;}}let sha='Nedostupan';try{sha=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',snapshot)),b=>hexN(b,2)).join('');}catch{}if(token!==searchGeneration)return;el.textContent=[name,`${snapshot.length} B`,`CRC32: ${hexN((crc^0xffffffff)>>>0,8)}`,`SUM32: ${hexN(sum,8)}`,`SHA-256: ${sha}`,'Mogući HW/SW tekstualni identifikatori: '+ecuIds(snapshot).join(', '),'Opšte kontrolne sume; ne potvrđuju ECU checksum niti bezbednost upisa.'].join('\n');}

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
    function snapshot(){return {data,orig,name,mod,undo,redo,marks,savedMaps,markKey,cur,group};}
    function stash(){if(active>=0)tabs[active]=snapshot();}
    function drawTabs(){C('tabs').hidden=tabs.length<2;const el=$('[data-o=tabs]');el.replaceChildren();tabs.forEach((t,i)=>{const b=document.createElement('button');b.className='secondary';b.textContent=t.name+(t.mod.size?' *':'');b.setAttribute('aria-pressed',String(i===active));b.onclick=()=>activate(i);el.append(b);});if(tabs.length>1){const b=document.createElement('button');b.type='button';b.className='secondary hx-tab-compare';b.textContent='Podeljeni editor';b.onclick=()=>{if(mobileViews.matches)return;if(!loaded)return;switchGraph('hex');comparePanel.hidden=false;syncMapMode();chooseCompareTab();};el.append(b);}}
    function activate(i){if(i===active||loading||!tabs[i])return;stash();markGeneration++;invalidateSearch();resetCompare();resetMap();switchGraph('hex');physicalMap=null;active=i;({data,orig,name,mod,undo,redo,marks,savedMaps,markKey,cur,group}=tabs[i]);loaded=true;range=null;match=null;anchor=cur;nib=0;decBuf='';rangeStart=null;armed=false;$('.hx-title').textContent=name;layout();drawMarks();drawSavedMaps();setCur(cur,true);if(!markKey)restoreMarks();drawTabs();queueRecovery();}
    function queueRecovery(){clearTimeout(recoveryTimer);recoveryTimer=setTimeout(()=>{recoveryTimer=null;drawTabs();},350);}
    function canOpen(){stash();return !embedded||tabs.length<4&&tabs.reduce((n,t)=>n+t.data.length,0)<64*1024*1024;}
    function setData(buf, nm) {
      if (buf.byteLength > MAX_BYTES) { say('Fajl je veći od 32 MB.', true); return false; }
      if(embedded){stash();if(tabs.length>=4||tabs.reduce((n,t)=>n+t.data.length,0)+buf.byteLength>64*1024*1024){loading=false;say("Najviše 4 fajla / 64 MB ukupno.",true);return false;}mod=new Set();undo=[];redo=[];marks=new Set();} physicalMap=null; axesX=[];axesY=[];T("factor").value=1;T("offset").value=0;clearAnalysis(); markGeneration++; markKey=null; marks.clear(); drawMarks(); rangeStart=null; changePage=0; findKey=null; resetCompare(); resetMap(); data = new Uint8Array(buf); orig = data.slice(); mod.clear(); undo.length = 0; redo.length = 0; match = null; range = null; anchor = 0; cur = 0; nib = 0; decBuf = ''; armed = false; loaded = true; loading = false;
      if (nm) { name = nm; $('.hx-title').textContent = nm; }
      graphStart = 0; lastCur = -1; view.scrollTop = 0; layout(); render(); refreshInfo(); say(data.length ? '' : 'Fajl je prazan.'); if(data.length)restoreMarks(); if(embedded){active=tabs.length;tabs.push(snapshot());drawTabs();queueRecovery();} return true;
    }
    async function loadFile(f) {
      if (!f) return;
      if (!embedded && mod.size && !armed) { armed = true; return say('Postoje nesačuvane izmene. Izaberite fajl ponovo za odbacivanje.', true); }
      if (f.size > MAX_BYTES) return say('Fajl je veći od 32 MB.', true);
      loading = true; say('Učitavanje…'); try { setData(await f.arrayBuffer(), f.name); } catch (e) { loading = false; say(e.message || 'Fajl nije moguće učitati.', true); }
    }
    const repoFilename = x => String(x?.name || '').split('--').slice(2).join('--') || String(x?.name || 'fajl.bin');
    const repoCategory = x => String(x?.name || '').split('--')[0] || '';
    const repoOrderLabel = o => o?.order_number ? String(o.order_number) : 'Nalog ' + String(o?.id || '');
    const repoVehicleLabel = o => [o?.vehicle_make, o?.vehicle_model, o?.vehicle_engine].filter(Boolean).join(' ') || 'Vozilo';
    function closeRepo() { document.dispatchEvent(new Event("hex-repo-close")); repoSession++; repoEl.hidden = true; repoEl.setAttribute('aria-hidden', 'true'); }
    const repoVehicleKey = o => String(o?.vehicle_id || o?.vehicle_vin || [o?.vehicle_make, o?.vehicle_model, o?.vehicle_engine, o?.registration].filter(Boolean).join('|') || o?.id || 'vehicle');
    function fillRepoVehicles() {
      if (!repoVehicle) return;
      const previous = repoVehicle.value;
      const query = $('[data-i=repoSearch]').value.trim().toLocaleLowerCase();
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
        opt.dataset.make=v.o?.vehicle_make || ''; opt.dataset.title=repoVehicleLabel(v.o); opt.dataset.sub=[v.o?.registration, v.count+' '+fileWord(v.count)].filter(Boolean).join(' · ');
        if (!query || (opt.textContent + " " + (v.o?.vehicle_vin || "")).toLocaleLowerCase().includes(query)) repoVehicle.append(opt);
      });
      if (previous && [...repoVehicle.options].some(o => o.value === previous)) repoVehicle.value = previous;
      else if (repoVehicle.options.length === 2) repoVehicle.selectedIndex = 1;
      repoVehicle.dispatchEvent(new Event("change", {bubbles:true}));
    }
    function drawRepo() {
      if (!repoList) return;
      repoList.replaceChildren();
      const selected = String(repoVehicle?.value || '');
      const matches = selected ? repoRows.filter(({ o }) => repoVehicleKey(o) === selected) : [];
      if (!matches.length) {
        const p = document.createElement('div'); p.className = 'hx-repo-empty';
        if (repoBusy) p.textContent = 'Učitavanje repozitorijuma…';
        else if (repoError) p.textContent = repoError;
        else if (!repoRows.length) p.textContent = 'Nema ECU fajlova u repozitorijumu.';
        else p.innerHTML = '<strong>Izaberi vozilo</strong><span>Fajlovi za izabrano vozilo će se pojaviti ovde.</span>';
        repoList.append(p);
        repoStatus.textContent = repoRows.length ? repoRows.length + ' ' + fileWord(repoRows.length) + ' ukupno' : '';
        return;
      }
      repoStatus.textContent = matches.length + ' ' + fileWord(matches.length);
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
          if (!embedded && target !== "compare" && mod.size && !armed) { armed = true; closeRepo(); return say('Postoje nesačuvane izmene. Ponovo izaberite fajl iz repozitorijuma za odbacivanje.', true); }
          repoBusy = true; row.disabled = true; repoStatus.textContent = 'Učitavanje fajla…';
          try {
            const blob = await CloudSync.orderFileRequest(o, 'GET', x);
            if (blob.size > MAX_BYTES) throw Error('Fajl je veći od 32 MB.');
            const buf = await blob.arrayBuffer();
            if (session !== repoSession || repoEl.hidden) return;
            if (target === 'compare') {
              if (!loaded || comparePanel.hidden || token !== compareToken) { closeRepo(); return; }
              other = new Uint8Array(buf); otherName = repoFilename(x); closeRepo(); scanCompare();
            } else { if(!setData(buf, repoFilename(x)))return; closeRepo(); say('Učitan fajl iz repozitorijuma.');
              if(!mobileViews.matches && repoCategory(x).toLowerCase().startsWith('mod')){const candidates=repoRows.filter(r=>String(r.o.id)===String(o.id)&&repoCategory(r.x).toLowerCase().startsWith('ori')&&Number(r.x.size)===buf.byteLength);if(candidates.length===1){const candidate=candidates[0];const activeData=data;const b=document.createElement('button');b.type='button';b.className='secondary';b.textContent='Uporedi sa ORI kandidatom: '+repoFilename(candidate.x);$('[data-o=searchresults]').append(b);$('.hx-extra').open=true;b.onclick=async()=>{if(mobileViews.matches||data!==activeData)return;b.disabled=true;try{const blob=await CloudSync.orderFileRequest(candidate.o,'GET',candidate.x);if(blob.size!==activeData.length)throw Error('Veličine fajlova se razlikuju.');const bytes=new Uint8Array(await blob.arrayBuffer());if(data!==activeData||mobileViews.matches)return;switchGraph('hex');comparePanel.hidden=false;other=bytes;otherName=repoFilename(candidate.x);syncMapMode();scanCompare();}catch(err){say(err.message,true);}finally{b.disabled=false;}};}} }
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
      if (repoRows.length && !force) { fillRepoVehicles(); drawRepo();  return; }
      repoError = ''; repoBusy = true; repoStatus.textContent = 'Učitavanje GitHub arhive…'; drawRepo();
      try {
        if (typeof pitClientModeOn === 'function' && pitClientModeOn()) throw Error('Repozitorijum nije dostupan u režimu za klijente.');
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
        repoStatus.textContent = repoRows.length ? repoRows.length + ' ' + fileWord(repoRows.length) : '';
      } catch (e) { repoRows = []; repoError = e.message || 'Repozitorijum nije moguće učitati.'; }
      finally { repoBusy = false; fillRepoVehicles(); drawRepo(); } 
    }
    function unload() {
      clearAnalysis(); markGeneration++; markKey=null; marks.clear(); drawMarks(); rangeStart=null; changePage=0; findKey=null;
      resetCompare(); resetMap();
      data = new Uint8Array(0); orig = data; mod.clear(); undo.length = 0; redo.length = 0; match = null; range = null; anchor = 0; cur = 0; nib = 0; decBuf = ''; armed = false; loaded = false; name = 'fajl.bin';
      $('.hx-title').textContent = 'Hex editor'; graphStart = 0; lastCur = -1; view.scrollTop = 0; layout(); render(); refreshInfo(); say('');
    }
    const warnUnload=e=>{if(mod.size&&ov.isConnected){e.preventDefault();e.returnValue='';}};window.addEventListener('beforeunload',warnUnload);
    function close() {
      if (mod.size && !armed) { armed = true; return say(embedded ? 'Postoje nesačuvane izmene. Pritisnite Zatvori fajl ponovo za odbacivanje.' : 'Postoje nesačuvane izmene. Pritisnite Zatvori ponovo za odbacivanje.', true); }
      if (embedded) { if(active>=0){tabs.splice(active,1);active=-1; if(tabs.length)activate(tabs.length-1);else{unload();drawTabs();queueRecovery();}} return; }
      clearAnalysis(); markGeneration++; compareToken++; stopMap(); cancelAnimationFrame(raf); ro.disconnect(); document.removeEventListener('keydown', onKey, true); document.removeEventListener('fullscreenchange', syncFullscreen); window.removeEventListener('resize', fit);
      if (document.fullscreenElement === ov) document.exitFullscreen().catch(() => {});
      window.removeEventListener('beforeunload',warnUnload);ov.remove(); document.body.style.overflow = prevOverflow; try { prevFocus?.focus?.(); } catch {}
    }

    // ---- podešavanja prikaza ----
    function setPref(p, v) {
      if (p === 'ascii') P.ascii = !P.ascii;
      else if (p === 'unit') { P.unit=width(v); P.type=['signed16','signed','float'].includes(v)?v:'uint'; if(P.type!=='uint'){P.fmt='dec';findMode.value='dec';} }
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
      manualMap: manualMap, mapExport: exportMaps, mapImport: () => $('[data-i=mapImport]').click(), file: () => $('[data-i=pick]').click(), repo: () => loadRepo(false), repoClose: closeRepo, repoRefresh: () => loadRepo(true, repoTarget), undo: () => step(undo, redo), redo: () => step(redo, undo), dl: () => download().catch(e => say(e.message, true)),
      fullscreen: async () => { if (!embedded) return; try { if (document.fullscreenElement === ov) await document.exitFullscreen(); else if (ov.requestFullscreen) await ov.requestFullscreen(); else return say('Ceo ekran nije podržan u ovom pregledaču.', true); } catch { say('Nije moguće aktivirati prikaz preko celog ekrana.', true); } },
      mark: () => { if(data.length){marks.add(cur);drawMarks();saveMarks();} }, changes: () => {showChanges=!showChanges;refreshExtra();}, range: () => {if(!data.length)return; if(rangeStart===null){rangeStart=cur;say('Izaberite kraj opsega i ponovo pritisnite Označi opseg.');}else{anchor=rangeStart;rangeStart=null;setCur(cur,false,true);say('Opseg označen.');}},
      all:findAll, fileinfo:fileInfo, keypad:()=>{const k=$('.hx-keypad');k.hidden=!k.hidden; $('[data-a=keypad]').setAttribute('aria-expanded',String(!k.hidden)); if(!k.hidden){document.activeElement?.blur(); k.scrollIntoView({block:'nearest'});}}, save: saveToOrder, close, write: writeBytes, prev: () => find(-1), next: () => find(1),
      top: () => setCur(0), end: () => setCur(data.length - 1),
      colsDec: () => setPref('cols', Math.max(1, cols - 1)), colsInc: () => setPref('cols', Math.min(128, cols + 1)),
      goto: () => { const a = parseAddr($('[data-i=goto]').value, P.afmt); if (a == null || a >= data.length) return say('Adresa je van opsega fajla.', true); say(''); setCur(a, true); }
    };
    ov.addEventListener('click', e => {
      const b = e.target.closest('[data-a],[data-p]'); if (!b || b.disabled) return;
      if (b.dataset.a) actions[b.dataset.a]?.(); else setPref(b.dataset.p, b.dataset.v);
    });
    $('.hx-keypad').addEventListener('pointerdown',e=>{if(e.target.closest('button'))e.preventDefault();});
    $('.hx-keypad').addEventListener('click',e=>{const k=e.target.closest('[data-hx-key]')?.dataset.hxKey;if(!k||P.fmt!=='hex')return;const w=$('[data-i=write]');if(k==='Upiši'){writeBytes();return;}if(k==='Obriši')w.value='';else if(k==='⌫')w.value=w.value.slice(0,-1);else w.value+=k==='Razmak'?' ':k;});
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
    $('[data-i=repoSearch]').addEventListener('input', () => { fillRepoVehicles(); drawRepo(); });
    repoEl?.addEventListener('pointerdown', e => { if (e.target === repoEl) closeRepo(); });
    for (const k of ['goto', 'find', 'write']) $(`[data-i=${k}]`).addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); actions[k === 'find' ? 'next' : k]?.(); } });
    nav.addEventListener('input', () => { if(!comparePanel.hidden){if(other&&!compareBusy){const g=compareGeometry();compareScroll.scrollTop=g.maxRow?Math.min(g.maxScroll,+nav.value/g.maxRow*g.maxScroll):0;drawCompare();}return;} if (data.length) { view.scrollTop = scrollForRow(+nav.value); if(graphMode!=="hex") { graphStart = +nav.value*bpr; lastCur=cur; } render(); onScroll(); } });
    view.addEventListener('scroll', onScroll, { passive: true });
    rowsEl.addEventListener('pointerdown', e => { const t = e.target.closest('i[data-i]'); if (t && e.button===0) { selecting=e.pointerType==='mouse'; if(selecting)e.preventDefault(); setCur(+t.dataset.i, false, e.shiftKey); if(e.pointerType==='mouse') ov.focus({ preventScroll: true }); } });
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
      if (range && range[0] !== range[1] && !ctrl && !e.altKey && (/^[0-9a-f]$/i.test(e.key) || e.key==='Backspace')) { e.preventDefault(); openWrite(); say('Unesite vrednost za izbor i pritisnite Enter.'); return; }
      if (ctrl || e.altKey || e.key.length !== 1 && e.key !== 'Backspace') return;
      const sz = cellSize(cur), advance = () => { if (cur + sz < data.length) setCur(cur + sz); else { render(); refreshInfo(); } };
      if(sz!==P.unit)return;
      if(P.fmt==='dec'&&P.type!=='uint'&&/^[0-9.+-]$/.test(e.key)){e.preventDefault();const w=$('[data-i=write]');w.value=e.key;openWrite();return;}
      if (P.fmt === 'hex' && /^[0-9a-f]$/i.test(e.key)) {
        e.preventDefault(); const nd = sz * 2, shift = 4 * (nd - 1 - nib), d = parseInt(e.key, 16), v = rawRead(data,cur,sz,P.endian);
        if (nib === 0) ++group;   // cela vrednost se poništava odjednom
        writeCell(cur, ((v & ~(15 << shift)) | (d << shift)) >>> 0, group);
        if (++nib >= nd) { nib = 0; advance(); } else { render(); refreshInfo(); }
      } else if (P.fmt === 'dec' && /^[0-9]$/.test(e.key)) {
        e.preventDefault(); const max = 2**(sz*8)-1, maxD = String(max).length;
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
    layout(); render(); refreshInfo(); drawTabs();
    if (!embedded) {
      document.body.append(ov); document.body.style.overflow = 'hidden'; ov.focus();
      loading = !!opts.source; say(loading ? 'Učitavanje…' : '');
      Promise.resolve(opts.source).then(src => src?.arrayBuffer ? src.arrayBuffer() : src).then(async buf => { if (buf) { const ok=setData(buf);if(ok&&opts.compareSource){const src=await opts.compareSource;const bytes=src?.arrayBuffer?await src.arrayBuffer():src;if(bytes.byteLength>MAX_BYTES)throw Error("Fajl za poređenje je prevelik.");if(!ov.isConnected)return;other=new Uint8Array(bytes);otherName=opts.compareName||"Mod";comparePanel.hidden=false;syncMapMode();scanCompare();} } else { loading = false; say('Otvorite fajl dugmetom „Otvori fajl“.'); } layout(); render(); })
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
