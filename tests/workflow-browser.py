from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
app=(root/'src/js/app.js').read_text()
workshop=(root/'src/js/workshop.js').read_text()
tabs=app[app.index('function setupOrderDetailTabs()'):app.index('async function viewOrder(')]
calendar=workshop[workshop.index('  function calendarHoliday('):workshop.index('  function quoteHtml(')]
css='\n'.join((root/'src/css'/f).read_text() for f in ['style.css','light-theme.css','motion.css','overhaul.css','workshop.css','workspace31.css','tidy.css','consistent-ui.css','daily-ux.css'])
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 for width in [320,390,768,1440]:
  page=b.new_page(viewport={'width':width,'height':900})
  page.on("pageerror",lambda e:print("JS error:",e))
  page.set_content('<html data-theme="dark"><style>'+css+'</style><div class="ad-order-detail"><details open class="ad-order-overview"><summary>Pregled</summary>Klijent</details><details open class="ad-order-work"><summary>Radovi</summary>Servis</details><details open class="ad-order-photos"><summary>Slike</summary><input type="file"></details><section class="pit5-order-extra">ECU</section><button id="pit5-empty-files-add">Dodaj ECU fajlove</button><div class="formActions"><button>Izmeni</button></div></div><div id="calendar" class="panel pit5-calendar-grid"></div></html>')
  page.add_script_tag(content=tabs+';setupOrderDetailTabs();')
  assert page.locator('.ad-order-overview').is_visible()
  assert page.locator('[data-detail-panel=work]').is_visible() == (width >= 1000)
  if width < 1000: page.locator('[data-detail-tab=work]').click()
  assert page.locator('[data-detail-panel=work]').is_visible()
  if width < 1000: page.locator('[data-detail-tab=extra]').click()
  assert page.locator('#pit5-empty-files-add').is_visible()
  if width < 1000: page.locator('[data-detail-tab=photos]').click()
  assert page.locator('input[type=file]').is_visible()
  page.add_script_tag(content="const srCount=(n,one,few,many)=>n===1?one:n<5?few:many;const today=()=> '2026-12-08',fd=x=>x,escape=x=>String(x??''),appointmentVehicle=a=>a.vehicleText,vehicleLabel=()=> 'Test',customerLabel=()=>'',appointmentOrder=()=>false;let orderRows=[{date:'2026-12-09',status:'done'}],month='2026-12',selectedDay='2026-12-09',calendarMode='month';"+calendar+";const data={appointments:[{id:'1',date:'2026-12-09',time:'09:00',duration:60,status:'booked',vehicleText:'Test',title:'Servis'},{id:'2',date:'2026-12-09',time:'11:00',duration:60,status:'booked',vehicleText:'Test',title:'Servis'}]};function drawTest(mode){calendarMode=mode;document.querySelector('#calendar').innerHTML=calendarHtml(data)};drawTest('month');")
  assert page.locator('[data-day]').count()==31
  assert page.locator('[data-day="2026-12-09"] .ad-booked-count').inner_text()=='2'
  assert 'is-off' in page.locator('[data-day="2026-12-06"]').get_attribute('class')
  page.evaluate("drawTest('week')");assert page.locator('[data-day]').count()==7
  page.evaluate("drawTest('day')");assert page.locator('[data-day]').count()==1
  assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
  print(width,'workflow OK');page.close()
 b.close()
