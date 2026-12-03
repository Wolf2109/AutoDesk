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
