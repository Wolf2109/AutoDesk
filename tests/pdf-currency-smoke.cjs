const PowerUnits=(()=>{const c={};require('node:vm').runInNewContext(require('node:fs').readFileSync('src/js/power.js','utf8'),c);return c.PowerUnits;})();
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
(async()=>{for(const q of ['?currency=EUR','?currency=RSD']){
let html='',done;const completed=new Promise(r=>done=r);const doc={open(){html=''},write(s){html+=s},close(){if(html.includes('RADNI NALOG'))done()},get body(){return {set textContent(v){throw Error(v)}}}};
const window={open:()=>({document:doc}),DTC:{load:async()=>({}),lookup:(_,m,c)=>({description:c==='P0300'?'Random/Multiple Cylinder Misfire Detected':'Unknown test description'})}};
vm.runInNewContext(fs.readFileSync('src/js/print-docs.js','utf8'),{PowerUnits,window,URLSearchParams,fetch:async()=>{throw Error('offline')},LocalAPI:{call:async url=>url==='/settings'?{currency:'EUR'}:{charged_amount:12550,order_number:'RN-1/26',date:'2026-11-30',photos:[],description:'Test',status:'done',dtc_codes:'P0300, P1234',dtc_details:'P0300 — Random/Multiple Cylinder Misfire Detected\nRučna napomena'},photoData:async()=>''}});
window.AutoDeskPrint.preview('/orders/1/pdf'+q);await Promise.race([completed,new Promise((_,r)=>setTimeout(()=>r(Error('timeout')),1000))]);assert(html.includes(q.includes('RSD')?'15.060,00 RSD':'125,50 EUR'));
}console.log('PDF currency conversion OK');})().catch(e=>{console.error(e);process.exitCode=1});
