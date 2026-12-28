/* Adapter for GPL-3.0 ZedSuite detector; source in smart-detector/. */
function adaptSmartMaps(raw, length, format='all') {
 const types={UInt8:[1,'uint'],UInt16:[2,'uint'],UInt32:[4,'uint'],Int16:[2,'signed16'],Int32:[4,'signed'],Float32:[4,'float']};
 return raw.flatMap(m=>{
  const d=m.dimensions||{}, t=types[m.data_type]; if(!t)return [];
  const [u,type]=t, e=m.is_little_endian?'lo':'hi', x=d.TwoDimensional?.cols??d.OneDimensional?.length, y=d.TwoDimensional?.rows??1, a=m.address;
  if(![a,x,y].every(Number.isInteger)||a<0||x<1||y<1||x>64||y>64||a+x*y*u>length||a%u|| (format!=='all'&&(u!==2||format.slice(2)!==e)))return [];
  return [{a,x,y,u,e,type,score:Math.max(0,Math.min(100,Math.round((m.confidence??0)*100))),smart:true,title:m.name||'Unnamed map',category:m.category||'',factor:m.correction_factor??1,offset:m.offset??0,unitLabel:m.unit||'',metadata:m}];
 });
}
if(typeof module!=='undefined')module.exports=adaptSmartMaps;
