const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const {webcrypto} = require('node:crypto');
let stored, remote = null, version = 0, writes = 0, clientMode = false;
const db = {transaction(){return {objectStore(){return {get(){const r={};queueMicrotask(()=>{r.result=structuredClone(stored);r.onsuccess()});return r},put(v){stored=structuredClone(v)}}},set oncomplete(fn){queueMicrotask(fn)}}}};
const indexedDB = {open(){const r={};queueMicrotask(()=>{r.result=db;r.onsuccess()});return r}};
const CloudSync = {ready:true,getMeta:async()=>remote?{version}:null,loadState:async()=>({meta:{version},state:structuredClone(remote)}),saveState:async(s,v)=>{assert.equal(v,version);remote=structuredClone(s);writes++;return ++version},primeCache(){}};
const navigator={onLine:true};
function boot(){const c=vm.createContext({window:{CloudSync},CloudSync,localStorage:{getItem:()=>clientMode?'1':'0'},navigator,indexedDB,structuredClone,crypto:webcrypto,URL,FormData,Blob,console,Date,Math,Set,Map});vm.runInContext(fs.readFileSync('src/js/local-api.js','utf8')+'\nthis.api=LocalAPI;',c);return c.api;}
(async()=>{
 const year=String(new Date().getFullYear()), yy=year.slice(-2);
 remote={clients:[{id:1,name:'A'}],vehicles:[{id:2,client_id:1,make:'Test'}],services:[],orders:[{id:3,client_id:1,vehicle_id:2,date:year+'-01-01',order_number:'RN-000066'}],photos:[],settings:{currency:'RSD'},seq:68,ids:{}};
 version=1; const api=boot();
 const call=(path,method,body)=>api.call(path,{method,body:JSON.stringify(body)});
 assert.equal((await api.call('/settings')).next_order_number,67);
 assert.equal((await api.call('/orders/3')).order_number,'RN-66/'+yy);
 await call('/settings','PUT',{next_order_number:67,order_year:year});
 const body={client_id:1,vehicle_id:2,date:year+'-02-01',description:'Test'};
 const a=await call('/orders','POST',body); assert.equal(a.order_number,'RN-67/'+yy);
 const b=await call('/orders','POST',body); assert.equal(b.order_number,'RN-68/'+yy);
 await api.call('/orders/'+b.id,{method:'DELETE'});
 await assert.rejects(call('/settings','PUT',{next_order_number:67,order_year:year}),/veći/);
 await call('/settings','PUT',{next_order_number:68,order_year:year});
 assert.equal((await call('/orders','POST',body)).order_number,'RN-68/'+yy);
 const nextYear=String(Number(year)+1);
 assert.equal((await call('/orders','POST',{...body,date:nextYear+'-01-01'})).order_number,'RN-1/'+nextYear.slice(-2));
 navigator.onLine=false;
 assert.match((await call('/orders','POST',body)).order_number,new RegExp('^RN-69/'+yy+'-'));
 const draft=await call('/orders','POST',{...body,description:''});
 assert.equal(draft.status,'received');
 for(const status of ['received','in_progress','waiting']) assert.equal((await call('/orders/'+draft.id,'PUT',{...body,status,description:''})).status,status);
 for(const status of ['done','delivered']) {
   await assert.rejects(call('/orders/'+draft.id,'PUT',{...body,status,description:''}),/opis izvršenog/);
   await assert.rejects(call('/orders/'+draft.id+'/status','PATCH',{status}),/opis izvršenog/);
 }
 await assert.rejects(call('/orders/finish-all','POST',{}),/nemaju opis/);
 clientMode=true;
 for(const [path,method] of [['/orders','POST'],['/orders/'+draft.id,'PUT'],['/orders/'+draft.id,'DELETE'],['/orders/'+draft.id+'/status','PATCH'],['/orders/finish-all','POST'],['/photos/1','DELETE']]) await assert.rejects(call(path,method,body),/samo za pregled/);
 assert.equal((await api.call('/orders/'+draft.id)).status,'waiting');
 clientMode=false;
 assert.equal((await call('/orders/'+draft.id,'PUT',{...body,status:'done'})).status,'done');
 assert.equal((await call('/orders/'+draft.id+'/status','PATCH',{status:'delivered'})).status,'done');
 assert.equal((await api.call('/orders/'+draft.id)).status,'done');
 assert((await api.call('/orders?status=done')).some(o=>o.id===draft.id));
 console.log('Yearly orders and draft/read-only smoke OK');
})().catch(e=>{console.error(e);process.exitCode=1});
