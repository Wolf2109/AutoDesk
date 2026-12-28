importScripts('smart-map-adapter.js');
self.onmessage=async ({data:m})=>{
 try {
  self.postMessage({progress:5});
  const wasm=await import('./smart-wasm/motorcore_smart_detector.js'); await wasm.default();
  const result=JSON.parse(wasm.scan(new Uint8Array(m.buffer),m.family));
  self.postMessage({progress:100,results:adaptSmartMaps(result.maps,m.buffer.byteLength,m.format),family:m.family==='auto'?result.identification.ecu_type:m.family,familySource:'ZedSuite',smart:true});
 }catch(e){self.postMessage({error:'Smart detector nije dostupan: '+e.message});}
};
