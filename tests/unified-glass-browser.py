from playwright.sync_api import sync_playwright
from pathlib import Path
import re
r=Path(__file__).resolve().parents[1]; html=(r/'index.html').read_text(); css='\n'.join((r/f).read_text() for f in re.findall(r'href="\./(src/css/[^"?]+)(?:\?[^\"]*)?"',html))+'\n'+'\n'.join(re.findall(r'<style[^>]*>(.*?)</style>',html,re.S))
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 for w,h in [(1440,900),(390,844)]:
  page=b.new_page(viewport={'width':w,'height':h});page.set_content('<html data-theme="dark"><style>'+css+'</style><dialog class="pitDialog" style="width: min(600px,90vw)"><div style="padding:25px"><input type=date value="2026-12-28"><input type=time value="09:00"><select><option>A</option><option>B</option></select></div></dialog></html>');page.add_script_tag(path=str(r/'src/js/dropdowns.js'));page.add_script_tag(path=str(r/'src/js/date-picker.js'));page.evaluate('document.querySelector("dialog").showModal()');
  for field,popup in [('input[type=date]','.ad-date-picker'),('input[type=time]','.ad-time-picker'),('.shared-select .vs-toggle','.shared-select-portal .vs-options')]:
   page.locator(field).click(); el=page.locator(popup);el.wait_for();page.wait_for_timeout(250); box=el.bounding_box(); print(w,field,box,el.evaluate('(e)=>getComputedStyle(e).backgroundColor'),el.evaluate('(e)=>getComputedStyle(e).backdropFilter'));assert box['x']>=0 and box['x']+box['width']<=w+1; assert box['y']>=0 and box['y']+box['height']<=h+1
   if 'time' in field: page.locator('.ad-time-picker [data-confirm]').click()
   elif 'date' in field: page.locator('.ad-date-picker [data-today]').click()
   else: el.locator('button').last.click()
  page.close()
 b.close()
