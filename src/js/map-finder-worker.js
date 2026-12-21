'use strict';
// Heuristic only: unsigned, contiguous, row-major surfaces. No semantic identification.
self.onmessage = ({data: msg}) => {
 const b=new Uint8Array(msg.buffer), detailed=msg.detailed, results=[];
 const dims=detailed?[[4,4],[6,8],[8,8],[8,12],[12,8],[8,16],[16,8],[10,16],[12,16],[16,12],[16,16],[16,20],[20,16],[20,20],[16,24],[24,16],[24,24],[32,16],[16,32],[32,32]]:[[8,8],[8,16],[12,16],[16,16],[16,20],[20,20]];
 const families=['EDC15', 'EDC16', 'EDC17', 'MED9', 'MED17', 'ME7', 'MD1', 'MG1', 'SID', 'PCR2.1', 'SIMOS', 'DCM3', 'DCM6', 'DCM7', 'Denso', 'MJD6', 'MJD8', 'MJD9', 'V46', 'V56', 'DCU'];
 const requested=msg.family||"generic"; const matches=families.filter(f=>new RegExp("(?:^|[^a-z0-9])"+f.replace(".","[.]")+"(?:[a-z0-9]*)(?:$|[^a-z0-9])","i").test(msg.filename||""));
 const family=requested==="auto"?(matches.length===1?matches[0]:"generic"):(families.includes(requested)?requested:"generic");
 const familySource=family==="generic"?"generic":requested==="auto"?"filename hint":"manual";
 const modes=[[1,'lo','uint'],[2,'lo','uint'],[2,'hi','uint'],[2,'lo','signed16'],[2,'hi','signed16'],[4,'lo','uint'],[4,'hi','uint'],[4,'lo','signed'],[4,'hi','signed'],[4,'lo','float'],[4,'hi','float']].filter(([u,e])=>!['16hi','16lo'].includes(msg.format)||(u===2&&e===msg.format.slice(2))); const dv=new DataView(b.buffer); let done=0;
 for(const [u,e,type] of modes){
  const read=i=>u===1?b[i]:u===2?(type==='signed16'?dv.getInt16(i,e==='lo'):dv.getUint16(i,e==='lo')):type==='float'?dv.getFloat32(i,e==='lo'):type==='signed'?dv.getInt32(i,e==='lo'):dv.getUint32(i,e==='lo');
  const step=detailed?u:8*u;
  // Look for explicit adjacent dimension words followed by two monotonic axes.
  // This is a structural hypothesis, not an ECU-specific definition.
  if(type==='uint' && u<=2){
   const monotonic=(a,n)=>{let dir=0;for(let j=1;j<n;j++){const d=Math.sign(read(a+j*u)-read(a+(j-1)*u));if(!d||(dir&&dir!==d))return false;dir=d;}return true;};
   for(let h=0;h+12*u<=b.length;h+=u){
    const x=read(h),y=read(h+u);if(x<3||x>32||y<3||y>32)continue;
    const xa=h+2*u,ya=xa+x*u,a=ya+y*u,n=x*y;if(a+n*u>b.length||!monotonic(xa,x)||!monotonic(ya,y))continue;
    let min=Infinity,max=-Infinity,rough=0,count=0;
    for(let j=0;j<n;j++){const z=read(a+j*u);min=Math.min(min,z);max=Math.max(max,z);if(j%x){rough+=Math.abs(z-read(a+(j-1)*u));count++;}if(j>=x){rough+=Math.abs(z-read(a+(j-x)*u));count++;}}
    if(max-min<4||rough/count/(max-min)>.35)continue;
    results.push({a,x,y,u,e,type,score:98,axes:{x:xa,y:ya},evidence:'dimensions-axes'});
    if(results.length>1500){results.sort((a,b)=>b.score-a.score);results.length=1000;}
   }
  }
  for(let a=0;a+64*u<=b.length;a+=step){
   if(a% (step*4096)===0) self.postMessage({progress:Math.round(100*(done+a/b.length)/modes.length)});
   let lo=Infinity,hi=-Infinity,variation=0,flat=0,prev=read(a);
   for(let j=0;j<16;j++){const v=read(a+j*u);lo=Math.min(lo,v);hi=Math.max(hi,v);if(j){variation+=Math.abs(v-prev);if(v===prev)flat++;}prev=v;}
   if(hi-lo<(type==='float'?1e-12:3)||flat>12||variation>4*(hi-lo))continue;
   let best=null;
   for(const [x,y] of dims){const n=x*y;if(a+n*u>b.length)continue;
    let min=Infinity,max=-Infinity,h=0,v=0,hc=0,vc=0,eq=0,edge=0;
    // Sample at most 64 grid points for bounded runtime.
    const stride=Math.max(1,Math.floor(n/48));
    for(let j=0;j<n;j+=stride){const z=read(a+j*u);min=Math.min(min,z);max=Math.max(max,z);if(z===0||z===(u===1?255:65535))edge++;if(j%x<x-1){const d=Math.abs(z-read(a+(j+1)*u));h+=d;hc++;if(!d)eq++;}if(j+x<n){v+=Math.abs(z-read(a+(j+x)*u));vc++;}}
    const range=max-min;if(!Number.isFinite(range)||range<(type==='float'?1e-12:4)||!hc||!vc||edge>Math.ceil(n/stride)*.65||eq>hc*.9)continue;
    const rough=(h/hc+v/vc)/range; // Prefer discontinuities at the outer boundaries rather than arbitrary smooth subwindows.
    const first=read(a),last=read(a+(n-1)*u);
    const boundary=(a>=u?Math.min(1,Math.abs(first-read(a-u))/range):1)+(a+n*u+u<=b.length?Math.min(1,Math.abs(last-read(a+n*u))/range):1);
    const score=Math.round(100*Math.max(0,Math.min(.89, .88-rough*1.5+boundary*.12)));
    if(score>=72&&(!best||score>best.score))best={a,x,y,u,e,type,score};
   }
   if(best){
    // Adjacent strictly monotonic sequences are only possible axes, not verified axes.
    const axis=(start,n)=>{if(start<0||start+n*u>b.length)return false;let direction=0;for(let j=1;j<n;j++){const d=Math.sign(read(start+j*u)-read(start+(j-1)*u));if(!Number.isFinite(d)||!d||(direction&&d!==direction))return false;direction=d;}return true;};
    const ya=a-best.y*u, xa=ya-best.x*u;
    if(axis(xa,best.x)&&axis(ya,best.y))best.axes={x:xa,y:ya};
    const last=results[results.length-1];if(last&&!last.evidence&&last.u===u&&last.type===type&&last.e===e&&a<last.a+last.x*last.y*u){if(best.score>last.score)results[results.length-1]=best;}else results.push(best);if(results.length>1200){results.sort((a,b)=>b.score-a.score);results.length=500;results.sort((a,b)=>a.a-b.a);}}
  }done++;
 }
 results.sort((a,b)=>b.score-a.score);
 const unique=[];
 for(const m of results){const end=m.a+m.x*m.y*m.u;if(unique.some(k=>{if(k.u!==m.u||k.e!==m.e||k.type!==m.type)return false;const ke=k.a+k.x*k.y*k.u;return Math.max(0,Math.min(end,ke)-Math.max(m.a,k.a))/Math.min(end-m.a,ke-k.a)>.8;}))continue;unique.push(m);if(unique.length===300)break;}
 self.postMessage({results:unique,progress:100,family,familySource});
};
