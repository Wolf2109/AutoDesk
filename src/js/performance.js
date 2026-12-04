
'use strict';

const PerformanceCatalog = (() => {
  let pending;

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

  const load = () => pending ||= fetch('./data/vehicles_gain.json')
    .then(r => {
      if (!r.ok) throw Error('HTTP ' + r.status);
      return r.json();
    })
    .then(rows => {
      if (!Array.isArray(rows) || !rows.length)
        throw Error('Neispravna baza');
      return rows;
    })
    .catch(e => {
      pending = null;
      throw e;
    });

  function metric(title, stock, stage, unit) {
    const box = el('section', 'gain-metric');
    box.append(el('h3', '', title));

    const values = el('div', 'gain-values');

    for (const [label, value] of [
      ['Fabrički', stock],
      ['Stage 1 (procena)', stage]
    ]) {
      const col = el('div');

      col.append(
        el('small', 'subtle', label),
        el('strong', '', Number.isFinite(value)
          ? `${fmt(value)} ${unit}`
          : '—')
      );

      values.append(col);
    }

    box.append(values);

    if (
      Number.isFinite(stock) &&
      Number.isFinite(stage) &&
      stock > 0 &&
      stage >= 0
    ) {
      const diff = stage - stock;
      const signed = n => (n > 0 ? '+' : '') + fmt(n);

      box.append(
        el(
          'p',
          diff >= 0 ? 'gain-delta' : 'gain-delta negativeText',
          `${signed(diff)} ${unit} · ${signed(diff / stock * 100)}%`
        )
      );

      const max = Math.max(stock, stage, 1);

      for (const [label, value, cls] of [
        ['Fabrički', stock, 'stock'],
        ['Stage 1', stage, 'stage']
      ]) {
        const row = el('div', 'gain-bar-row');
        const bar = el('div', 'gain-track');
        const fill = el('div', 'gain-fill ' + cls);

        fill.style.width = `${Math.max(0, value / max * 100)}%`;

        bar.append(fill);

        row.append(
          el('small', 'subtle', label),
          bar,
          el('small', '', fmt(value))
        );

        box.append(row);
      }
    }

    return box;
  }

  async function render() {
    const host = el('section', 'panel gain-host');

    const info = el(
      'p',
      'subtle',
      'Učitavanje lokalnog kataloga…'
    );

    host.append(
      el('h3', '', 'Katalog performansi'),
      info
    );

    document.querySelector('#content').replaceChildren(host);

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

    const fields = el('div', 'gain-fields');
    const result = el('div', 'gain-result');

    result.setAttribute('aria-live', 'polite');

    const selects = ['Marka', 'Model', 'Generacija', 'Motor']
      .map((label, i) => {
        const field = el('div', 'field');
        const select = el('select');

        select.id = 'gain-select-' + i;

        const lab = el('label', '', label);
        lab.htmlFor = select.id;

        field.append(lab, select);
        fields.append(field);

        return select;
      });

    const reset = el('button', 'secondary', 'Poništi izbor');

    reset.type = 'button';

    host.append(fields, reset, result);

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

      show();
    }

    function show() {
      result.replaceChildren();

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
        show();

        result.querySelector('.gain-engine-link')?.focus();
      };

      result.append(back);

      result.append(
        el(
          'h2',
          '',
          `${r.brand} ${r.model} — ${r.engine}`
        ),
        el('p', 'subtle', r.generation)
      );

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

      result.append(ecu);

      const metrics = el('div', 'gain-metrics');

      metrics.append(
        metric('Snaga', r.stock_hp, r.stage1_hp, 'KS'),
        metric('Obrtni moment', r.stock_nm, r.stage1_nm, 'Nm')
      );

      result.append(metrics);
    }

    function showAll() {
      if (!candidates.length) return;

      result.append(
        el(
          'h2',
          '',
          `${candidates[0].brand} ${candidates[0].model} — Svi motori`
        ),
        el(
          'p',
          'subtle',
          `${candidates[0].generation} · ` +
          `${candidates.length} ${motorLabel(candidates.length)} · ` +
          `Stage 1 (procena)`
        )
      );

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

      result.append(controls);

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
      result.append(wrap);

      fill();
    }

    selects.forEach((s, i) => {
      s.addEventListener(
        'change',
        () => i === 3 ? show() : update(i + 1)
      );
    });

    reset.onclick = () => update(0);

    update(0);
  }

  return {render, unique};
})();

if (typeof module !== 'undefined' && module.exports) {
  module.exports = PerformanceCatalog;
}
