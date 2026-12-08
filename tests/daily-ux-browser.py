from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
css='\n'.join((root/'src/css'/f).read_text() for f in ['style.css','light-theme.css','motion.css','overhaul.css','workshop.css','workspace31.css','tidy.css','consistent-ui.css','daily-ux.css'])
s=(root/'src/js/app.js').read_text()
nav=s[s.index('const navItems ='):s.index('const today =')]+s[s.index('function renderNav()'):s.index('async function loadBase()')]
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 for w in [320,375,390,768,1024,1440]:
  page=b.new_page(viewport={'width':w,'height':850})
  page.set_content('<html data-theme="dark"><style>'+css+'</style><div id="app"><aside id="sidebar"><nav id="nav"></nav></aside><div id="main"><header><button id="menuBtn">Menu</button><div><h1>Termini</h1></div></header><main id="content"><section class="panel pit5-calendar-grid"><div class="pit5-calendar"><div class="pit5-days">'+''.join('<button class="pit5-day">'+str(i)+'</button>' for i in range(1,29))+'</div><button class="ux-today">Danas</button></div><div class="pit5-agenda"><article class="pit5-record"><div><small>16:00 · 60 min · Zakazan</small><h3>PEUGEOT 308 1.2 130</h3><p>Provera lambda sondi</p></div><div class="pit5-actions"><button class="primary">Kreiraj nalog</button><button class="secondary">Izmeni</button><button class="danger">Ukloni</button></div></article></div></section></main><nav id="dailyNav"></nav></div></div></html>')
  page.add_script_tag(content="const $=s=>document.querySelector(s),esc=s=>s,collapsedNavSections=new Set(),state={page:'appointments'}; let privateMode=false;const pitPageAllowed=id=>!privateMode||id!=='appointments';const navigate=id=>{window.clicked=id};"+nav+";renderNav();$('#menuBtn').onclick=()=>$('#sidebar').classList.toggle('open');")
  assert page.locator('#dailyNav').is_visible()==(w<=1024)
  if w<=1024:
   assert page.locator('#main > header').is_visible()
   assert not page.locator('#menuBtn').is_visible()
   assert page.locator('#dailyNavCustomize').count()==0
   page.locator('[data-daily-nav=orders]').click(); assert page.evaluate('window.clicked')=='orders'
   page.locator('[data-daily-more]').click(); assert page.locator('#sidebar').evaluate("e=>e.classList.contains('open')")
   page.evaluate("$('#sidebar').classList.remove('open');privateMode=true;renderNav()")
   assert page.locator('[data-daily-nav=appointments]').count()==0
  assert page.locator('.pit5-record > div').first.bounding_box()['width']>150
  assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
  print(w,'OK')
  page.close()
 b.close()
