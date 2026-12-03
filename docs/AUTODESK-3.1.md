# AutoDesk 3.1 – izmene

Ovo je izvorni projekat, ne gotov APK/EXE. Pre objave napraviti lokalni izvoz podataka i proveriti aplikaciju na testnom nalogu. Nisu menjani Firebase projekat, dozvole, format evidencije, privatni repozitorijumi ni postojeći podaci. Nije sprovedena migracija baze.

| Oblast | Izmena |
|---|---|
| Offline | Web Locks (ako ih pregledač podržava) serijalizuju upise iz kartica istog origin-a, uz ponovno čitanje IndexedDB kopije pre operacije. Automatski pokušaj slanja izmena na minut dok je aplikacija otvorena, vidljiva i online. Postojeće otkrivanje konflikata ostaje. Bez Web Locks ostaje prethodno ponašanje. |
| Kontrolna tabla | Istaknute akcije, datum, direktan pristup Kanbanu i raspored operativnih sekcija pre finansijskog pregleda. Sačuvana personalizacija. |
| Kanban | Alternativa tabeli, četiri statusa, drag-and-drop na računaru i izbor statusa na telefonu. Poštuje filtere, arhivu i klijent mod. Prikazuje isti skup naloga kao tabela i postojeće učitavanje po 100. |
| Profil vozila | Identitet, vlasnik, VIN, kilometraža, zbir naloga i naplaćenih iznosa, servisna istorija sa DTC kodovima i vezama ka detaljima/fotografijama, štampa i izmena. Interne napomene i razlika skrivene u klijent modu. |
| Formulari i tabele | Zajednički stil razmaka, veličine kontrola, fokus tastature, prilagodljivost i povezivanje oznaka tekstualnih polja. |
| PDF | Prilagodljiv pregled na telefonu, prelom tabela i zaglavlja, manje senki i razmaka pri štampi. Postojeći sadržaj i pravila prikaza fotografija ostaju. |
| Katalozi | Kompaktni JSON bez izmene sadržaja; baza vozila 10.444.471 → 8.157.858 bajtova. Grupisanje godina u jednom prolazu i deljenje istovremenih zahteva za istu bazu. |
| JS/CSS | Novi modul workspace31.js i pripadajući workspace31.css izdvajaju novu prezentacionu logiku; nije sprovedeno potpuno razdvajanje starog app.js i CSS-a. |
| Testovi | 15 postojećih Node test skripti, novi test offline izmena dve kartice (simulirani IndexedDB/cloud) i izolovani Chromium test sa simuliranim podacima na 1440×900, 768×1024 i 390×844. Nije testirana produkciona baza, puna aplikacija na pravim uređajima niti nativni build. |

## Pokretanje testova

Iz korena projekta: `for f in tests/*.cjs; do node "$f" || exit 1; done`.

Za Chromium smoke test: `python tests/workspace31-browser.py` (potrebni Playwright i Chromium na `/usr/bin/chromium`; prilagoditi putanju po potrebi).

## Objavljivanje

Sačuvati postojeća Firebase pravila i konfiguraciju. U originalnoj arhivi nedostaje firestore.rules na koji firebase.json upućuje; ova verzija namerno ne menja niti postavlja pravila, jer to nije bilo u odabranom obimu. Pre eventualnog Firebase deploy-a vratiti proverena postojeća pravila iz svog izvornog repozitorijuma. Web, Android i Windows postupak izgradnje ostaje isti, uz oznaku 3.1 u metapodacima. Ne objavljivati direktno bez provere na testnom okruženju.

## 3.1.1
- Refined vehicle profile typography and layout.
- Order vehicle link opens a stacked native dialog, preserving the underlying order.
- Empty Kanban lanes are hidden except during dragging; individual lanes and the entire board can collapse.
- Chromium component smoke checks at 1440x900, 768x1024 and 390x844; existing Node smoke scripts passed. Production Firebase and physical devices not tested.

## 3.1.2
- Restored the original 3.0 dashboard markup, actions and default section order. Saved dashboard personalization is preserved; use the existing reset option to restore the default order if previously customized. Kanban and vehicle profile remain available.

### 3.1.3
- Kanban i izbor prikaza nisu dostupni u mobilnom browseru ili Android/Capacitor aplikaciji; sačuvani izbor desktop prikaza nije obrisan.
- Profil vozila sadrži sklopivu sekciju ECU fajlova iz svih pripadajućih naloga, sa kategorijom, veličinom i preuzimanjem preko postojeće privatne GitHub arhive. Sekcija se učitava na zahtev, ne prikazuje se u Klijent modu i ne menja arhivu.
- Provereno postojećim Node smoke testovima i Chromium testom sa simuliranom arhivom, bez pristupa produkcionim podacima.


