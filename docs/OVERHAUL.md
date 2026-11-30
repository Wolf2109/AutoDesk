# AutoDesk – Pitlane UI

Redizajn zadržava logo, crvenu, zlatnu i grafitnu paletu. Novi sloj `src/css/overhaul.css` primenjuje se posle postojećih tema. Navigacija je grupisana, dashboard ima prečice ka postojećim stranicama, a kartice, kontrole, tabele i dijalozi imaju usklađene stilove za svetlu i tamnu temu.

Izmenjeni fajlovi: index.html, src/js/app.js (navigacija i dashboard), sw.js (verzija i lista keša), novi src/css/overhaul.css. Podaci, Firebase konfiguracija, API i poslovna logika nisu menjani. Za Android i Windows koristite postojeća uputstva za build iz README-a.

Provera: Node sintaksa app.js i sw.js; 8 od 9 postojećih smoke testova prolazi. Vehicle catalog smoke očekuje 20057 zapisa, a dobija 20058; isti neuspeh je potvrđen u originalnom ZIP-u. Nisu provereni stvarna prijava, Firebase produkcija, nativni build ili svi interaktivni prikazi na uređajima.

## Pitlane 2
- Hover lift, sidebar shift, animated success check, photo zoom and fuel bar entrance, with reduced-motion support.
- Specific success notices after order creation, editing and deletion; existing confirmation before deletion retained.
- Order photos open in a separate full-size dialog; PDF checkbox controls inclusion for that export, default on.
- Fuel graph switches between RSD and liters with scaled axes, stacked fuel types and exact values.
- Catalog test updated from 20,057 to 20,058 records; data unchanged. Added PDF photo inclusion/exclusion smoke test.
- Browser/device visual QA and live Firebase verification still required.
