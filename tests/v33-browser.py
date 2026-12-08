from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
app=(root/'src/js/app.js').read_text(); wizard=app[app.index('function setupMobileOrderWizard('):app.index('function pPhotoId(')]
css='\n'.join((root/'src/css'/f).read_text() for f in ['style.css','overhaul.css','workshop.css','workspace31.css','tidy.css','consistent-ui.css','daily-ux.css'])
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 for width in [320,390,1440]:
  page=b.new_page(viewport={'width':width,'height':900});page.set_content('<style>'+css+'</style><form id="editForm"><div class="formGrid"><div class="field"><input id="f_date" name="date" required></div><div class="field"><textarea id="f_description" name="description"></textarea></div><div class="field"><input id="f_dtc_codes" name="dtc_codes"></div><div class="moneyFields"><input id="f_spent_amount" name="spent_amount"></div><details><summary>Dodatno</summary>test</details></div><div class="formActions"><button type="button">Otkaži</button><button type="submit">Sačuvaj</button></div></form>');page.add_script_tag(content=wizard+';setupMobileOrderWizard(document.querySelector("form"));');
  if width<601:
   assert page.locator('#f_date').is_visible();assert not page.locator('#f_description').is_visible();page.locator('#f_date').fill('2026-12-08');page.locator('.ad-wizard-next').click();page.locator('#f_description').fill('Servis');page.locator('[data-wizard-step="0"]').click();assert page.locator('#f_date').input_value()=='2026-12-08';page.locator('[data-wizard-step="4"]').click();assert page.locator('[type=submit]').is_visible();assert page.evaluate('new FormData(document.querySelector("form")).get("description")')=='Servis'
  else: assert page.locator('#f_date').is_visible() and page.locator('#f_description').is_visible() and not page.locator('.ad-wizard-nav').is_visible()
  print(width,'wizard OK');page.close()
 b.close()
