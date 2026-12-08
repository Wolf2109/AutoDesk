const assert=require('node:assert/strict');
const label=require('../src/js/ecu-label');
const search=require('../src/js/ecu-search');
const rows=search.index(require('../data/ecu_database.json'));
assert.equal(label.choose(['serial','0 281 010 001'],rows),'0281010001');
assert.equal(label.choose(['0261201234'],rows),'0261201234');
assert.equal(label.choose(['46472184'],rows),'46472184');
assert.equal(label.choose(['random serial'],rows),'');
assert.equal(label.bosch('028101000123'),'');
console.log('ECU label smoke OK');
assert.equal(label.choose(['AB123'],[{catalog:'',bosch:'AB123'}]),'AB123');
assert.equal(label.choose([''],[{catalog:'',bosch:''}]),'');
const image={data:new Uint8ClampedArray([80,80,80,255,180,180,180,255])};
assert.deepEqual([...label.enhance(image,1).data],[0,0,0,255,255,255,255,255]);
const inverted={data:new Uint8ClampedArray([80,80,80,255,180,180,180,255])};
assert.deepEqual([...label.enhance(inverted,2).data],[255,255,255,255,0,0,0,255]);

assert.equal(label.choose(['A6111532379E000'],rows),'A6111532379');
assert.equal(label.choose(['06J906021B  1'],rows),'06J906021B');
