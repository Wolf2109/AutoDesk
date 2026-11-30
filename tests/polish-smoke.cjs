const assert=require('node:assert/strict');
const fs=require('node:fs');
const polish=require('../src/js/polish.js');
const rows=polish.summaryRows([{status:'received'},{status:'done'},{status:'waiting'}],{appointments:[{date:'2026-12-01',time:'09:00',status:'booked'},{date:'2026-12-08',status:'booked'},{date:'2026-12-02',status:'cancelled'}]},2,'2026-11-30');
assert.equal(rows.orders.length,2);assert.equal(rows.appointments.length,1);assert.equal(rows.licenses,2);
assert.equal(polish.summaryRows([],null,0,'2026-11-30').appointments.length,0);
const html=fs.readFileSync('index.html','utf8'),app=fs.readFileSync('src/js/app.js','utf8'),sw=fs.readFileSync('sw.js','utf8');
assert(!html.includes('pit5Full'));assert(!app.includes('requestFullscreen'));assert(html.includes('pitNoticePanel'));assert(sw.includes('./src/js/polish.js'));assert(app.includes('!navigator.onLine || st.offline'));
console.log('Polish: notification date/status filters, offline flag, assets and fullscreen removal OK');
