'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const app = fs.readFileSync('src/js/app.js','utf8');
const helper = app.slice(app.indexOf('function orderVehicleOptions('),app.indexOf('function orderForm('));
const state={clients:[{id:10,name:'Prvi'},{id:20,name:'Drugi'}],vehicles:[
  {id:1,client_id:10,make:'Audi',model:'A4',registration:'BG 111-AA',vin:'WAU0001',year:2018,engine:'2.0 TDI'},
  {id:2,client_id:10,make:'Audi',model:'A4',registration:'BG 222-AA',vin:'WAU0002',year:2018,engine:'2.0 TDI'},
  {id:3,client_id:10,make:'Audi',model:'A4',vin:'WAU0003'},
  {id:4,client_id:10,make:'Audi',model:'A4'},
  {id:5,client_id:10,make:'Audi',model:'A4'},
  {id:6,client_id:20,make:'Audi',model:'A4',registration:'NS 111-AA'}
]};
const context=vm.createContext({state,PowerUnits:(()=>{const c={};vm.runInNewContext(fs.readFileSync('src/js/power.js','utf8'),c);return c.PowerUnits;})()});
vm.runInContext(helper,context);
const options=(...args)=>Array.from(context.orderVehicleOptions(...args));
assert.equal(options(10).length,5);
assert.deepEqual(options(10).map(v=>v.id),[5,4,3,2,1]);
assert.equal(options('10')[4].label,'BG 111-AA · Audi A4 · 2.0 TDI');
assert.notEqual(options(10)[0].label,options(10)[1].label);
assert.match(options(10)[2].label,/^VIN WAU0003/);
assert.match(options(10)[1].label,/#4/);
assert.match(options(10)[0].label,/#5/);
assert.equal(options(10,'bg222aa')[0].id,2);
assert.equal(options(10,'wau0003')[0].id,3);
assert.equal(options(10,'audi 2.0').length,2);
assert.equal(options('20').length,1);
assert.match(options('')[0].label,/Drugi/);
assert.equal(options('__new__').length,0);

// Minimal DOM doubles exercise the real picker event handlers without a browser.
const doc={activeElement:null};
class Element {
  constructor(tag){this.tagName=tag;this.children=[];this.attrs={};this.className='';this.value='';this.hidden=false;this.style={setProperty(){}};this.classes=new Set();this.classList={add:x=>this.classes.add(x),remove:x=>this.classes.delete(x),contains:x=>this.classes.has(x),toggle:(x,b)=>b?this.classes.add(x):this.classes.delete(x)};}
  append(...nodes){this.children.push(...nodes);}
  replaceChildren(...nodes){this.children=nodes;}
  setAttribute(k,v){this.attrs[k]=v;}
  removeAttribute(k){delete this.attrs[k];}
  querySelectorAll(){return [];}
  getBoundingClientRect(){return {top:50,bottom:100};}
  addEventListener(){}
  contains(n){return this===n||this.children.some(c=>c.contains(n));}
  focus(){doc.activeElement=this;this.onfocus?.();}
  blur(){if(doc.activeElement===this)doc.activeElement=null;}
  select(){this.selectedText=true;}
  scrollIntoView(){}
}
doc.createElement=tag=>new Element(tag);
let desktop=true;
const pickerContext=vm.createContext({document:doc,window:{innerHeight:900,matchMedia:()=>({matches:desktop})}});
vm.runInContext(fs.readFileSync('src/js/vehicle-search.js','utf8')+';globalThis.picker=VehicleSearch.picker;',pickerContext);
for(const isDesktop of [true,false]){
  desktop=isDesktop;doc.activeElement=null;
  let picked=null;
  const wrap=pickerContext.picker(new Element('div'),'Marka',['Audi','BMW'],x=>x,x=>{picked=x});
  const [logo,input,toggle]=wrap.children[1].children;
  const list=wrap.children[2];
  toggle.onclick();
  assert.equal(list.hidden,false);
  assert.equal(doc.activeElement===input,isDesktop);
  if(isDesktop){
    input.value='bm';input.oninput();
    assert.equal(list.children.length,1);
    input.onkeydown({key:'Enter',preventDefault(){}});
    assert.equal(picked,'BMW');
  }else{
    assert.equal(list.children.length,2);
    list.children[0].onclick();
    assert.equal(picked,'Audi');
  }
  assert.equal(list.hidden,true);
  assert.equal(input.value,picked);
}
console.log('Vehicle identity, normalized lookup, desktop input focus and mobile list behavior OK');
