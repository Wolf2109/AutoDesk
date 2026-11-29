import http from 'node:http';
import {initializeApp, applicationDefault} from 'firebase-admin/app';
import {getAuth} from 'firebase-admin/auth';
const {GITHUB_TOKEN,GITHUB_REPOSITORY,FIREBASE_PROJECT_ID,OWNER_UID,PORT=8080}=process.env;
if(!GITHUB_TOKEN||!/^[-\w.]+\/[-\w.]+$/.test(GITHUB_REPOSITORY||'')||!FIREBASE_PROJECT_ID||!OWNER_UID) throw Error('Missing server configuration');
initializeApp({credential:applicationDefault(),projectId:FIREBASE_PROJECT_ID});
const gh=async(path,method='GET',body)=>fetch(`https://api.github.com/repos/${GITHUB_REPOSITORY}/${path}`,{method,headers:{Authorization:`Bearer ${GITHUB_TOKEN}`,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28',...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});
const repo=await gh('');if(!repo.ok||!(await repo.json()).private)throw Error('Photo repository must be private');
const server=http.createServer(async(req,res)=>{
 res.setHeader('Access-Control-Allow-Origin','*');res.setHeader('Access-Control-Allow-Methods','GET, PUT, DELETE, OPTIONS');res.setHeader('Access-Control-Allow-Headers','Authorization, Content-Type');res.setHeader('Cache-Control','no-store');
 const send=(status,data)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(data));};
 if(req.method==='OPTIONS'){res.writeHead(204);return res.end();}
 try{
  let user;try{user=await getAuth().verifyIdToken((req.headers.authorization||'').replace(/^Bearer /,''),true);}catch{return send(401,{error:'Unauthorized'});}
  if(user.uid!==OWNER_UID)return send(403,{error:'Forbidden'});
  const match=/^\/photos\/(\d+)$/.exec(req.url);if(!match||!['GET','PUT','DELETE'].includes(req.method))return send(404,{error:'Not found'});
  const path=`contents/photos/${encodeURIComponent(user.uid)}/${match[1]}.jpg`;
  let body;
  if(req.method==='PUT'){
   let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>920000){return send(413,{error:'Image too large'});}}
   try{body=JSON.parse(raw);}catch{return send(400,{error:'Invalid JSON'});}
   if(!/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(body.data||'')||!/^\d+$/.test(String(body.orderId)))return send(400,{error:'Invalid image or order'});
   const bytes=Buffer.from(body.data.split(',')[1],'base64');if(bytes[0]!==255||bytes[1]!==216)return send(400,{error:'Invalid JPEG'});
  }
  const old=await gh(path);if(!old.ok&&old.status!==404)return send(502,{error:'GitHub unavailable'});
  const existing=old.ok?await old.json():null;
  if(req.method==='GET')return existing?send(200,{data:'data:image/jpeg;base64,'+existing.content.replace(/\s/g,'')}):send(404,{error:'Not found'});
  if(req.method==='DELETE'&&!existing)return send(200,{ok:true});
  const result=await gh(path,req.method,req.method==='PUT'?{message:`Store work order photo ${match[1]}`,content:body.data.split(',')[1],...(existing?{sha:existing.sha}:{})}:{message:`Remove photo ${match[1]}`,sha:existing.sha});
  return result.ok?send(200,{ok:true}):send(result.status===409?409:502,{error:'GitHub write failed'});
 }catch(e){console.error('Photo operation failed:',e.message);if(!res.headersSent)send(500,{error:'Photo service error'});}
});server.listen(Number(PORT),'0.0.0.0');
