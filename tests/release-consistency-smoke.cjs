'use strict';
// Provera doslednosti izdanja: verzije, Service Worker keš i reference iz index.html.
const fs = require('node:fs');
const assert = require('node:assert/strict');
const read = p => fs.readFileSync(p, 'utf8');

const version = JSON.parse(read('package.json')).version;
assert.equal(JSON.parse(read('desktop/package.json')).version, version, 'desktop/package.json verzija');
assert.match(read('index.html'), /id="appVersion"[^>]*\bhidden\b[^>]*><\/span>/, 'web verzija mora biti skrivena');
assert.match(read('src/js/updates.js'), /shortVersion\(info.version\)/);
assert.match(read('desktop/update-preload.cjs'), /shortVersion\(version\)/);
assert.ok(!read('.github/workflows/build-windows.yml').includes('3.1.${GITHUB_RUN_NUMBER}'));
assert.ok(!/versionName \\"3\.\d+\.\d+\\"/.test(read('scripts/patch-android.sh')), 'versionName ne sme biti ručno upisan u patch-android.sh');

const sw = read('sw.js');
const files = eval(sw.match(/const FILES = (\[[\s\S]*?\]);/)[1]);
const exists = f => fs.existsSync(f.split('?')[0] === './' ? 'index.html' : f.split('?')[0]);
const missing = files.filter(f => !exists(f));
assert.deepEqual(missing, [], 'Service Worker predkešira fajlove koji ne postoje (addAll bi pao): ' + missing.join(', '));
assert.match(sw, new RegExp(`CACHE = 'autodesk-ui-v${version.replace(/\./g, '')}`), 'naziv keša mora pratiti verziju');

const html = read('index.html');
const refs = [...html.matchAll(/(?:src|href)="(\.\/[^"]+)"/g)].map(m => m[1]);
const absent = refs.filter(r => !exists(r));
assert.deepEqual(absent, [], 'index.html upućuje na nepostojeće fajlove: ' + absent.join(', '));

// Isti ?v= parametar u index.html i u Service Worker listi (inače se isti fajl kešira dvaput).
for (const r of refs.filter(r => /\?v=\d+/.test(r) && /^\.\/src\//.test(r))) {
  assert.ok(files.includes(r), `Service Worker nema ${r} sa istim ?v= parametrom`);
}
assert.match(html, /id="modal"[\s\S]*?role="dialog"/, 'glavni modal mora imati role="dialog"');
console.log(`Release consistency OK: v${version}, ${files.length} predkeširanih fajlova, ${refs.length} referenci`);
