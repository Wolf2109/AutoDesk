const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync('src/js/map-finder-worker.js','utf8');
function scan(buffer,detailed){let result;const self={postMessage(m){if(m.results)result=m.results;}};vm.runInNewContext(source,{self,Uint8Array,DataView,Math,Number});self.onmessage({data:{buffer,detailed}});return result;}
for(const le of [true,false]){const buffer=new ArrayBuffer(1024),d=new DataView(buffer);const h=96,x=8,y=6;let p=h;for(const v of [x,y,...Array.from({length:x},(_,i)=>500+i*200),...Array.from({length:y},(_,i)=>20+i*10),...Array.from({length:x*y},(_,i)=>1000+Math.floor(i/x)*50+i%x*20)]){d.setUint16(p,v,le);p+=2;}const a=h+2*(2+x+y);for(const detailed of [false,true]){const r=scan(buffer,detailed);assert(r.some(m=>m.a===a&&m.x===x&&m.y===y&&m.u===2&&m.e===(le?'lo':'hi')&&m.evidence));}}
assert.equal(scan(new ArrayBuffer(1024),true).length,0);console.log('Map Finder structural fixtures OK');

function meta(options){let result;const self={postMessage(m){if(m.results)result=m;}};vm.runInNewContext(source,{self,Uint8Array,DataView,Math,Number});self.onmessage({data:{buffer:new ArrayBuffer(1024),...options}});return result;}
assert.equal(meta({family:'auto',filename:'Bosch_EDC17C46.bin'}).family,'EDC17');
assert.equal(meta({family:'auto',filename:'Bosch_EDC17.bin'}).family,'EDC17');
assert.equal(meta({family:'MD1'}).family,'MD1');
assert.equal(meta({family:'unknown'}).family,'generic');
assert.equal(meta({family:'auto',filename:'EDC16_EDC17.bin'}).family,'generic');
