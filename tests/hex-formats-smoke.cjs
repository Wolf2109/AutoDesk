const fs=require('fs'),vm=require('vm'),assert=require('assert');
const src=fs.readFileSync('src/js/hex-editor.js','utf8').replace('  let page = null;','  globalThis.codec={parseValues,numeric,rawRead};\n  let page = null;');
const c={};vm.createContext(c);vm.runInContext(src,c);const {parseValues:p,numeric:n,rawRead:r}=c.codec;
for(const e of ['lo','hi'])for(const [type,v] of [['uint',4294967295],['signed',-2147483648],['signed',2147483647],['float',-1.25],['float',0.125]]){const b=p(String(v),'dec',4,e,type);assert.equal(n(b,0,4,e,type),v);}
assert.deepEqual(Array.from(p('3F800000','hex',4,'lo','float')),[0,0,128,63]);assert.equal(p('4294967296','dec',4,'lo'),null);assert.equal(p('1e99','dec',4,'lo','float'),null);assert.equal(p('-2147483649','dec',4,'lo','signed'),null);assert.equal(r(p('FFFFFFFF','hex',4,'hi'),0,4,'hi'),4294967295);assert.deepEqual(Array.from(p('1234','hex',2,'lo')),[52,18]);console.log('HEX codec tests passed');

for(const e of ['lo','hi'])for(const v of [-32768,-1,0,32767])assert.equal(n(p(String(v),'dec',2,e,'signed16'),0,2,e,'signed16'),v);assert.equal(p('32768','dec',2,'lo','signed16'),null);
