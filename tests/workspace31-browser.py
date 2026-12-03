"""Local Chromium UI smoke; no production Firebase requests or data."""
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
css='\n'.join((root/'src/css'/f).read_text() for f in ['style.css','light-theme.css','overhaul.css','workshop.css','workspace31.css'])
js=(root/'src/js/workspace31.js').read_text()
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    for w,h in [(1440,900),(768,1024),(390,844)]:
        page=browser.new_page(viewport={'width':w,'height':h}, **({'user_agent':'Mozilla/5.0 (Linux; Android 13) Mobile'} if w==390 else {}))
        page.set_content('<style>'+css+'</style><main id="content"><div id="board"></div></main><div id="modalBody"></div>')
        page.add_script_tag(content='''const STATUS={received:['Primljeno'],in_progress:['U radu'],waiting:['Čeka deo'],done:['Završeno']}; const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));const fd=v=>v,formatVehicle=v=>v,fmt=v=>String(v),nf=v=>String(v),toast=v=>{window.lastToast=v},$=s=>document.querySelector(s),badge=s=>esc(s),pitClientModeOn=()=>false;const state={vehicles:[{id:1,make:'Renault',model:'Clio',registration:'BG123',client_id:2,mileage:1234}],clients:[{id:2,name:'Test'}]};const CloudSync={currentUser:()=>({uid:'test'}),orderFileRequest:async(o,m,x)=>m==='ARCHIVE'?[{folder:'1_2026-12-03',name:'original-flash--abc--test.bin',size:1024},{folder:'2_2026-12-03',name:'mod-flash--abc--other.bin',size:1024}]:new Blob(['test'])};const NativeBridge={saveFile:async(name)=>{window.savedFile=name}};const VehicleBrandLogos={html:()=>''};const rows=[{id:1,status:'received',order_number:'01',date:'2026-12-03',vehicle_name:'Renault Clio',client_name:'Test',description:'<script>test</script>',charged_amount:100}];const api=async()=>rows;const modal=(t,b)=>$('#modalBody').innerHTML=b;'''+js+'''\nfunction render(){const root=$('#board');root.innerHTML=Workspace31.board(rows);Workspace31.bindBoard(root,rows,async(o,status)=>{o.status=status;render()});}render();''')
        assert page.evaluate('Workspace31.boardAllowed()') == (w!=390)
        assert page.locator('[data-lane]:visible').count()==1
        page.locator('.ad31-lane-toggle:visible').click()
        assert not page.locator('[data-card]').is_visible()
        page.locator('.ad31-lane-toggle:visible').click()
        page.locator('.ad31-board-toggle').click()
        assert not page.locator('.ad31-board').is_visible()
        page.locator('.ad31-board-toggle').click()
        assert page.locator('[data-card] script').count()==0
        page.locator('[data-move-order]').select_option('waiting')
        assert page.locator('[data-lane=waiting] [data-card]').count()==1
        if w==1440:
            page.evaluate('''()=>{const dt=new DataTransfer();document.querySelector('[data-card]').dispatchEvent(new DragEvent('dragstart',{dataTransfer:dt,bubbles:true}));}''')
            assert page.locator('[data-lane=done]').is_visible()
            page.evaluate('''()=>document.querySelector('[data-lane=done]').dispatchEvent(new DragEvent('drop',{bubbles:true,cancelable:true}))''')
            assert page.locator('[data-lane=done] [data-card]').count()==1
        assert page.evaluate('document.querySelector(".ad31-board").scrollWidth <= document.querySelector(".ad31-board").clientWidth+1')
        page.evaluate('Workspace31.vehicleProfile(1)')
        assert page.locator('.ad31-timeline article').count()==1
        assert page.locator('.ad31-profile-head').text_content().find('Renault Clio')>=0
        page.locator('[data-profile-files] summary').click()
        page.locator(".ad31-ecu-family summary").click()
        page.locator('.ad31-file-row').wait_for()
        assert page.locator('.ad31-file-row').count()==1
        assert 'test.bin' in page.locator('.ad31-file-row').text_content()
        page.locator('.ad31-file-row button').click()
        assert page.evaluate('window.savedFile')=='test.bin'
        page.evaluate('Workspace31.vehicleProfile(1,true)')
        assert page.locator('.ad31-profile-popup').is_visible()
        page.locator('.ad31-popup-close').click()
        assert not page.locator('.ad31-profile-popup').is_visible()
        assert page.locator('#modalBody .ad31-profile').is_visible()
        page.evaluate('document.querySelector("#board").innerHTML=Workspace31.board(rows,true);Workspace31.bindBoard(document.querySelector("#board"),rows,()=>{})')
        assert page.locator('[data-move-order]').count()==0
        print(f'Chromium {w}x{h}: board, status, profile, read-only and layout OK')
        page.close()
    browser.close()
