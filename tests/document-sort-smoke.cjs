const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const src=fs.readFileSync('src/js/local-api.js','utf8');
const compare=vm.runInNewContext(src.slice(0,src.indexOf('const LocalAPI'))+'\ncompareDocumentNumbers');
for(const field of ['order_number','number']){
 const prefix=field==='number'?'PN':'RN';
 const nums=['83/2026','1/2027','2/27','10/2027','82/26','3/2027-offline'];
 const rows=nums.map(n=>({[field]:prefix+'-'+n,date:'2026-01-01'}));
 assert.deepEqual(rows.sort(compare).map(r=>r[field]),['10/2027','3/2027-offline','2/27','1/2027','83/2026','82/26'].map(n=>prefix+'-'+n));
}
assert(compare({number:'PN-ABC',date:'2027-01-01'},{number:'PN-83/2026',date:'2026-12-31'})<0);
assert(compare({number:'PN-1/2026',date:'2026-01-01'},{number:'PN-370D85C8',date:'2026-12-31'})<0);
console.log('Document year and sequence sorting OK');