### 3.1.4
- Lista vozila pojednostavljena: ostavljeni samo Profil vozila i Obriši.
- Uklonjeni brzi tasteri Izmeni, Prijem vozila i PDF iz liste vozila.
- Dodati jasniji tasteri akcija u listama entiteta.
- Dodat profil klijenta sa pregledom vozila i poslednjih radnih naloga.


### 3.1.8
- Uklonjeni neaktivni direktorijum `legacy/` (tri fajla) i `src/css.zip`.
- Zadržani aktivni katalozi, resursi, testovi, dokumentacija i build skripte. Bez funkcionalnih izmena.
- Ažurirani README, verzija i oznaka Service Worker keša.


### 3.1.9
- Poboljšan prikaz pri srednjoj širini prozora (npr. pola ekrana).
- Ranije aktiviranje off-canvas menija i rasterećen header.
- Kalendar termina i radionica bolje se slažu na užim desktop širinama.

### 3.1.11
- Android: `versionName` se sada čita iz `package.json` (ranije je bio ručno upisan 3.1.8), isto i u `android-update.json`. Provera ažuriranja i dalje poredi samo `versionCode`, pa se ponašanje ažuriranja ne menja.
- Service Worker: ako postoji keširana kopija a mreža ne odgovori u 4 s, aplikacija se odmah pokreće iz keša (keš se osvežava u pozadini). Na slaboj vezi nema dugog čekanja na belom ekranu.
- Pristupačnost: glavni modal ima `role="dialog"`, `aria-modal` i `aria-labelledby`; dugme za zatvaranje ima oznaku „Zatvori".
- Novi test `tests/release-consistency-smoke.cjs`: poklapanje verzija, postojanje svih fajlova iz Service Worker liste (jedan nepostojeći fajl obara ceo `addAll`) i referenci iz `index.html`.
- Novi GitHub workflow `tests.yml` pokreće sve Node smoke testove pri svakom push-u i pull request-u.
- Bez izmena funkcionalnosti, izgleda, Firebase konfiguracije ni formata podataka.

### 3.1.12
- Vizuelno sređivanje u novom fajlu `src/css/tidy.css` (učitava se poslednji): samo raspored, razmaci i poravnanja; boje, fontovi i funkcionalnost nisu menjani.
- Bočni meni na računaru: nešto kompaktniji razmaci, pa staje cela navigacija na ekranu visine ~900 px; blagi prelaz na dnu ako ipak treba skrolovati.
- Dashboard: uklonjen dupli red „AutoDesk / Radionica“ ispod zaglavlja; kartice pokazatelja imaju pun gornji pojas umesto isečenog jezička.
- Radni nalozi: pretraga je šira (placeholder se više ne seče), glavne akcije su u istom redu, pomoćne akcije su uredan red ispod, a Tabela / Kanban je jedna povezana kontrola. Dugme „Detalji“ više nije isečeno, a dugi opis se lomi u svoj red umesto da se preliva u susednu kolonu.
- Klijenti, vozila i druge liste: dugmad u redu („Profil klijenta“, „Obriši“) više se ne razvlače preko cele kolone.
- Mobilni prikaz je nepromenjen, osim uklonjenog duplog reda na dashboardu.


### 3.1.15
- Sklopive sekcije detalja naloga; dodavanje fotografija zatvoreno pri otvaranju.
- Uklonjena opcija potvrde preuzimanja iz radnog naloga i odgovarajući tekst iz PDF generatora. Prijem vozila ostaje.

### 3.1.18
- Skriveni vidljivi scrollbarovi; postojeće skrolovanje nije menjano.

### 3.1.19
- Shared UI styling and motion tokens for controls, cards, dialogs and accordions; reduced-motion support. No data or layout changes.

### 3.1.20
- Shared page entrance without stacked card animations; consistent card, table, dialog, menu and fold feedback. Chart drawing and functional status animations retained.

### 3.1.21
- Vraćen ulaz kartica i hover, zajednički izgled standardnih prozora i sklopive celine ponude.
- Sačuvane funkcije i poštovanje prefers-reduced-motion.

### 3.1.22
- Compact appointment dialog with content-based height.
- Shared red bottom hover accent for cards, preserving animations.

### 3.1.23
- Scheduling dialog sizes to its content, overriding the higher-specificity shared dialog shell; scrolls only when needed.

### 3.1.24
- Drag-and-drop fotografija, JSON uvoza i fotografija računa na desktopu; postojeći ECU upload ostaje nepromenjen. Izbor fajla i potvrde uvoza ostaju dostupni.
- Redosled celina dashboarda menja se na samom dashboardu; podešavanja upravljaju samo vidljivošću. Raspored se pamti lokalno. Strelice omogućavaju alternativno pomeranje.

### 3.1.25
- Restored dashboard ordering controls in Settings from 3.1.23; retained saved preferences.
- JSON imports use original file pickers only; image and ECU file drop remain available.

### 3.1.26
- Pregledniji termini na dashboardu: istaknuto vreme, vozilo, razlog, trajanje i oznake Danas/Sutra.
