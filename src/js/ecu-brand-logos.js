'use strict';
// Verified against the supplied numbered logo images. Unknown brands retain text.
const EcuBrandLogos = (() => {
  const ids = Object.freeze({"BOSCH":[3],"CONTINENTAL":[7],"CUMMINS":[8],"DELCO":[9],"DELPHI":[10],"DENSO":[11],"FORD":[15],"HITACHI":[18],"KEFICO":[19],"KEIHIN":[20],"MARELLI":[22],"PHOENIX":[27],"SAGEM":[30],"SIEMENS":[31],"TEMIC":[33],"TRANSTRON":[34],"TRW":[36],"VALEO":[37],"VISTEON":[38],"ZF":[39],"AISIN":[40],"GM":[48],"MAGNETI MARELLI":[52],"GETRAG":[55],"CONTINENTAL/SIEMENS":[57,31],"MITSUBISHI":[59],"EVPT":[68],"VITESCO":[69],"MCLAREN":[70],"METATRON":[72]});
  const lookup = maker => ids[String(maker??'').trim().toUpperCase().replace(/\s*\/\s*/g,'/').replace(/\s+/g,' ')] || [];
  function create(maker) {
    const files=lookup(maker); if(!files.length)return null;
    const box=document.createElement('span'); box.className='vs-ecu-brand-logos';
    for(const id of files){const img=document.createElement('img');img.src='./ecu-brands/'+id+'.png';img.alt='';img.loading='lazy';img.decoding='async';img.onerror=()=>{img.remove();if(!box.children.length)box.remove();};box.append(img);}
    return box;
  }
  return {lookup,create};
})();
if(typeof module!=='undefined')module.exports=EcuBrandLogos;
