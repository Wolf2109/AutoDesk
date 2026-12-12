from pathlib import Path
import json
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
rows=json.loads((root/'data/vehicles-database.json').read_text())
fixture=[r for r in rows if r['id'] in ['10670','54','62']]
css='\n'.join((root/'src/css'/f).read_text() for f in ['style.css','light-theme.css','motion.css','overhaul.css','workshop.css','workspace31.css','tidy.css','performance.css','consistent-ui.css','daily-ux.css'])
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 for width,theme in [(390,'dark'),(1440,'light')]:
  page=b.new_page(viewport={'width':width,'height':900});page.set_content('<html data-theme="'+theme+'"><style>'+css+'</style><main id="content"></main></html>');page.evaluate('(rows)=>{globalThis.loadAutoDeskCatalog=async()=>rows;globalThis.prepareContentMotion=()=>{}}',fixture);page.add_script_tag(path=str(root/'src/js/vehicle-search.js'));page.evaluate('VehicleSearch.render()');page.locator('#vs-result-query').fill('SIM271DE');page.locator('#vs-result-query').press('Enter');page.locator('.vs-module-summary').click();button=page.get_by_role('button',name='Statistika korišćenja');button.click();dialog=page.get_by_role('dialog');assert dialog.is_visible();assert '98%' in dialog.inner_text() and '2%' in dialog.inner_text();assert 'OBD' not in dialog.inner_text();assert dialog.bounding_box()['width']<=min(width,460);assert dialog.bounding_box()['height']<400;assert 'Udeo evidentiranih' not in dialog.inner_text();page.keyboard.press('Escape');assert not dialog.count();button.click();page.get_by_role('button',name='Zatvori statistiku').click();assert not dialog.count();page.get_by_role('button',name='Kamioni i autobusi').click();page.locator('#vs-result-query').fill('CM2220A');page.locator('#vs-result-query').press('Enter');page.locator('.vs-module-summary').click();assert not button.count();page.locator('#vs-result-query').fill('EDC7C1');page.locator('#vs-result-query').press('Enter');page.locator('.vs-module-summary').click();button.click();assert '100%' in dialog.inner_text();print(width,theme,'OK');page.close()
 b.close()
