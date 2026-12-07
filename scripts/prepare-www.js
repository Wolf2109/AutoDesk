'use strict';
/*
 * Pravi folder www/ za Android aplikaciju iz istih fajlova koje koristi web verzija.
 * Dodatno preuzima Firebase SDK i fontove u www/vendor, da se aplikacija pokreće i bez interneta.
 * (Radi se u GitHub Actions, gde internet postoji.)
 */
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const desktop = process.argv.includes('--desktop');
const out = path.join(root, desktop ? 'desktop/www' : 'www');
const UA = 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36';

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

for (const f of ['index.html', 'manifest.json', 'downloads.html']) {
  fs.copyFileSync(path.join(root, f), path.join(out, f));
}
for (const d of ['src', 'config', 'assets/images', 'assets/icons', 'brands', 'ecu-brands']) {
  fs.cpSync(path.join(root, d), path.join(out, d), { recursive: true });
}
fs.mkdirSync(path.join(out,'docs'),{recursive:true});
fs.copyFileSync(path.join(root,'docs','AutoDesk_Prirucnik.pdf'),path.join(out,'docs','AutoDesk_Prirucnik.pdf'));
// Bundle all catalogs for offline fallback.
fs.writeFileSync(path.join(out,'src/js/update-config.js'), 'globalThis.AUTODESK_REPOSITORY = '+JSON.stringify(process.env.GITHUB_REPOSITORY || '')+';\n');
fs.mkdirSync(path.join(out, 'data'), { recursive: true });
for (const f of ['dtc-database.json', 'ecu_database.json', 'vehicles-database.json', 'vehicles_gain.json']) {
  fs.copyFileSync(path.join(root, 'data', f), path.join(out, 'data', f));
}

async function get(url, headers = {}) {
  const r = await fetch(url, { headers });
  if (!r.ok) throw new Error(url + ' -> ' + r.status);
  return Buffer.from(await r.arrayBuffer());
}

(async () => {
  const indexPath = path.join(out, 'index.html');
  let html = fs.readFileSync(indexPath, 'utf8');
  fs.mkdirSync(path.join(out, 'vendor', 'fonts'), { recursive: true });

  // 1) Firebase SDK lokalno (bez ovoga se aplikacija ne bi pokrenula bez interneta)
  try {
    const urls = [...html.matchAll(/https:\/\/www\.gstatic\.com\/firebasejs\/[\d.]+\/([\w-]+\.js)/g)];
    if (!urls.length) throw new Error('Firebase skripte nisu pronađene u index.html');
    for (const m of urls) {
      fs.writeFileSync(path.join(out, 'vendor', m[1]), await get(m[0]));
      html = html.split(m[0]).join('./vendor/' + m[1]);
    }
    console.log('Firebase SDK preuzet:', urls.map(m => m[1]).join(', '));
  } catch (e) {
    if (desktop) throw e;
    console.log('::warning::Firebase SDK nije preuzet lokalno; aplikacija će pri pokretanju zahtevati internet. ' + e.message);
  }

  // 2) Google fontovi lokalno
  try {
    const link = html.match(/https:\/\/fonts\.googleapis\.com\/css2\?[^"']+/);
    if (!link) throw new Error('Link ka fontovima nije pronađen');
    let css = (await get(link[0].replace(/&amp;/g, '&'), { 'User-Agent': UA })).toString('utf8');
    let i = 0;
    for (const m of [...css.matchAll(/url\((https:\/\/fonts\.gstatic\.com[^)]+)\)/g)]) {
      if (!css.includes(m[1])) continue;
      const name = 'f' + i++ + '.woff2';
      fs.writeFileSync(path.join(out, 'vendor', 'fonts', name), await get(m[1]));
      css = css.split(m[1]).join('./fonts/' + name);
    }
    fs.writeFileSync(path.join(out, 'vendor', 'fonts.css'), css);
    html = html
      .replace(/<noscript>\s*<link[^>]*fonts\.googleapis[^>]*>\s*<\/noscript>/g, '')
      .replace(/<link\b[^>]*rel="stylesheet"[^>]*href="https:\/\/fonts\.googleapis\.com[^"]*"[^>]*>/g, '<link rel="stylesheet" href="./vendor/fonts.css">')
      .replace(/<link rel="preconnect"[^>]*>\s*/g, '');
    if (!html.includes('href="./vendor/fonts.css"') || !i || !css.includes('Barlow Condensed') || !css.includes('Public Sans')) {
      throw new Error('Originalni fontovi nisu kompletno povezani');
    }
    console.log('Fontovi preuzeti:', i);
  } catch (e) {
    throw new Error('Build zaustavljen: originalni fontovi nisu dostupni. ' + e.message);
  }

  // 3) jsQR lokalno: QR skener radi i bez interneta (src/js/fuel-qr.js prvo traži ./vendor/jsQR.js)
  try {
    fs.writeFileSync(path.join(out, 'vendor', 'jsQR.js'), await get('https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js'));
    console.log('jsQR preuzet.');
  } catch (e) {
    console.log('::warning::jsQR nije preuzet lokalno; QR skener će pri prvom očitavanju zahtevati internet. ' + e.message);
  }

  try { fs.writeFileSync(path.join(out, 'vendor', 'zbar.mjs'), await get('https://cdn.jsdelivr.net/npm/@undecaf/zbar-wasm@0.11.0/dist/inlined/index.mjs')); } catch(e) { console.warn('ZBar: '+e.message); }
  if (desktop) {
    // Additional desktop QR decoder, bundled for offline photo scanning.
    fs.writeFileSync(path.join(out, 'vendor', 'zxing.js'), await get('https://cdn.jsdelivr.net/npm/@zxing/library@0.21.3/umd/index.min.js'));
    // Desktop files are bundled; service worker is not needed.
    const appPath = path.join(out, 'src/js/app.js');
    fs.writeFileSync(appPath, fs.readFileSync(appPath, 'utf8').replace("if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});", ''));
  }
  fs.writeFileSync(indexPath, html);
  const downloadsPath=path.join(out,'downloads.html');
  fs.writeFileSync(downloadsPath,fs.readFileSync(downloadsPath,'utf8').replace(/<link rel="stylesheet" href="https:\/\/fonts\.googleapis\.com[^"]*">/g,'<link rel="stylesheet" href="./vendor/fonts.css">')); 
  console.log('www/ spreman.');
})().catch(e => { console.error(e); process.exit(1); });
