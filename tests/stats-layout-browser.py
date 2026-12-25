"""Real pointer drag and persistence on desktop and touch Chromium."""
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
app=(root/'src/js/app.js').read_text()
js=app[app.index('function bindStatsLayout('):app.index('let statsPreferenceOwner;')]
css=(root/'src/css/cards.css').read_text()
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 for mobile in [False,True]:
  page=b.new_page(viewport={'width':390 if mobile else 1100,'height':800},has_touch=mobile)
  html='<style>'+css+' .stPanel{height:100px;margin:8px;border:1px solid gray}</style><main class="stPage"><section class="stPeriod">Period</section><section class="stPanel" data-st-layout="a"><h3>A</h3></section><section class="stPanel" data-st-layout="b"><h3>B</h3></section><section class="stPanel" data-st-layout="c"><h3>C</h3></section></main>'
  page.set_content(html)
  page.add_script_tag(content="Object.defineProperty(window,'localStorage',{value:{data:{},setItem(k,v){this.data[k]=String(v)},getItem(k){return this.data[k]??null}}});")
  page.add_script_tag(content="const CloudSync={currentUser:()=>({uid:'test'})},pitClientModeOn=()=>false,toast=()=>{};"+js+";bindStatsLayout(document.querySelector('.stPage'));")
  page.locator('[data-layout-edit]').click()
  a=page.locator('[data-st-layout=a] .stGrip').bounding_box(); c=page.locator('[data-st-layout=c]').bounding_box(); x=a['x']+a['width']/2;y=a['y']+a['height']/2; tx=c['x']+c['width']/2;ty=c['y']+c['height']*.8
  if mobile:
   session=page.context.new_cdp_session(page)
   for kind,points in [('touchStart',[{'x':x,'y':y}]),('touchMove',[{'x':tx,'y':ty}]),('touchEnd',[])]: session.send('Input.dispatchTouchEvent',{'type':kind,'touchPoints':points})
  else:
   page.mouse.move(x,y);page.mouse.down();page.mouse.move(tx,ty,steps=10);page.mouse.up()
  page.locator('[data-layout-save]').click()
  assert page.evaluate("JSON.parse(localStorage.getItem('autodesk.stats.layout.test'))") == ['b','c','a']
  page.set_content(html);page.evaluate("bindStatsLayout(document.querySelector('.stPage'))")
  assert page.locator('[data-st-layout]').evaluate_all('(els)=>els.map(e=>e.dataset.stLayout)')==['b','c','a']
  print(('Touch' if mobile else 'Desktop')+' statistics drag and persistence OK')
  page.close()
 b.close()
