"""Regression test for order vehicle identities and desktop-only catalog arrow focus."""
from pathlib import Path
import json
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
app = (root / 'src/js/app.js').read_text()
css = '\n'.join(p.read_text() for p in (root / 'src/css').glob('*.css') if p.name != 'downloads.css')
catalog = json.loads((root / 'data/vehicles-database.json').read_text())
gain = json.loads((root / 'data/vehicles_gain.json').read_text())
catalog = [r for r in catalog if r['brand_name'] in ['BMW', 'Audi']]
gain = [r for r in gain if r['brand'] in ['BMW', 'Audi']]
assert catalog and gain
fixture = [
    dict(id=1, client_id=10, make='Audi', model='A4', registration='BG 111-AA', vin='WAU00000000000001', year=2018, engine='2.0 TDI', mileage=11000),
    dict(id=2, client_id=10, make='Audi', model='A4', registration='BG 222-AA', vin='WAU00000000000002', year=2018, engine='2.0 TDI', mileage=22000),
    dict(id=3, client_id=10, make='Audi', model='A4', vin='WAU00000000000003'),
    dict(id=4, client_id=10, make='Audi', model='A4'),
    dict(id=5, client_id=10, make='Audi', model='A4'),
    dict(id=6, client_id=20, make='Audi', model='A4', registration='NS 111-AA'),
]
helper = app[app.index('function orderVehicleOptions('):app.index('function orderForm(')]
select_field = app[app.index('function selectField('):app.index('function textArea(')]
fill = app[app.index('    const fillVehicles = () => {'):app.index('    const dtcForm = ')]
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path='/usr/bin/chromium', args=['--no-sandbox'])
    for mobile in [False, True]:
        page = browser.new_page(viewport={'width':390 if mobile else 1440, 'height':900}, has_touch=mobile, is_mobile=mobile)
        errors = []
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.set_content('<html data-theme="dark"><meta name="viewport" content="width=device-width, initial-scale=1"><style>'+css+'</style><main id="content"></main></html>')
        page.evaluate('([catalog,gain,vehicles])=>{globalThis.loadAutoDeskCatalog=async name=>name==="vehicles_gain.json"?gain:catalog;globalThis.state={vehicles, clients:[{id:10,name:"Test A"},{id:20,name:"Test B"}]};globalThis.prepareContentMotion=()=>{}}', [catalog,gain,fixture])
        page.add_script_tag(path=str(root/'src/js/power.js'))
        page.add_script_tag(path=str(root/'src/js/vehicle-search.js'))
        page.add_script_tag(path=str(root/'src/js/performance.js'))
        for render in ['VehicleSearch.render()', 'PerformanceCatalog.render()']:
            page.evaluate(render)
            brand = page.locator('.vs-picker').first
            text = brand.locator('input')
            arrow = brand.locator('.vs-toggle')
            arrow.click()
            assert brand.locator('.vs-options').is_visible()
            assert text.evaluate('(e)=>e===document.activeElement') == (not mobile)
            if not mobile:
                page.keyboard.type('Audi')
                assert brand.locator('.vs-option').count() == 1
                page.keyboard.press('Enter')
            else:
                brand.get_by_role('option', name='Audi', exact=True).click()
            assert text.input_value() == 'Audi'
            model = page.locator('.vs-picker').nth(1)
            if not model.locator('.vs-options').is_visible(): model.locator('.vs-toggle').click()
            assert model.locator('.vs-options').is_visible()
            assert model.locator('input').evaluate('(e)=>e===document.activeElement') == (not mobile)
            model.locator('.vs-option').first.click()
            assert model.locator('input').input_value()
        page.add_script_tag(content="const $=s=>document.querySelector(s);const esc=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');const NEW='__new__';const toggleNew=()=>{};" + helper + app[app.index('function optionData('):app.index('function orderForm(')] + select_field)
        page.evaluate("""()=>{document.querySelector('#content').innerHTML='<select id="f_client_id"><option value="10">A</option><option value="20">B</option></select><input id="vehFilter"><input id="f_mileage">'+selectField('Vozilo','vehicle_id',[{id:NEW,label:'Novo vozilo'},...orderVehicleOptions(10)],'','Izaberite vozilo','full')}""")
        page.add_script_tag(content=fill)
        page.add_script_tag(path=str(root/'src/js/dropdowns.js'))
        assert page.locator('#f_vehicle_id option').count() == 7
        labels = page.locator('#f_vehicle_id option').all_text_contents()
        assert 'BG 111-AA · Audi A4 · 2.0 TDI' in labels
        assert any('#4' in x for x in labels) and any('#5' in x for x in labels)
        page.locator('#vehFilter').fill('bg222aa')
        assert page.locator('#f_vehicle_id option').count() == 3
        page.locator('#f_vehicle_id + .shared-select .vs-toggle').click()
        page.get_by_role('option', name='BG 222-AA', exact=False).click()
        assert page.locator('#f_vehicle_id').input_value() == '2'
        assert page.locator('#f_mileage').input_value() == '22000'
        page.locator('#vehFilter').fill('00000000003')
        assert page.locator('#f_vehicle_id option[value="3"]').count() == 1
        page.locator('#vehFilter').fill('')
        page.evaluate("document.querySelector('#f_client_id').value='20';document.querySelector('#f_client_id').dispatchEvent(new Event('change',{bubbles:true}))")
        assert page.locator('#f_vehicle_id option[value="6"]').count() == 1
        assert page.locator('#f_vehicle_id option[value="2"]').count() == 0
        assert not errors, errors
        print(('Mobile' if mobile else 'Desktop')+' vehicle picker OK')
        page.close()
    browser.close()
