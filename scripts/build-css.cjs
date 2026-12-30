// Spaja i minifikuje CSS u src/css/app.bundle.css. Redosled fajlova = redosled kaskade.
const fs=require('fs'),postcss=require('postcss'),esbuild=require('esbuild');
const ORDER=JSON.parse(fs.readFileSync('src/css/bundle.json'));
const root=postcss.parse(ORDER.map(f=>fs.readFileSync('src/css/'+f,'utf8').replace(/@charset[^;]+;/g,'')).join('\n'));
// Briše samo deklaracije koje kasnija, identična (selektor + @media + svojstvo) sigurno gazi.
const seen=new Map(),decls=[];let n=0;
root.walkDecls(d=>decls.push(d));
for(const d of decls.reverse()){
  let key=d.prop,p=d.parent,skip=false;
  while(p&&p.type!=='root'){if(/keyframes|font-face/.test(p.name||''))skip=true;key=(p.selector||'@'+p.name+' '+p.params)+'|'+key;p=p.parent;}
  if(skip)continue;
  const later=seen.get(key);
  if(later&&later.parent!==d.parent&&(later.important||!d.important)&&!/dvh|svh|lvh|color-mix|env\(|clamp\(|min\(|max\(|-webkit-|:has/.test(later.value)){d.remove();n++;continue;}
  if(!later||d.important>later.important)seen.set(key,d);
}
root.walkRules(r=>{if(!r.nodes.length)r.remove();});
fs.writeFileSync('src/css/app.bundle.css',esbuild.transformSync(root.toString(),{loader:'css',minify:true}).code);
console.log('uklonjeno deklaracija:',n);
