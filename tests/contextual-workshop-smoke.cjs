const assert=require('node:assert/strict');
const w=require('../src/js/workshop.js');
const b={pitIntakeEnabled:'1',pitIntake_arrival:'2026-11-30T12:00',pitIntake_fuel:'1/2',pitIntake_condition:'Bez oštećenja',mileage:'12345',make:'Test'};
assert.deepEqual(w.extractIntake(b),{arrival:'2026-11-30T12:00',fuel:'1/2',condition:'Bez oštećenja',mileage:'12345'});
assert.deepEqual(b,{mileage:'12345',make:'Test'});
const off={pitIntake_fuel:'1/2',pitIntake_arrival:'2026-11-30T12:00',make:'Test'};
assert.equal(w.extractIntake(off),null);assert.deepEqual(off,{make:'Test'});
assert.throws(()=>w.extractIntake({pitIntakeEnabled:'1'}),/datum/);
console.log('Contextual intake: optional, separated from original API payload');
