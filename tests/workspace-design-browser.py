from pathlib import Path
import json,re
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
styles=re.findall(r'href="\./(src/css/[^"?]+)(?:\?[^" ]*)?"', (root/'index.html').read_text())
css='\n'.join((root/f).read_text() for f in styles)
files=['vehicles-database.json','vehicles_gain.json','ecu_database.json']
data={f:json.loads((root/'data'/f).read_text()) for f in files}
data[files[0]]=[r for r in data[files[0]] if r['brand_name'] in ['BMW','Audi']][:1000]
for f in files[1:]: data[f]=data[f][:500]
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 for theme in ['dark','light']:
  for w in [1440,390]:
   page=b.new_page(viewport={'width':w,'height':900});page.set_content(f'<html data-theme="{theme}"><meta name="viewport" content="width=device-width, initial-scale=1"><style>{css}</style><div id="app"><main id="main"><div id="content"></div></main></div></html>')
   page.evaluate('(data)=>{window.loadAutoDeskCatalog=async f=>data[f];window.prepareContentMotion=()=>{};}',data)
   for f in ['power.js','vehicle-search.js','performance.js','ecu-label.js','ecu-search.js','ecu-brand-logos.js','vehicle-brand-logos.js']:
    page.add_script_tag(path=str(root/'src/js'/f))
   for name in ['VehicleSearch','PerformanceCatalog','EcuSearch']:
    page.evaluate(f'{name}.render()');host=page.locator('.mc-catalog-page');assert host.count()==1
    assert host.evaluate('(e)=>getComputedStyle(e).backgroundColor')=='rgba(0, 0, 0, 0)'
    assert not host.locator(':scope > h3').is_visible()
    assert host.evaluate('(e)=>e.scrollWidth<=e.clientWidth+2'), (name,w,theme)
    page.screenshot(path=f'/tmp/mc-{name}-{theme}-{w}.png')
   page.close();print(theme,w,'catalog layout OK')
 b.close()
