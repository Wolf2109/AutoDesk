'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ctx = {};
vm.runInNewContext(fs.readFileSync('src/js/power.js', 'utf8'), ctx);
const P = ctx.PowerUnits;
// Prikaz: uvek HP (kW), bez oznake je KS.
assert.equal(P.format('150'), '150 HP (110 kW)');
assert.equal(P.format('150 KS'), '150 HP (110 kW)');
assert.equal(P.format('110 kW'), '150 HP (110 kW)');
assert.equal(P.format('110kW (150KS)'), '150 HP (110 kW)');
assert.equal(P.format('Turbo'), 'Turbo');
assert.equal(P.format(''), '');
// Čuvanje: jedinica iz forme.
assert.equal(P.pack({ power: '110', power_unit: 'kw' }, 'power').power, '110 kW');
assert.equal(P.pack({ nv_power: '150,5', nv_power_unit: 'hp' }, 'nv_power').nv_power, '150.5 HP');
assert.deepEqual({ ...P.pack({ power: '', power_unit: 'hp' }, 'power') }, { power: '' });
assert.deepEqual({ ...P.pack({ power: 'Turbo' }, 'power') }, { power: 'Turbo' });
// Polje: HP je podrazumevano, kW se prepoznaje iz starog unosa.
assert.match(P.fieldHtml('Snaga', 'power', ''), /value="hp" checked/);
assert.match(P.fieldHtml('Snaga', 'power', '110 kW'), /value="110"[\s\S]*value="kw" checked/);
assert.match(P.fieldHtml('Snaga', 'power', 'Turbo'), /type="text" value="Turbo"/);
console.log('Power units (HP/kW) OK');
