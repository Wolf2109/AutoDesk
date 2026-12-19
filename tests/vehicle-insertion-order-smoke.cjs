'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const app = fs.readFileSync('src/js/app.js', 'utf8');
const cache = fs.readFileSync('src/js/private-cache.js', 'utf8');
const personal = fs.readFileSync('src/js/private-vehicles.js', 'utf8');
const start = app.indexOf('function sortVehiclesByInsertion(');
const end = app.indexOf('\n\nasync function loadBase()', start);
assert.ok(start >= 0 && end > start, 'workshop vehicle sorter exists');
const vm = require('node:vm');
const context = vm.createContext({});
vm.runInContext(app.slice(start, end) + '; globalThis.sortVehiclesByInsertion = sortVehiclesByInsertion;', context);
const result = Array.from(context.sortVehiclesByInsertion([
  {id: 18, make:'C'}, {id: 3, make:'A'}, {id: 11, make:'B'}
]));
assert.deepEqual(result.map(x => x.id), [3, 11, 18]);
// Nasumični ID-evi: odlučuje datum dodavanja, pa mesto u evidenciji.
const byDate = Array.from(context.sortVehiclesByInsertion([
  {id: 5, added_at: '2026-12-18T10:00:00Z'}, {id: 900, added_at: '2026-01-02'}, {id: 40, added_at: ''}, {id: 7, added_at: '2026-12-01', _pos: 1}
]));
assert.deepEqual(byDate.map(x => x.id), [40, 900, 7, 5]);
assert.match(cache, /const strip = d => \(\{ id: d\.id, \.\.\.d\.data\(\) \}\)/, 'cache keeps creation timestamp from Firestore');
assert.match(personal, /pv\.vehicles = c\.vehicles\.slice\(\)\.sort\(vehicleInsertionOrder\)/, 'personal vehicles use insertion ordering');
assert.match(personal, /created: Date\.now\(\)/, 'new personal vehicles receive a stable creation timestamp');
console.log('Workshop and personal vehicle insertion ordering OK');
