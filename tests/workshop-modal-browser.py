"""Exercise actual workshop render with synthetic local data (no external services)."""
from pathlib import Path
from playwright.sync_api import sync_playwright
root=Path(__file__).resolve().parents[1]
import re
styles=re.findall(r'href="\./(src/css/[^"?]+)(?:\?[^"]*)?"', (root/'index.html').read_text())
css='\n'.join((root/f).read_text() for f in styles)
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
    for w,h in [(1440,900),(390,844),(320,640)]:
        page=browser.new_page(viewport={'width':w,'height':h})
        page.set_content('<html data-theme="dark"><style>'+css+'</style><main id="content">Radni nalozi</main></html>')
        page.add_script_tag(content="""
const $=s=>document.querySelector(s), esc=v=>String(v??'').replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])), pitClientModeOn=()=>false, state={page:'orders',currency:'RSD',vehicles:[],clients:[],services:[]}, STATUS={done:['Završen']}, toast=()=>{}, loaderHtml=()=>'<p>Učitavanje…</p>', loadBase=async()=>{}, PrivateCache={ensureFirst:async()=>{}}, LocalAPI={status:()=>({offline:false}),refresh:async()=>{}};
const rows=[{id:1,order_number:'RN-2026-001',vehicle_name:'Renault Clio',charged_amount:1200000,status:'done'},{id:2,order_number:'RN-2026-002',vehicle_name:'Volkswagen Golf',charged_amount:650000,status:'done'}];
const data={schema:1,appointments:[],quotes:[],extras:{1:{paymentAutoDisabled:true,payments:[{amount:500000,currency:'RSD'}]},2:{paymentAutoDisabled:true,payments:[{amount:650000,currency:'RSD'}]}},events:[{id:'e1',status:'done',kind:'status',orderId:'1',at:'2026-12-26T08:00:00Z'}],templates:[],favorites:[],archived:['2'],paymentsImported:true};
const today=()=> '2026-12-26', fd=x=>x, badge=x=>x, fmt=x=>String(x); const api=async()=>rows, CloudSync={currentUser:()=>({uid:'test'}),workshopRead:async()=>({sha:'1',data}),workshopWrite:async({data})=>({sha:'2',data})}, viewOrder=id=>{window.opened=id};
const PitPolish={requestClose:d=>d.close()};
""")
        app=(root/'src/js/app.js').read_text()
        start=app.index('function pitDialog(title, html)')
        end=app.index('const pitNorm=',start)
        page.add_script_tag(content=app[start:end])
        page.add_script_tag(path=str(root/'src/js/workshop.js'))
        for name in ['payments','activity','archive','templates','alerts']:
            page.evaluate(f"PitWorkshop.render(false,'{name}')")
            d=page.locator('dialog[open]')
            assert d.count()==1
            assert d.locator('.pit5-hero').count()==0
            assert d.locator('[data-modal-sync]').is_enabled()
            assert d.evaluate('(e)=>e.scrollWidth<=e.clientWidth+1')
            assert d.locator('.pitDialogBody').evaluate('(e)=>e.scrollWidth<=e.clientWidth+1')
            assert page.locator('#content').inner_text()=='Radni nalozi'
            if name=='payments':
                assert d.locator('.pit5-payment-record').count()==2
                d.locator('[data-modal-sync]').click()
                d.locator('.pit5-payment-record').first.wait_for()
                assert d.locator('.pit5-payment-record').count()==2
                page.screenshot(path=f'/tmp/autodesk-modal-{w}.png')
                d.locator('[data-open-order]').first.click()
                assert page.evaluate('window.opened')==1
            else: d.locator('[data-close]').click()
            assert page.locator('dialog[open]').count()==0
        print(f'{w}x{h}: modal layout, refresh, open order and close OK')
        page.close()
    browser.close()
