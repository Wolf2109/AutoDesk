'use strict';
// Heuristic only: unsigned, contiguous, row-major surfaces. No semantic identification.
self.onmessage = ({data: msg}) => {
 const b=new Uint8Array(msg.buffer), detailed=msg.detailed, results=[];
 const dims=detailed?[[4,4],[6,8],[8,8],[8,12],[12,8],[8,16],[16,8],[10,16],[12,16],[16,12],[16,16],[16,20],[20,16],[20,20],[16,24],[24,16],[24,24],[32,16],[16,32],[32,32]]:[[8,8],[8,16],[12,16],[16,16],[16,20],[20,20]];
 const modes=[[1,'lo','uint'],[2,'lo','uint'],[2,'hi','uint'],[4,'lo','uint'],[4,'hi','uint'],[4,'lo','signed'],[4,'hi','signed'],[4,'lo','float'],[4,'hi','float']]; const dv=new DataView(b.buffer); let done=0;
 for(const [u,e,type] of modes){
  const read=i=>u===1?b[i]:u===2?dv.getUint16(i,e==='lo'):type==='float'?dv.getFloat32(i,e==='lo'):type==='signed'?dv.getInt32(i,e==='lo'):dv.getUint32(i,e==='lo');
  const step=detailed?u:8*u;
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
    const rough=(h/hc+v/vc)/range; const score=Math.round(100*Math.max(0,Math.min(.97,1-rough*2.1)));
    if(score>=72&&(!best||score>best.score))best={a,x,y,u,e,type,score};
   }
   if(best){
    // Adjacent strictly monotonic sequences are only possible axes, not verified axes.
    const axis=(start,n)=>{if(start<0||start+n*u>b.length)return false;let direction=0;for(let j=1;j<n;j++){const d=Math.sign(read(start+j*u)-read(start+(j-1)*u));if(!Number.isFinite(d)||!d||(direction&&d!==direction))return false;direction=d;}return true;};
    const ya=a-best.y*u, xa=ya-best.x*u;
    if(axis(xa,best.x)&&axis(ya,best.y))best.axes={x:xa,y:ya};
    const last=results[results.length-1];if(last&&last.u===u&&last.type===type&&last.e===e&&a<last.a+last.x*last.y*u){if(best.score>last.score)results[results.length-1]=best;}else results.push(best);if(results.length>1200){results.sort((a,b)=>b.score-a.score);results.length=500;results.sort((a,b)=>a.a-b.a);}}
  }done++;
 }
 results.sort((a,b)=>b.score-a.score);self.postMessage({results:results.slice(0,300),progress:100});
};
