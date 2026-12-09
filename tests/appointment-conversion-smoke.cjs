'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
(async()=>{
 const local=new Map();let remote={schema:1,appointments:[{id:'a'},{id:'b'}],quotes:[],extras:{},events:[],templates:[],favorites:[],archived:[]};let fail=false;
 const ctx={module:{exports:{}},pitClientModeOn:()=>false,navigator:{onLine:false},localStorage:{getItem:k=>local.get(k),setItem:(k,v)=>local.set(k,v)},CloudSync:{currentUser:()=>({uid:'u'}),hasPhotoToken:async()=>true,workshopRead:async()=>({sha:'x',data:structuredClone(remote)}),workshopWrite:async({data})=>{if(fail)throw Error('offline');remote=structuredClone(data);return {sha:'y',data:structuredClone(data)};}},setTimeout:()=>0,clearTimeout:()=>{},toast:()=>{}};
 vm.runInNewContext(fs.readFileSync('src/js/workshop.js','utf8'),ctx);const w=ctx.module.exports;
 w.record(12,'received','created','','a');fail=true;await assert.rejects(w.syncEvents());assert.equal(remote.appointments.length,2);assert.equal(w.cached().appointments.map(a=>a.id).join(','),'b');
 fail=false;await w.syncEvents();assert.equal(remote.appointments.map(a=>a.id).join(','),'b');assert.equal(remote.events[0].orderId,'12');assert.equal(remote.events[0].appointmentId,'a');await w.syncEvents();assert.equal(remote.events.length,1);
 console.log('Appointment conversion: immediate local removal, retry, persistent deletion, unrelated appointment preserved OK');
})().catch(e=>{console.error(e);process.exitCode=1});
