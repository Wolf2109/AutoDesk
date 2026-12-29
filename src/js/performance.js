
'use strict';

const PerformanceCatalog = (() => {
  let pending, menuController;
  globalThis.addEventListener?.('autodesk-catalog-sync', () => { pending = null; });
  const validCatalog = r => Array.isArray(r) && r.length > 0 && !!r[0]?.brand && !!r[0]?.model && 'stock_hp' in r[0];

  const collator = new Intl.Collator('sr-Latn', {numeric:true});

  const motorLabel = n =>
    n % 10 === 1 && n % 100 !== 11 ? 'motor' : 'motora';

  const fmt = n => Number.isFinite(n)
    ? n.toLocaleString('sr-Latn', {maximumFractionDigits:1})
    : '—';

  const el = (tag, cls, txt) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (txt != null) n.textContent = txt;
    return n;
  };

  const unique = (rows, key) =>
    [...new Set(rows.map(r => String(r[key] ?? '')).filter(Boolean))]
      .sort(collator.compare);

  const load = () => pending ||= (globalThis.loadAutoDeskCatalog
    ? globalThis.loadAutoDeskCatalog('vehicles_gain.json', validCatalog)
    : fetch('./data/vehicles_gain.json')
    .then(r => {
      if (!r.ok) throw Error('HTTP ' + r.status);
      return r.json();
    }))
    .then(rows => {
      if (!validCatalog(rows))
        throw Error('Neispravna baza');
      return rows;
    })
    .catch(e => {
      pending = null;
      throw e;
    });

  function metric(title, stock, stage, unit) {
    const box = el('section', 'gain-metric');
    const head = el('div', 'gain-dashboard-head');
    head.append(el('h3', '', title));
    const valid = Number.isFinite(stock) && Number.isFinite(stage) && stock > 0 && stage >= 0;
    const signed = n => (n > 0 ? '+' : '') + fmt(n);
    if (valid) head.append(el('span', 'gain-dashboard-percent', signed((stage-stock)/stock*100)+'%'));
    box.append(head);
    const values = el('div', 'gain-dashboard-values');
    for (const [label, value, cls] of [['Fabrički',stock,'stock'],['Stage 1 (procena)',stage,'stage']]) {
      const col = el('div', 'gain-dashboard-value '+cls);
      col.append(el('small','subtle',label));
      const number = el('div','gain-dashboard-number');
      number.append(el('strong','',fmt(value)),el('span','',unit));
      col.append(number); values.append(col);
      if (cls === 'stock') values.append(el('span','gain-dashboard-arrow','→'));
    }
    box.append(values);
    if (valid) {
      const graph = el('div','gain-dashboard-graph');
      const max = Math.max(stock,stage,1);
      for (const [label,value,cls] of [['Fabrički',stock,'stock'],['Stage 1',stage,'stage']]) {
        const row = el('div','gain-dashboard-bar');
        const track = el('div','gain-dashboard-track');
        const fill = el('div','gain-dashboard-fill '+cls);
        fill.style.width = `${Math.max(0,value/max*100)}%`;
        track.append(fill); row.append(el('small','subtle',label),track); graph.append(row);
      }
      box.append(graph);
      const footer = el('div','gain-dashboard-footer');
      footer.append(el('span','subtle',unit === 'KS' ? 'Razlika u odnosu na fabričku snagu' : 'Razlika u odnosu na fabrički obrtni moment'),el('strong','',signed(stage-stock)+' '+unit));
      box.append(footer);
    }

    return box;
  }

  async function render() {
    const host = el('section', 'vs-host gain-host mc-catalog-page');

    const info = el(
      'p',
      'subtle',
      'Učitavanje lokalnog kataloga…'
    );

    host.classList.add('gain-idle');
    host.append(info);

    document.querySelector('#content').replaceChildren(host);
    if (typeof prepareContentMotion === 'function') prepareContentMotion('performance');

    let rows;

    try {
      rows = await load();
    } catch (e) {
      if (!host.isConnected) return;

      info.textContent = 'Katalog nije dostupan: ' + e.message;

      const retry = el(
        'button',
        'secondary',
        'Pokušaj ponovo'
      );

      retry.onclick = () => render();
      host.append(retry);

      return;
    }

    if (!host.isConnected) return;

    info.textContent =
      `${fmt(rows.length)} ${motorLabel(rows.length)} · ` +
      `${fmt(unique(rows, 'brand').length)} proizvođača · Lokalna baza`;

    const fields = el('div', 'vs-filters gain-fields');
    const result = el('div', 'vs-results gain-result');

    result.setAttribute('aria-live', 'polite');

    const labels = ['Marka', 'Model', 'Generacija', 'Motor'];
    const selects = labels.map(() => el('select'));
    function logoFor(brand) {
      const id = typeof VehicleBrandLogos !== 'undefined' && VehicleBrandLogos.lookup(brand);
      if (!id) return null;
      const img = el('img', 'vs-brand-logo');
      img.src = './brands/' + id + '.png'; img.alt = ''; img.loading = 'lazy';
      img.onerror = () => img.remove();
      return img;
    }
    const desktopLayout = () => matchMedia("(min-width: 1001px) and (hover: hover) and (pointer: fine)").matches;
    function syncPickers() {
      fields.replaceChildren();
      selects.forEach((select, i) => {
        if (select.disabled) {
          if (desktopLayout()) {
            const placeholder = el('div','gain-picker-placeholder field');
            placeholder.append(el('label','',labels[i]));
            const disabled = el('input'); disabled.disabled = true;
            disabled.placeholder = 'Prvo izaberi prethodno polje';
            placeholder.append(disabled); fields.append(placeholder);
          }
          return;
        }
        const items = Array.from(select.options).filter(o => o.value !== '');
        const names = new Map(items.map(o => [o.value, o.textContent]));
        VehicleSearch.picker(fields, labels[i], items.map(o => o.value),
          v => names.get(v), v => {
            select.value = v;
            if (i === 3) show(); else update(i + 1);
            // Računar: posle marke i modela odmah se kuca u sledećem polju.
            if (i < 2) fields.children[i + 1]?.vsOpen(false);
            if (i === 3) syncPickers();
          }, select.value || null, i === 0 ? logoFor : null);
      });
    }
    menuController?.abort();
    const controller = menuController = new AbortController();
    document.addEventListener('pointerdown', e => {
      if (!host.isConnected) { controller.abort(); return; }
      for (const wrap of fields.querySelectorAll('.vs-picker.is-open'))
        if (!wrap.contains(e.target)) wrap.vsClose?.();
    }, {signal: controller.signal});



    const intro = el('div','gain-start');
    const stats = el('p','subtle gain-start-stats', `${fmt(rows.length)} ${motorLabel(rows.length)} · ${fmt(unique(rows,'brand').length)} proizvođača`);
    const guide = el('p','subtle','Izaberi marku, model i generaciju za poređenje fabričke snage i obrtnog momenta sa Stage 1 procenom.');
    const desktopGuide = el('div','gain-desktop-guides');
    const metrics = el('div','gain-inline-metrics');
    for (const [number,label] of [[rows.length,'varijanti motora'],[unique(rows,'brand').length,'proizvođača']]) {
      const metric = el('span'); metric.append(el('strong','',fmt(number)),document.createTextNode(' '+label)); metrics.append(metric);
    }
    const guides = el('div','gain-guide-grid');
    for (const [name,description,path] of [
      ['Izbor vozila','Izaberi marku, model i generaciju vozila.','<path d="m5 17-1-5 2-5h12l2 5-1 5M4 12h16M7 17v2m10-2v2M7 15h2m6 0h2"/>'],
      ['Poređenje performansi','Uporedi fabričku snagu i obrtni moment sa procenjenim Stage 1 vrednostima.','<path d="M4 19V5m0 14h16M8 15l4-4 3 2 5-7m-5 0h5v5"/>']]) {
      const item=el('div','gain-guide-item'), icon=el('span','gain-guide-icon');
      icon.innerHTML='<svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+path+'</svg>';
      item.append(icon,el('h4','',name),el('p','subtle',description)); guides.append(item);
    }
    desktopGuide.append(metrics,guides);
    intro.append(desktopGuide);
    info.hidden=true;
    host.append(fields, intro, result);

    const keys = ['brand', 'model', 'generation'];

    let candidates = [];
    let tableSort = 0;
    let tableDir = 1;

    function options(select, items, placeholder) {
      select.replaceChildren(new Option(placeholder, ''));

      for (const [value, label] of items) {
        select.add(new Option(label, value));
      }

      select.disabled = !items.length;
    }

    function update(level) {
      tableSort = 0;
      tableDir = 1;

      let filtered = rows;

      for (let i = 0; i < 3; i++) {
        if (i >= level) {
          const values = unique(filtered, keys[i]);

          options(
            selects[i],
            values.map(v => [v, v]),
            'Izaberi…'
          );
        }

        const value = selects[i].value;

        filtered = value
          ? filtered.filter(r => String(r[keys[i]]) === value)
          : [];
      }

      candidates = filtered;

      if (level <= 3) {
        options(
          selects[3],
          candidates.length
            ? [
                ['all', 'Svi motori'],
                ...candidates.map((r, i) => [
                  String(i),
                  `${r.engine} · ${fmt(r.stock_hp)} KS${
                    candidates.filter(
                      x =>
                        x.engine === r.engine &&
                        x.stock_hp === r.stock_hp
                    ).length > 1
                      ? ' · #' + r.id
                      : ''
                  }`
                ])
              ]
            : [],
          'Izaberi motor…'
        );

        if (candidates.length) {
          selects[3].value = 'all';
        }
      }

      syncPickers();
      show();
    }

    function vehicleCard(r, label) {
      const card = el('article', 'vs-card vs-engine-card gain-vehicle-card');
      const header = el('div', 'vs-vehicle-header');
      const logo = logoFor(r.brand);
      if (logo) header.append(logo); else header.classList.add('gain-no-logo');
      const identity = el('div', 'vs-vehicle-identity');
      identity.append(el('span', 'vs-card-kicker', r.brand), el('h4', '', r.model), el('span', 'vs-vehicle-generation', r.generation));
      const counts = el('div', 'vs-card-counts');
      counts.append(el('span', 'vs-card-chip vs-card-chip-primary', label));
      header.append(identity, counts);
      const body = el('div', 'gain-card-body');
      card.append(header, body); result.append(card);
      return body;
    }

    function show() {
      const idle = !candidates.length;
      const changed = host.classList.contains('gain-idle') !== idle;
      const before = fields.getBoundingClientRect();
      fields.getAnimations?.().forEach(a=>a.cancel());
      host.classList.toggle('gain-idle',idle);
      intro.hidden=!idle;
      result.hidden=idle;
      const reduced=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      if(changed&&!reduced&&fields.animate){
        const after=fields.getBoundingClientRect();
        if(!desktopLayout()&&before.width&&after.width) fields.animate([{transformOrigin:'top left',transform:`translate(${before.left-after.left}px,${before.top-after.top}px) scaleX(${before.width/after.width})`},{transformOrigin:'top left',transform:'none'}],{duration:400,easing:'cubic-bezier(.22,1,.36,1)'});
        if(idle) intro.animate([{opacity:0,transform:'translateY(8px)'},{opacity:1,transform:'none'}],{duration:360,delay:100,fill:'backwards'});
      }
      result.replaceChildren();
      if(idle)return;
      if(!reduced&&result.animate){result.getAnimations?.().forEach(a=>a.cancel());result.animate([{opacity:0,transform:'translateY(10px)'},{opacity:1,transform:'none'}],{duration:340,easing:'cubic-bezier(.22,1,.36,1)'});}

      const value = selects[3].value;

      if (value === 'all') {
        showAll();
        return;
      }

      const r = value === ''
        ? null
        : candidates[Number(value)];

      if (!r) {
        result.append(
          el(
            'p',
            'subtle',
            'Izaberite vozilo i motor za prikaz podataka.'
          )
        );

        return;
      }

      const back = el('button', 'gain-back', '');

      back.type = 'button';

      back.append(
        el('span', 'gain-back-arrow', '←'),
        el('span', '', 'Nazad na sve motore')
      );

      back.onclick = () => {
        selects[3].value = 'all';
        syncPickers();
        show();

        result.querySelector('.gain-engine-link')?.focus();
      };

      result.append(back);

      const body = vehicleCard(r, 'Stage 1 · procena');
      body.parentElement.classList.add('gain-detail-card');
      const specs = el('div', 'gain-specs');
      const engine = el('div');
      engine.append(el('small', 'subtle', 'Motor'), el('h2', '', r.engine));
      specs.append(engine);

      const ecu = el('div', 'gain-ecu');

      ecu.append(
        el('small', 'subtle', 'ECU računari'),
        el(
          'strong',
          '',
          Array.isArray(r.ecu) && r.ecu.length
            ? r.ecu.join(' / ')
            : 'Podatak nije dostupan'
        )
      );

      specs.append(ecu);
      body.append(specs);

      const metrics = el('div', 'gain-metrics');

      metrics.append(
        metric('Snaga', r.stock_hp, r.stage1_hp, 'KS'),
        metric('Obrtni moment', r.stock_nm, r.stage1_nm, 'Nm')
      );

      body.append(metrics);
      const actions = el('div', 'gain-export-actions');
      const pdf = el('button', 'primary gain-export-pdf', 'Izvoz PDF-a');
      pdf.type = 'button';
      pdf.onclick = () => {
        try { window.AutoDeskPrint.previewPerformance(r); }
        catch (e) { toast(e.message); }
      };
      actions.append(pdf);
      body.append(actions);
    }

    function showAll() {
      if (!candidates.length) return;

      const cardBody = vehicleCard(candidates[0], `${candidates.length} ${motorLabel(candidates.length)}`);
      cardBody.append(el('h2', '', 'Svi motori'), el('p', 'subtle', 'Stage 1 (procena)'));

      const wrap = el('div', 'gain-table-wrap');

      wrap.tabIndex = 0;
      wrap.setAttribute('role', 'region');
      wrap.setAttribute('aria-label', 'Tabela motora');

      const table = el('table', 'gain-table');
      const head = el('thead');
      const hr = el('tr');
      const body = el('tbody');

      const diff = (a, b) =>
        Number.isFinite(a) && Number.isFinite(b)
          ? b - a
          : null;

      const signed = n =>
        Number.isFinite(n)
          ? (n > 0 ? '+' : '') + fmt(n)
          : '—';

      const ecu = r =>
        Array.isArray(r.ecu) && r.ecu.length
          ? r.ecu.join(' / ')
          : '—';

      const columns = [
        ['Motor', r => r.engine],
        ['Fabrički KS', r => r.stock_hp],
        ['Stage 1 KS', r => r.stage1_hp],
        ['Δ KS', r => diff(r.stock_hp, r.stage1_hp)],
        ['Fabrički Nm', r => r.stock_nm],
        ['Stage 1 Nm', r => r.stage1_nm],
        ['Δ Nm', r => diff(r.stock_nm, r.stage1_nm)],
        ['ECU', ecu]
      ];

      let sort = tableSort;
      let dir = tableDir;

      const headers = [];

      const controls = el('div', 'gain-mobile-sort');

      const sortLabel = el('label', '', 'Sortiraj po');
      sortLabel.htmlFor = 'gain-mobile-sort';

      const sortSelect = el('select');
      sortSelect.id = 'gain-mobile-sort';

      columns.forEach(([label], i) => {
        sortSelect.add(new Option(label, String(i)));
      });

      const sortDirection = el('button', 'secondary', '↑');

      sortDirection.type = 'button';

      sortDirection.setAttribute(
        'aria-label',
        'Promeni smer sortiranja'
      );

      controls.append(
        sortLabel,
        sortSelect,
        sortDirection
      );

      cardBody.append(controls);

      sortSelect.onchange = () => {
        sort = Number(sortSelect.value);
        dir = 1;

        tableSort = sort;
        tableDir = dir;

        fill();
      };

      sortDirection.onclick = () => {
        dir = -dir;
        tableDir = dir;

        fill();
      };

      function fill() {
        body.replaceChildren();

        const sorted = candidates
          .map((r, i) => ({r, i}))
          .sort((a, b) => {
            const x = columns[sort][1](a.r);
            const y = columns[sort][1](b.r);

            if (x == null) {
              return y == null ? a.i - b.i : 1;
            }

            if (y == null) return -1;

            return dir * (
              typeof x === 'number' && typeof y === 'number'
                ? x - y
                : collator.compare(String(x), String(y))
            ) || a.i - b.i;
          });

        for (const {r, i} of sorted) {
          const tr = el('tr');

          columns.forEach(([label, get], j) => {
            const v = get(r);

            const td = el(
              'td',
              j === 2 || j === 5 ? 'gain-stage-cell' : ''
            );

            td.dataset.label = label;

            if (j === 0) {
              const b = el('button', 'gain-engine-link');

              b.type = 'button';

              b.append(
                el('span', 'gain-engine-name', String(v)),
                el('span', 'gain-engine-chevron', '›')
              );

              b.setAttribute(
                'aria-label',
                'Detalji motora: ' + String(v)
              );

              b.onclick = () => {
                selects[3].value = String(i);
                syncPickers();
                show();
              };

              td.append(b);
            } else {
              td.append(
                el(
                  'span',
                  'gain-cell-value',
                  j === 3 || j === 6
                    ? signed(v)
                    : j === 7
                      ? v
                      : fmt(v)
                )
              );
            }

            tr.append(td);
          });

          body.append(tr);
        }

        sortSelect.value = String(sort);
        sortDirection.textContent = dir === 1 ? '↑' : '↓';

        headers.forEach(({th, b}, i) => {
          th.setAttribute(
            'aria-sort',
            i === sort
              ? dir === 1 ? 'ascending' : 'descending'
              : 'none'
          );

          b.textContent =
            columns[i][0] +
            (i === sort ? dir === 1 ? ' ↑' : ' ↓' : '');
        });
      }

      columns.forEach(([label], i) => {
        const th = el('th');
        const b = el('button', 'gain-sort', label);

        th.scope = 'col';
        b.type = 'button';

        b.onclick = () => {
          dir = sort === i ? -dir : 1;
          sort = i;

          tableSort = sort;
          tableDir = dir;

          fill();
        };

        th.append(b);
        hr.append(th);

        headers.push({th, b});
      });

      head.append(hr);
      table.append(head, body);
      wrap.append(table);
      cardBody.append(wrap);

      fill();
    }

    selects.forEach((s, i) => {
      s.addEventListener(
        'change',
        () => i === 3 ? show() : update(i + 1)
      );
    });


    update(0);
  }

  return {render, unique};
})();

if (typeof module !== 'undefined' && module.exports) {
  module.exports = PerformanceCatalog;
}
