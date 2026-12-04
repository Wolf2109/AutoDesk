const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
(async()=>{
let html='',done;const completed=new Promise(r=>done=r);
const doc={open(){html=''},write(s){html+=s},close(){if(html.includes('PROCENA SNAGE'))done()},get body(){return {set textContent(v){throw Error(v)}}}};
const window={open:()=>({document:doc})};
vm.runInNewContext(fs.readFileSync('src/js/print-docs.js','utf8'),{window,fetch:async()=>{throw Error('offline')},LocalAPI:{call:async()=>({workshop_info:'Kontakt: 123'})}});
window.AutoDeskPrint.previewPerformance({brand:'Test & Co',model:'Model',generation:'2020–2024',engine:'Motor',stock_hp:100,stage1_hp:130,stock_nm:200,stage1_nm:250});
await Promise.race([completed,new Promise((_,r)=>setTimeout(()=>r(Error('timeout')),1000))]);
for(const value of ['Test &amp; Co','100 KS','130 KS','+30 KS','+30%','200 Nm','250 Nm','+50 Nm','+25%','kataloške procene','Kontakt: 123'])assert(html.includes(value),value);
if(process.env.PREVIEW_HTML)fs.writeFileSync(process.env.PREVIEW_HTML,html);
console.log('Performance PDF preview OK');
})().catch(e=>{console.error(e);process.exitCode=1});
