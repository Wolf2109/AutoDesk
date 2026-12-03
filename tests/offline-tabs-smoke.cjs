const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const {webcrypto} = require('node:crypto');
let stored, remote = null, version = 0, writes = 0;
const db = {transaction(){return {objectStore(){return {get(){const r={};queueMicrotask(()=>{r.result=structuredClone(stored);r.onsuccess()});return r},put(v){stored=structuredClone(v)}}},set oncomplete(fn){queueMicrotask(fn)}}}};
const indexedDB = {open(){const r={};queueMicrotask(()=>{r.result=db;r.onsuccess()});return r}};
const CloudSync = {ready:true,getMeta:async()=>remote?{version}:null,loadState:async()=>({meta:{version},state:structuredClone(remote)}),saveState:async(s,v)=>{assert.equal(v,version);remote=structuredClone(s);writes++;return ++version},primeCache(){}};
const navigator={onLine:true};
function boot(){const c=vm.createContext({window:{CloudSync},CloudSync,navigator,indexedDB,structuredClone,crypto:webcrypto,URL,FormData,Blob,console,Date,Math,Set,Map});vm.runInContext(fs.readFileSync('src/js/local-api.js','utf8')+'\nthis.api=LocalAPI;',c);return c.api;}
// Two browser tabs share the same IndexedDB and a Web Lock.
let tail=Promise.resolve(); navigator.locks={request(name,fn){const run=tail.then(fn,fn);tail=run.catch(()=>{});return run;}};
(async()=>{
 const a=boot(),b=boot();await a.call('/settings');await b.call('/settings');
 navigator.onLine=false;
 const post=(api,name)=>api.call('/clients',{method:'POST',body:JSON.stringify({name})});
 await Promise.all([post(a,'A'),post(b,'B')]);
 assert.deepEqual((await a.call('/clients')).map(x=>x.name).sort(),['A','B']);
 navigator.onLine=true;await Promise.all([a.refresh(),b.refresh()]);
 assert.equal(remote.clients.length,2);assert.equal(a.status().pending,false);assert.equal(b.status().pending,false);
 console.log('Cross-tab offline smoke OK: concurrent local writes preserved, one synchronized state');
})().catch(e=>{console.error(e);process.exitCode=1});
