from playwright.sync_api import sync_playwright
from pathlib import Path
css=(Path(__file__).resolve().parents[1] / 'src/css/app.bundle.css').read_text()
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 for w,h in [(1440,900),(390,844),(320,640)]:
  page=b.new_page(viewport={'width':w,'height':h});page.set_content('<style>'+css+'</style><dialog class="pitDialog pdfPriceDialog"><div class="pitDialogHead">PDF</div><div class="pitDialogBody"><form><div class="mc460-price-grid"><label>Deo<input value="3200"></label><label>Rad<input value="2000"></label></div><p>Ukupno 5200</p><button>Pregled</button></form></div></dialog>');page.evaluate("document.querySelector('dialog').showModal()");page.wait_for_timeout(500);r=page.locator('dialog').bounding_box();print(w,h,r);assert abs(r['x']+r['width']/2-w/2)<3;assert abs(r['y']+r['height']/2-h/2)<3
 b.close()
