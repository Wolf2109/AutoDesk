const assert=require('node:assert/strict');
const fs=require('node:fs');
const logos=require('../src/js/ecu-brand-logos.js');
const rows=require('../data/vehicles-database.json');
const makers=[...new Set(rows.map(r=>r.ecu_maker))];
for(const maker of makers){const ids=logos.lookup(maker);if(maker==='MELCO'){assert.deepEqual(ids,[]);continue;}assert(ids.length,maker);for(const id of ids)assert(fs.existsSync('ecu-brands/'+id+'.png'));}
assert.deepEqual(logos.lookup('continental / siemens'),[57,31]);
assert.deepEqual(logos.lookup('unknown'),[]);
console.log('ECU logos OK: '+(makers.length-1)+' of '+makers.length+' makers, fallback MELCO');
