'use strict';
const fs=require('node:fs');
const {spawnSync}=require('node:child_process');
const files=fs.readdirSync('tests').filter(f=>f.endsWith('.cjs')).sort();
let failed=0;
for(const f of files){console.log('\n## '+f);const r=spawnSync(process.execPath,['tests/'+f],{stdio:'inherit'});if(r.status!==0)failed++;}
console.log(`${files.length-failed}/${files.length} passed`);process.exitCode=failed?1:0;
