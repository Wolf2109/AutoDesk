"""Local Chromium test of upload and dashboard controls, with synthetic data."""
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
js=(root/'src/js/drag-ui.js').read_text()
css='\n'.join((root/'src/css'/f).read_text() for f in ['style.css','light-theme.css','overhaul.css','workshop.css','workspace31.css','consistent-ui.css'])
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 for width in [390,960,1440]:
  page=b.new_page(viewport={'width':width,'height':900},has_touch=width==390)
  page.set_content('<style>'+css+'</style><main id="content"><div class="dashIntro">Dashboard</div><section class="panel" data-dash-block="a">A</section><section class="panel pitDashHidden" data-dash-block="b">B</section><section class="panel" data-dash-block="c">C</section></main><div id="uploads"></div>')
  page.add_script_tag(content="Object.defineProperty(window,'localStorage',{value:{data:{},setItem(k,v){this.data[k]=String(v)},getItem(k){return this.data[k]??null}}});"+js+"\ndocument.dispatchEvent(new Event('DOMContentLoaded'));")
  page.evaluate('''()=>{document.querySelector('#uploads').innerHTML='<input type="file" id="photoInput" accept="image/*" multiple><input type="file" id="importAll" accept=".json"><input type="file" id="pvFile" accept="application/json"><input type="file" id="fuFile" accept=".json"><div data-file-drop><input type="file"></div>';window.changes=0;document.querySelector('#photoInput').onchange=()=>window.changes++;}''')
  if width==390:
   page.wait_for_timeout(100)
   assert page.locator('.ad-file-drop').count()==0
   assert page.locator('#photoInput').is_visible()
   page.locator('#photoInput').set_input_files({'name':'a.png','mimeType':'image/png','buffer':b'x'})
   assert page.evaluate('window.changes')==1
   print('Chromium mobile: native picker, no drag zone')
   page.close()
   continue
  page.locator('.ad-file-drop').first.wait_for()
  assert page.locator('.ad-file-drop').count()==1
  assert page.locator('.ad-dash-controls').count()==0
  assert page.locator('#importAll').is_visible()
  assert page.locator('#pvFile').is_visible()
  assert page.locator('#fuFile').is_visible()
  assert page.locator('[data-file-drop] .ad-file-drop').count()==0
  page.evaluate('''()=>{const d=new DataTransfer();d.items.add(new File(['x'],'a.png',{type:'image/png'}));d.items.add(new File(['y'],'b.jpg',{type:'image/jpeg'}));document.querySelector('.ad-file-drop').dispatchEvent(new DragEvent('drop',{dataTransfer:d,bubbles:true,cancelable:true}));}''')
  assert page.evaluate('document.querySelector("#photoInput").files.length')==2
  assert page.evaluate('window.changes')==1
  page.evaluate('''()=>{const d=new DataTransfer();d.items.add(new File(['x'],'a.json',{type:'application/json'}));document.querySelector('#importAll').dispatchEvent(new DragEvent('drop',{dataTransfer:d,bubbles:true,cancelable:true}));}''')
  assert page.evaluate('document.querySelector("#importAll").files.length')==0
  print(f'Chromium {width}: image drop works; JSON drop and dashboard controls absent')
  page.close()
 b.close()
