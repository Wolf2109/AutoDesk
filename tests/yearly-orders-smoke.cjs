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
 const a=await call('/orders','POST',body); assert.equal(a.order_number,'RN-67/'+year);
 const ecu={ecu_make:' Bosch ',ecu_model:'EDC17C64',ecu_hw:'HW1',ecu_sw:'SW1',ecu_notes:'Test'};
 await call('/orders/'+a.id,'PUT',{...body,...ecu});
 assert.equal((await api.call('/orders/'+a.id)).ecu_make,'Bosch');
 await call('/orders/'+a.id,'PUT',body);
 assert.equal((await api.call('/orders/'+a.id)).ecu_model,'EDC17C64');
 assert.equal((await api.call('/orders')).find(o=>o.id===a.id).ecu_hw,'HW1');
 const b=await call('/orders','POST',body); assert.equal(b.order_number,'RN-68/'+year);
 await api.call('/orders/'+b.id,{method:'DELETE'});
 await assert.rejects(call('/settings','PUT',{next_order_number:67,order_year:year}),/veći/);
 await call('/settings','PUT',{next_order_number:68,order_year:year});
 assert.equal((await call('/orders','POST',body)).order_number,'RN-68/'+year);
 const nextYear=String(Number(year)+1);
 assert.equal((await call('/orders','POST',{...body,date:nextYear+'-01-01'})).order_number,'RN-1/'+nextYear);
 navigator.onLine=false;
 assert.match((await call('/orders','POST',body)).order_number,new RegExp('^RN-69/'+year+'-'));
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
 const savedHistory=(await api.call('/orders/'+draft.id)).statusHistory;
 assert.deepEqual(Array.from(savedHistory,e=>e.status),['received','in_progress','waiting','done']);
 assert.equal(savedHistory[1].previous,'received');
 assert.ok(savedHistory.every(e=>Number.isFinite(Date.parse(e.at))));
 assert.equal((await boot().call('/orders/'+draft.id)).statusHistory.length,4);

 assert((await api.call('/orders?status=done')).some(o=>o.id===draft.id));
 // Vozila: novo vozilo dobija created_at, a lista nosi added_at/_pos za redosled dodavanja.
 clientMode=false; navigator.onLine=true;
 const veh=await call('/vehicles','POST',{client_id:1,make:'BMW',model:'320d'});
 assert.ok(veh.created_at,'novo vozilo mora imati created_at');
 const vlist=await api.call('/vehicles');
 const bmw=vlist.find(v=>v.id===veh.id), old=vlist.find(v=>v.id===2);
 assert.equal(bmw.added_at,veh.created_at);
 assert.equal(old.added_at,year+'-01-01','staro vozilo: procena iz prvog naloga');
 assert.ok(bmw.added_at>old.added_at);
 assert.equal((await call('/vehicles/'+veh.id,'PUT',{client_id:1,make:'BMW',model:'320d xDrive'})).created_at,veh.created_at,'izmena ne menja created_at');
 console.log('Yearly orders and draft/read-only smoke OK');
})().catch(e=>{console.error(e);process.exitCode=1});
