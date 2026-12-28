// Keep floating controls in viewport coordinates, including inside native modal dialogs.
window.mcFloatLayer = function(node) {
  if (typeof node.showPopover !== 'function') return;
  node.setAttribute('popover','manual');
  try { if (!node.matches(':popover-open')) node.showPopover(); } catch (_) { node.removeAttribute('popover'); }
};
window.mcAlignFloat = function(node) {
  if (node.hasAttribute('popover') && typeof node.showPopover === 'function') return;
  const x=parseFloat(node.style.left), y=parseFloat(node.style.top), r=node.getBoundingClientRect();
  if(Number.isFinite(x)&&Number.isFinite(y)){node.style.left=(2*x-r.left)+'px';node.style.top=(2*y-r.top)+'px';}
};
/* Native selects retain their values, validation and existing event handlers. */
(() => {
  const CHUNK = 60;        // koliko stavki se iscrtava odjednom (ostale se dodaju pri skrolu)
  const COMPACT_MAX = 8;   // do toliko opcija: bez kucanja, pa na telefonu ne iskače tastatura
  const controls = new WeakMap();
  const textCache = new WeakMap();
  let current = null, counter = 0, repositionQueued = false;
  const el = (tag, cls) => Object.assign(document.createElement(tag), {className:cls});
  const norm = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase();
  // Normalizovan tekst opcije se računa jednom (ne pri svakom kucanju).
  const optNorm = o => { const t = o.textContent; let c = textCache.get(o); if (!c || c.t !== t) { c = {t, n:norm(t)}; textCache.set(o, c); } return c.n; };

  // Znak marke za opcije vozila (imaju data-make).
  function brandMark(option) {
    if (option?.dataset?.make === undefined || typeof VehicleBrandLogos === 'undefined') return null;
    const box = el('span','vs-car-logo'); box.innerHTML = VehicleBrandLogos.html(option.dataset.make); return box;
  }

  function enhance(select) {
    if (controls.has(select) || select.multiple || select.size > 1) return;
    const wrap = el('div','vs-host shared-select'), picker = el('div','vs-picker'), line = el('div','vs-input');
    const input = el('input',''), toggle = el('button','vs-toggle'), portal = el('div','vs-host shared-select-portal'), list = el('div','vs-options');
    const id = `shared-select-${++counter}`;
    const display = el('span','vs-selected-text'); display.setAttribute('aria-hidden','true');
    input.type='search'; input.id=id; input.autocomplete='off'; input.setAttribute('role','combobox'); input.setAttribute('aria-autocomplete','list'); input.setAttribute('aria-controls',id+'-list');
    const label = select.getAttribute('aria-label') || Array.from(select.labels || []).map(l=>l.textContent.trim()).join(' ') || select.closest('.field')?.querySelector('label')?.textContent.trim() || 'Izaberite';
    input.setAttribute('aria-label',label); toggle.type='button'; toggle.setAttribute('aria-label','Prikaži: '+label); toggle.setAttribute('aria-controls',id+'-list');
    toggle.innerHTML='<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
    list.id=id+'-list'; list.setAttribute('role','listbox'); list.hidden=true; portal.append(list);
    let matches=[], active=-1, rendered=0, compact=null, mark=null, markMake;

    const sync = () => {
      input.disabled = toggle.disabled = select.disabled;
      input.setAttribute('aria-required', String(select.required));
      const small = select.hasAttribute('data-compact-select') || select.options.length <= COMPACT_MAX;
      if (small !== compact) { compact = small; input.readOnly = small; input.inputMode = small ? 'none' : ''; input.classList.toggle('is-compact', small); }
      if (current !== api) input.value = select.selectedOptions[0]?.textContent.trim() || '';
      const selectedText = select.selectedOptions[0]?.textContent.trim() || '';
      if (display.textContent !== selectedText) display.textContent = selectedText;
      input.title = selectedText;
      const make = select.selectedOptions[0]?.dataset?.make;
      if (make !== markMake) { markMake = make; mark?.remove(); mark = brandMark(select.selectedOptions[0]); if (mark) line.prepend(mark); }
      if (select.disabled && current === api) close();
    };
    function close() {
      if (current === api) current = null;
      picker.classList.remove('is-open'); input.setAttribute('aria-expanded','false'); toggle.setAttribute('aria-expanded','false');
      input.removeAttribute('aria-activedescendant'); list.hidden = true; portal.remove(); sync();
    }
    function position() {
      const r = line.getBoundingClientRect(), v = window.visualViewport, top = v?.offsetTop || 0, bottom = top + (v?.height || innerHeight);
      const below = bottom - r.bottom - 8, above = r.top - top - 8, up = below < 210 && above > below;
      const height = Math.max(40, Math.min(280, up ? above : below));
      const mobile = innerWidth <= 760, width = mobile ? Math.min(innerWidth - 24, Math.max(r.width, 300)) : r.width;
      portal.style.left = Math.max(12, Math.min(r.left, innerWidth - width - 12)) + 'px'; portal.style.width = width + 'px'; list.style.maxHeight = height + 'px';
      portal.style.top = (up ? r.top - 6 : r.bottom + 6) + 'px'; portal.classList.toggle('above', up);window.mcAlignFloat(portal);
    }
    function choose(option) {
      if (!option || option.disabled || select.disabled) return;
      select.selectedIndex = option.index; close();
      select.dispatchEvent(new Event('input',{bubbles:true})); select.dispatchEvent(new Event('change',{bubbles:true})); sync();
    }
    // Lista se iscrtava u delovima: i sa stotinama stavki otvaranje i kucanje ostaju brzi.
    function renderTo(n) {
      n = Math.min(matches.length, n); if (n <= rendered) return;
      const fragment = document.createDocumentFragment();
      for (let i = rendered; i < n; i++) {
        const o = matches[i], b = el('button','vs-option');
        b.type='button'; b.tabIndex=-1; b.id=id+'-option-'+i; b.dataset.i=i; b.setAttribute('role','option'); b.setAttribute('aria-selected',String(o.selected));
        const logo = brandMark(o);
        if (logo) {
          const text = el('span','vs-car-text'), title = el('strong',''), sub = el('small','');
          title.textContent = o.dataset.title; sub.textContent = o.dataset.sub; text.append(title, sub);
          b.classList.add('vs-car-option'); b.append(logo, text);
        } else b.textContent=o.textContent;
        fragment.append(b);
      }
      list.append(fragment); rendered = n;
    }
    function show(q='') {
      if (select.disabled) return;
      if (current && current !== api) current.close();
      current = api; picker.classList.add('is-open'); input.setAttribute('aria-expanded','true'); toggle.setAttribute('aria-expanded','true');
      const nq = norm(q); matches = [];
      for (const o of select.options) if (!o.hidden && !o.disabled && (!nq || optNorm(o).includes(nq))) matches.push(o);
      active = -1; input.removeAttribute('aria-activedescendant'); rendered = 0; list.replaceChildren();
      const sel = nq ? -1 : matches.findIndex(o => o.selected);
      renderTo(Math.max(CHUNK, sel + 1));
      if (!matches.length) { const p = el('p','subtle'); p.textContent = 'Nema rezultata'; list.append(p); }
      const layer = select.closest('.hx-repo, .hx');
      portal.classList.toggle('hx-select-portal', !!layer);
      portal.classList.toggle('ad-date-select-portal', !!select.closest('.ad-date-picker'));
      (select.closest('dialog') || document.body).append(portal); window.mcFloatLayer(portal); list.hidden = false; list.scrollTop = 0; position();
      if (sel > 0) { const b = list.children[sel]; if (b) list.scrollTop = Math.max(0, b.offsetTop - (list.clientHeight - b.offsetHeight) / 2); }
    }
    function setActive(i) {
      renderTo(i + 1);
      list.children[active]?.classList.remove('vs-active');
      active = i; const b = list.children[i]; if (!b) return;
      b.classList.add('vs-active'); input.setAttribute('aria-activedescendant', b.id); b.scrollIntoView({block:'nearest'});
    }
    const api = {close, sync, wrap, portal, select, line, position}; controls.set(select, api);

    input.onfocus = () => { if (current !== api) show(); if (!input.readOnly) input.select(); };
    input.onclick = () => { if (current !== api) show(); };
    input.oninput = () => show(input.value);
    toggle.onpointerdown = e => { if (e.pointerType === 'mouse') e.preventDefault(); };
    display.onclick = () => { if (current !== api) { show(); if (!compact) input.focus(); } };
    toggle.onclick = () => { if (document.activeElement === input) input.blur(); if (current === api) close(); else show(); };
    // Jedan slušalac za sve opcije umesto po jednog na svakoj.
    list.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse') e.preventDefault(); });
    list.addEventListener('click', e => { const b = e.target.closest('.vs-option'); if (b) choose(matches[+b.dataset.i]); });
    list.addEventListener('scroll', () => { if (rendered < matches.length && list.scrollTop + list.clientHeight >= list.scrollHeight - 160) renderTo(rendered + CHUNK); }, {passive:true});

    const keys = e => {
      if (e.key === 'Escape' && current === api) { e.preventDefault(); e.stopPropagation(); close(); }
      else if (e.key === 'Tab') close();
      else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault(); if (current !== api) show(); if (!matches.length) return;
        setActive(active < 0 ? (e.key === 'ArrowDown' ? 0 : matches.length - 1) : Math.max(0, Math.min(matches.length - 1, active + (e.key === 'ArrowDown' ? 1 : -1))));
      }
      else if (e.key === 'Enter' && current === api) { e.preventDefault(); if (active >= 0) choose(matches[active]); else if (matches.length === 1) choose(matches[0]); }
    };
    input.onkeydown = keys; toggle.onkeydown = keys;
    select.addEventListener('focus', () => input.focus());
    select.addEventListener('click', e => { e.preventDefault(); });
    select.addEventListener('invalid', () => { input.setAttribute('aria-invalid','true'); input.focus(); });
    select.addEventListener('change', () => { input.removeAttribute('aria-invalid'); queueMicrotask(sync); });
    line.append(input, display, toggle); picker.append(line); wrap.append(picker); select.after(wrap);
    select.classList.add('shared-native-select'); select.tabIndex = -1; select.setAttribute('aria-hidden','true'); close();
  }

  // Editable suggestions share the same picker, without changing the original form value.
  function enhanceChoice(input) {
    if (controls.has(input) || !input.list) return;
    const source = input.list;
    const wrap = el('div','vs-host shared-select'), picker = el('div','vs-picker'), line = el('div','vs-input');
    const toggle = el('button','vs-toggle'), portal = el('div','vs-host shared-select-portal'), list = el('div','vs-options');
    const id = `shared-choice-${++counter}`;
    input.removeAttribute('list');
    input.autocomplete='off'; input.setAttribute('role','combobox'); input.setAttribute('aria-autocomplete','list'); input.setAttribute('aria-controls',id);
    const label = input.closest('.field')?.querySelector('label')?.textContent.trim() || 'Izaberite ili upišite';
    input.setAttribute('aria-label',label); toggle.type='button'; toggle.setAttribute('aria-label','Prikaži: '+label); toggle.setAttribute('aria-controls',id);
    toggle.innerHTML='<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
    list.id=id; list.setAttribute('role','listbox'); portal.append(list);
    let matches=[], active=-1;
    function close(){if(current===api)current=null; picker.classList.remove('is-open'); input.setAttribute('aria-expanded','false'); toggle.setAttribute('aria-expanded','false'); input.removeAttribute('aria-activedescendant'); portal.remove();}
    function position(){const r=line.getBoundingClientRect(), v=window.visualViewport, top=v?.offsetTop||0, bottom=top+(v?.height||innerHeight), below=bottom-r.bottom-8, above=r.top-top-8, up=below<210&&above>below; const width=innerWidth<=760?Math.min(innerWidth-24,Math.max(r.width,300)):r.width;portal.style.left=Math.max(12,Math.min(r.left,innerWidth-width-12))+'px';portal.style.width=width+'px';portal.style.top=(up?r.top-6:r.bottom+6)+'px';list.style.maxHeight=Math.max(40,Math.min(280,up?above:below))+'px';portal.classList.toggle('above',up);window.mcAlignFloat(portal);}
    function choose(value){input.value=value;close();input.dispatchEvent(new Event('input',{bubbles:true}));input.dispatchEvent(new Event('change',{bubbles:true}));close();}
    function show(q=''){if(input.disabled||input.readOnly)return;if(current&&current!==api)current.close();current=api;picker.classList.add('is-open');input.setAttribute('aria-expanded','true');toggle.setAttribute('aria-expanded','true');matches=[...source.options].map(o=>o.value).filter(v=>v&&norm(v).includes(norm(q)));active=-1;input.removeAttribute('aria-activedescendant');list.replaceChildren();matches.forEach((v,i)=>{const b=el('button','vs-option');b.type='button';b.tabIndex=-1;b.id=id+'-'+i;b.setAttribute('role','option');b.setAttribute('aria-selected',String(v===input.value));b.textContent=v;b.onpointerdown=e=>e.preventDefault();b.onclick=()=>choose(v);list.append(b);});if(!matches.length){const p=el('p','subtle');p.textContent='Možete upisati novu vrednost.';list.append(p);}(input.closest('dialog')||document.body).append(portal);window.mcFloatLayer(portal);position();}
    const api={close,wrap,portal,select:input,line,position};controls.set(input,api);
    input.addEventListener('focus',()=>show());input.addEventListener('click',()=>{if(current!==api)show();});input.addEventListener('input',()=>{if(document.activeElement===input)show(input.value);});
    toggle.onpointerdown=e=>e.preventDefault();toggle.onclick=()=>current===api?close():show();
    const keys=e=>{if(e.key==='Escape'&&current===api){e.preventDefault();e.stopPropagation();close();}else if(e.key==='Tab')close();else if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();if(current!==api)show();if(!matches.length)return;list.children[active]?.classList.remove('vs-active');active=active<0?(e.key==='ArrowDown'?0:matches.length-1):Math.max(0,Math.min(matches.length-1,active+(e.key==='ArrowDown'?1:-1)));const b=list.children[active];b.classList.add('vs-active');input.setAttribute('aria-activedescendant',b.id);b.scrollIntoView({block:'nearest'});}else if(e.key==='Enter'&&current===api){e.preventDefault();if(active>=0)choose(matches[active]);else close();}};
    input.addEventListener('keydown',keys);toggle.onkeydown=keys;input.before(wrap);wrap.append(picker);picker.append(line);line.append(input,toggle);close();
  }
  function scan(root) {
    if (root.nodeType !== 1 || root.classList.contains('shared-select') || root.classList.contains('shared-select-portal')) return;
    if (root.tagName === 'SELECT') { enhance(root); return; }
    if (root.matches('input[list]')) { enhanceChoice(root); return; }
    root.querySelectorAll('input[list]').forEach(enhanceChoice);
    if (!root.firstElementChild) return;
    const found = root.getElementsByTagName('select');
    if (found.length) Array.from(found).forEach(enhance);
  }

  // Skrol, promena veličine i tastatura na telefonu: lista prati polje umesto da se zatvori.
  function reposition() {
    if (!current || repositionQueued) return;
    repositionQueued = true;
    requestAnimationFrame(() => {
      repositionQueued = false; if (!current) return;
      const r = current.line.getBoundingClientRect();
      if (!current.select.isConnected || r.bottom < 0 || r.top > innerHeight) current.close(); else current.position();
    });
  }
  const inside = t => current && (current.wrap.contains(t) || current.portal.contains(t));
  document.addEventListener('click', e => {
    const label = e.target.closest?.('label');
    if (label && label.control?.matches('select.shared-native-select') && !e.target.closest('.shared-select, button, input, a')) e.preventDefault();
  }, true);
  document.addEventListener('pointerdown', e => { if (current && !inside(e.target)) current.close(); }, true);
  document.addEventListener('focusin', e => { if (current && !inside(e.target) && e.target !== current.select) current.close(); });
  window.addEventListener('scroll', e => { if (current && !current.portal.contains(e.target)) reposition(); }, {capture:true, passive:true});
  window.addEventListener('resize', reposition);
  window.visualViewport?.addEventListener('resize', reposition);
  window.visualViewport?.addEventListener('scroll', reposition);
  document.addEventListener('change', e => { const s = e.target; if (s && s.tagName === 'SELECT') queueMicrotask(() => controls.get(s)?.sync()); });
  document.addEventListener('reset', e => setTimeout(() => e.target.querySelectorAll?.('select.shared-native-select').forEach(s => controls.get(s)?.sync()), 0));

  new MutationObserver(records => {
    const toSync = new Set();
    for (const r of records) {
      const t = r.target;
      if (t.tagName === 'SELECT' || t.tagName === 'OPTION' || t.tagName === 'OPTGROUP') {
        const s = t.tagName === 'SELECT' ? t : t.parentElement?.closest('select');
        if (s) toSync.add(s);
      }
      if (r.addedNodes.length) for (const n of r.addedNodes) scan(n);
    }
    toSync.forEach(s => { enhance(s); controls.get(s)?.sync(); });
    if (current && (!current.select.isConnected || current.select.closest("dialog:not([open]), .hx-repo[hidden]"))) current.close();
  }).observe(document.body, {subtree:true, childList:true, attributes:true, attributeFilter:['disabled','selected','hidden','value','open']});
  document.addEventListener("hex-repo-close", () => { if (current?.select.closest(".hx-repo")) current.close(); });
  scan(document.body);
})();
