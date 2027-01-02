'use strict';
const fs=require('node:fs');
const path=require('node:path');
function buildVersion(base,run){
 const match=/^(\d+)\.(\d+)\.(\d+)$/.exec(base);
 const n=Number(run);
 if(!match||!Number.isSafeInteger(n)||n<1||n>64535||Number(match[1])>65535||Number(match[2])>65535) throw Error('Invalid Windows build version');
 return `${match[1]}.${match[2]}.${1000+n}`;
}
if(require.main===module){
 const root=path.resolve(__dirname,'..');
 const base=require(path.join(root,'package.json')).version;
 const file=path.join(root,'desktop/package.json');
 const pkg=JSON.parse(fs.readFileSync(file,'utf8'));
 pkg.displayVersion=base;
 pkg.version=buildVersion(base,process.env.GITHUB_RUN_NUMBER);
 fs.writeFileSync(file,JSON.stringify(pkg,null,2)+'\n');
 console.log(`MotorCoreOS ${base} / Windows build ${pkg.version}`);
}
module.exports={buildVersion};
