const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const source=fs.readFileSync(require('node:path').join(__dirname,'../src/js/cloud-sync.js'),'utf8');
test('photo token persists across reload and logout, scoped to repository, replaceable and removable',async()=>{
 const data=new Map();
 function load(repo){
  const auth={currentUser:{uid:'owner'},signOut(){this.currentUser=null;}};
  const window={AUTODESK_FIREBASE_CONFIG:{apiKey:'key',projectId:'project',appId:'app',ownerUid:'owner'},AUTODESK_PHOTO_REPOSITORY:repo};
  vm.runInNewContext(source,{window,firebase:{initializeApp(){},auth:()=>auth,firestore:()=>({})},localStorage:{getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)}});
  return window.CloudSync;
 }
 let app=load('owner/photos');assert.equal(await app.hasPhotoToken(),false);
 await app.setPhotoToken('test-token');await app.logout();
 app=load('owner/photos');assert.equal(await app.hasPhotoToken(),true);
 assert.equal(await load('owner/other').hasPhotoToken(),false);
 await app.setPhotoToken('replacement');assert.equal([...data.values()][0],'replacement');
 await app.clearPhotoToken();assert.equal(await app.hasPhotoToken(),false);
});
