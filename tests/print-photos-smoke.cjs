const PowerUnits=(()=>{const c={};require('node:vm').runInNewContext(require('node:fs').readFileSync('src/js/power.js','utf8'),c);return c.PowerUnits;})();
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
(async () => {
  for (const query of ['', '?photos=1', '?photos=0']) {
    let html = '', reads = 0, done;
    const completed = new Promise(resolve => done = resolve);
    const doc = {open(){html=''},write(s){html+=s},close(){if(html.includes('RADNI NALOG'))done()},get body(){return {set textContent(v){throw Error(v)}}}};
    const window = {open:()=>({document:doc})};
    vm.runInNewContext(fs.readFileSync('src/js/print-docs.js','utf8'), {PowerUnits, window, URLSearchParams, fetch:async()=>{throw Error('offline')}, LocalAPI:{call:async url=>url==='/settings'?{workshop_info:'Kontakt: 123'}:{order_number:'RN-1/26', date:'2026-11-30',photos:[{id:1}],description:'Test',status:'done'},photoData:async()=>{reads++;return 'data:image/png;base64,TEST'}}});
    window.AutoDeskPrint.preview('/orders/1/pdf'+query);
    await Promise.race([completed,new Promise((_,reject)=>setTimeout(()=>reject(Error('PDF timeout')),1000))]);
    assert(html.includes('<b>Auto Dijagnostika Lazarević</b>Kontakt: 123'));
    assert.equal(reads,query==='?photos=0'?0:1);
    assert.equal(html.includes('data:image/png;base64,TEST'),query!=='?photos=0');
  }
  console.log('PDF photos: default, explicit inclusion, exclusion OK');
})().catch(e=>{console.error(e);process.exitCode=1});
