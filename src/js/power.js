'use strict';
/* Snaga motora: unos u HP (KS) ili kW, prikaz uvek kao „HP (kW)“.
 * Čuva se kao običan tekst ("150 HP" ili "110 kW"), pa se model podataka ne menja,
 * a stari unosi ("110", "110 kW", "150 KS") se automatski prepoznaju. */
(() => {
  const HP_PER_KW = 1.35962;
  const toNum = s => Number(String(s).replace(',', '.'));
  const nice = n => String(Math.round(n * 10) / 10);
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function parse(text) {
    const t = String(text ?? '').trim();
    if (!t) return null;
    const hpM = /(\d+(?:[.,]\d+)?)\s*(?:ks|hp|ps|bhp)\b/i.exec(t);
    const kwM = /(\d+(?:[.,]\d+)?)\s*kw\b/i.exec(t);
    let hp = hpM ? toNum(hpM[1]) : null, kw = kwM ? toNum(kwM[1]) : null;
    if (hp === null && kw === null) {
      if (!/^\d+(?:[.,]\d+)?$/.test(t)) return null; // slobodan tekst: ostaje kakav jeste
      hp = toNum(t); // bez oznake podrazumeva se KS
    }
    const unit = hp !== null ? 'hp' : 'kw';
    const value = unit === 'hp' ? hp : kw;
    if (hp === null) hp = Math.round(kw * HP_PER_KW);
    if (kw === null) kw = Math.round(hp / HP_PER_KW);
    return { hp, kw, unit, value };
  }

  /** „150 HP (110 kW)“; tekst koji se ne može prepoznati vraća se nepromenjen. */
  function format(text) {
    const p = parse(text);
    return p ? nice(p.hp) + ' HP (' + nice(p.kw) + ' kW)' : String(text ?? '').trim();
  }

  /** Polje za unos: broj + izbor HP / kW (podrazumevano HP). Nepoznat stari tekst ostaje obično tekstualno polje. */
  function fieldHtml(label, name, value) {
    const raw = String(value ?? '').trim(), p = parse(raw);
    if (raw && !p) {
      return `<div class="field"><label for="f_${name}">${label}</label><input id="f_${name}" name="${name}" type="text" value="${esc(raw)}"></div>`;
    }
    const unit = p ? p.unit : 'hp';
    const radio = (u, text) => `<label><input type="radio" name="${name}_unit" value="${u}"${unit === u ? ' checked' : ''}><span>${text}</span></label>`;
    return `<div class="field ad-power-field"><label for="f_${name}">${label}</label><div class="ad-power">` +
      `<input id="f_${name}" name="${name}" type="number" inputmode="decimal" min="0" step="any" placeholder="Unesite vrednost" value="${p ? esc(nice(p.value)) : ''}">` +
      `<div class="ad-power-unit" role="radiogroup" aria-label="Jedinica snage">${radio('hp', 'HP')}${radio('kw', 'kW')}</div></div></div>`;
  }

  /** Iz podataka forme (broj + jedinica) pravi tekst za čuvanje: „150 HP“ / „110 kW“. */
  function pack(body, name) {
    const unitKey = name + '_unit';
    if (!(unitKey in body)) return body;
    const n = String(body[name] ?? '').trim().replace(',', '.');
    body[name] = n ? n + ' ' + (body[unitKey] === 'kw' ? 'kW' : 'HP') : '';
    delete body[unitKey];
    return body;
  }

  globalThis.PowerUnits = { parse, format, fieldHtml, pack };
})();
