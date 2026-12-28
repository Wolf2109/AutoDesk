const assert=require('node:assert/strict');const adapt=require('../src/js/smart-map-adapter.js');
const m={address:16,dimensions:{OneDimensional:{length:4}},data_type:'UInt16',is_little_endian:true,name:'Test',correction_factor:0.01};
const r=adapt([m],32);assert.equal(r.length,1);assert.equal(r[0].y,1);assert.equal(r[0].factor,.01);assert.equal(adapt([m],20).length,0);assert.equal(adapt([m],32,'16hi').length,0);console.log('smart adapter OK');
