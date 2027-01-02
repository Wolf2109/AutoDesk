## MotorCoreOS 4.6.0

- Naručeni delovi: detalji nabavke i status u dodatnoj evidenciji naloga.
- Vremenska linija: ručni događaji i automatski događaji nabavke.
- Predračuni: izbor valute i obračun uživo.
- PDF: zaokruživanje, skrivanje napomena i potpisa, pregled pre štampe.
- Kompaktni responsive modal. Dodatna evidencija koristi postojeći privatni GitHub i zahteva vezu za upis.

## MotorCoreOS 4.5.2

Izdanje 4.5.2: usklađen izgled kontrola, izdvojeni završni UI stilovi i objedinjena komanda `npm test` za smoke testove. Interni identifikatori i nazivi instalacionih paketa ostaju kompatibilni.

# MotorCoreOS

**MotorCoreOS** je aplikacija za upravljanje evidencijom auto radionice, radnim nalozima, klijentima, vozilima, dijagnostikom i servisnom istorijom. Obuhvata i zasebne evidencije ličnih vozila, goriva, dijagnostičkih alata i licenci.

Dostupna je kao web aplikacija, instalabilna PWA i Android aplikacija zasnovana na Capacitor-u.

**Web aplikacija:** [app.autodijagnostikalazarevic.rs](https://app.autodijagnostikalazarevic.rs)

## Funkcionalnosti

### Radni nalozi

- Automatsko numerisanje naloga, datum prijema, klijent, vozilo i kilometraža.
- Statusi: Primljeno, U radu, Čeka deo, Završeno i Preuzeto.
- Evidencija prijavljenog problema, izvršenih radova, DTC kodova i napomena.
- Servisni podsetnici prema datumu i kilometraži.
- Evidencija troškova, naplaćenih usluga i finansijske razlike u RSD ili EUR.
- Cenovnik usluga, dupliranje naloga i fotografije.
- Pretraga i filtriranje prema periodu, klijentu, vozilu i statusu.
- Štampa radnog naloga, servisne istorije i periodičnih izveštaja, uz mogućnost čuvanja u PDF formatu.

### Klijenti i vozila

- Kontakt podaci klijenata i povezivanje sa vozilima.
- Marka, model, godište, motor, snaga, gorivo, registracija, VIN i kilometraža.
- Pregled servisne istorije i povezanih radnih naloga.
- Zaštita od brisanja klijenata i vozila sa postojećim nalozima.

### Pretraga vozila – ECU / TCM

Zaseban katalog vozila i podržanih elektronskih upravljačkih jedinica.

- Dve kategorije: **ECU** (motorne upravljačke jedinice, ECM) i **TCM** (upravljačke jedinice menjača).
- Povezani pretraživi padajući meniji: **Marka → Model → Verzija**. Sledeći meni se prikazuje nakon izbora prethodnog.
- Jedinstvene opcije bez duplikata, ručni unos za pretragu, navigacija tastaturom i automatsko prilagođavanje položaja liste.
- Direktna pretraga bez obaveznog izbora vozila: proizvođač i model jedinice, oznaka motora, marka, model, snaga, gorivo, alat i mod konekcije.
- Rezultati grupisani po proizvođaču, modelu i tipu upravljačke jedinice. Više oznaka motora objedinjuje se kada se poklapaju relevantni tehnički podaci i podrška; različite snage i konekcije ostaju odvojene unutar kartice.
- Konkretan model jedinice (npr. `EDC17C46` ili `DQ250`) istaknut je crvenom bojom.
- Prikaz snage u KS i kW, oznaka motora, goriva, tipa vozila, podržanog alata i modova konekcije.

Katalog sadrži **20.057 zapisa** iz različitih kategorija vozila. Godine generacija popunjene su za 9.154 zapisa u trenutnoj verziji baze; deo podataka je preliminaran. Zapisi ACM i OTHER ostaju u JSON-u, ali nisu prikazani u ECU/TCM kategorijama.

| Period proizvodnje | Prikaz |
| --- | --- |
| Poznat početak i kraj | `2012–2020` |
| Poznat samo početak ili označena tekuća proizvodnja | `2012 - →` |
| Poznat samo kraj | `→ - 2020` |
| Ista početna i završna godina | `2015` |
| Obe godine nedostaju | Samo naziv generacije |

Strelica na kraju ne mora značiti da se vozilo još proizvodi: može označavati i nepoznatu završnu godinu. Katalog služi za informativni pregled podrške; podatke treba proveriti prema konkretnoj konfiguraciji vozila i dokumentaciji proizvođača.

### DTC baza

- Lokalna baza kodova grešaka, sa pretragom po kodu i opisu.
- Prednost fabričkih opisa za izabranu marku nad generičkim opisima.
- Dodavanje kodova u nalog i dopunjavanje nedostajućih opisa bez prepisivanja postojećeg ručnog teksta.
- Prikaz u detaljima naloga, PDF-u i CSV izvozu.
- Baza ne koristi Firebase i ne predstavlja potvrdu uzroka kvara.

### Kontrolna tabla i statistika

- Pregled dnevnog i mesečnog poslovanja, naloga u toku i servisnih podsetnika.
- Grafikoni, statistika po periodu, najčešće marke, klijenti i kodovi grešaka.
- Pregled isteklih licenci i licenci koje ističu u narednih 30 dana.
- CSV izvoz prilagođen srpskim regionalnim podešavanjima.

### Lična vozila, gorivo i alati

| Celina | Funkcionalnosti |
| --- | --- |
| Lična vozila | Odvojena evidencija vozila, servisa, kilometraže, troškova i istorije; JSON uvoz/izvoz. |
| Gorivo | Evidencija svih točenja zajedno, litraža, iznos, prosečna cena, mesečni grafikoni i godišnji filteri; JSON uvoz/izvoz. |
| Alati | Naziv, model, serijski broj, licenca, aktivacija, istek, cena i napomene; filteri prema statusu licence i upozorenja. |

Ove celine koriste poseban koren Firestore baze i lokalne kopije, nezavisno od evidencije radionice.

### Dizajn i animacije

- Vizuelni identitet sa fontovima Barlow Condensed i Public Sans, crvenim i zlatnim akcentima.
- Splash ekran sa logotipom i donjim indikatorom učitavanja, bez animiranog prstena.
- Suptilne tranzicije stranica, kartica, grafikona, modala i mobilnog menija.
- Promene perioda, godina i filtera ne pokreću ponovnu animaciju cele stranice.
- Padajuće liste se otvaraju preko sadržaja, sa animiranom SVG strelicom, označenom izabranom opcijom i podrškom za tastaturu.
- Podrška za korisničko podešavanje smanjenog kretanja.

## Tehnologije

- HTML, CSS i JavaScript bez front-end frameworka.
- Firebase Authentication i Cloud Firestore.
- IndexedDB i lokalni keš za offline rad.
- Service Worker i web manifest za PWA.
- GitHub Pages i sopstveni domen.
- Capacitor 6 i GitHub Actions za Android APK.
- Statičke JSON baze za DTC i katalog vozila.

## Struktura projekta

```text
AutoDesk/
├── index.html, sw.js, manifest.json  # Web / PWA ulaz
├── src/
│   ├── js/                          # Interfejs, pretrage, evidencije, sinhronizacija
│   └── css/                         # Stilovi, tema i animacije
├── config/                          # Firebase klijentska konfiguracija
├── data/                            # Aktivne baze vozila, ECU i DTC
├── assets/                          # Slike, web ikone i Capacitor ikone
├── docs/                            # Uputstva i tehnička dokumentacija
├── android-plugin/                  # Nativni dodatak za štampu
├── scripts/                         # Build i import skripte
├── tests/                           # Smoke testovi
├── .github/workflows/               # GitHub Actions
└── package.json, capacitor.config.json, firebase.json,
    firestore.rules, firestore.indexes.json, CNAME, .gitignore
```

Za ažuriranja koristite aktivnu bazu `data/vehicles-database.json`.

## Lokalno pokretanje

Iz korena projekta pokrenuti statički HTTP server:

```bash
python3 -m http.server 8080
```

Otvoriti `http://localhost:8080`. Direktno otvaranje `index.html` preko `file://` nije podržan način pokretanja. Za prijavu je potrebna validna Firebase konfiguracija i dozvoljen domen `localhost`.

## Firebase podešavanje

1. U Firebase projektu uključiti Authentication (Email/Password) i Cloud Firestore.
2. Kreirati vlasnički nalog i njegov UID upisati u `config/firebase-config.js`.
3. Uneti konfiguraciju Firebase web aplikacije.
4. Proveriti vlasnički UID i postojeća pravila u Firebase konzoli (ZIP ne sadrži `firestore.rules`). Indekse primeniti uz očuvanje postojećih potrebnih indeksa.
5. Pri nadogradnji postojeće baze slediti [docs/MIGRACIJA-FIRESTORE.md](docs/MIGRACIJA-FIRESTORE.md).

## Hosting referentnih baza

Baze `data/vehicles-database.json`, `data/ecu_database.json` i `data/dtc-database.json` su javni JSON katalozi, bez enkripcije i dodatnog ključa. Android i Windows uključuju sve tri baze za offline korišćenje; web ih preuzima pri prvom korišćenju. Pretraga koristi lokalnu kopiju. U Podešavanjima → Sinhronizacija baza → Sinhronizuj baze moguće je ručno preuzeti nove kopije sa HTTPS hostinga. Neuspešno osvežavanje zadržava prethodnu kopiju. Za drugi origin hosting mora dozvoliti CORS. Privatna evidencija ostaje odvojena i koristi Firebase autentifikaciju i pravila.

Direktan URL javnog kataloga omogućava preuzimanje sadržaja. Ne objavljivati privatne podatke u ovim fajlovima.

## Čuvanje podataka i offline rad

| Firestore putanja | Namena |
| --- | --- |
| `autodesk_users/{uid}/sync/meta` | Verzija, generacija i metapodaci evidencije |
| `autodesk_users/{uid}/record_sets/{generation}/{group}` | Pojedinačni zapisi radionice: klijenti, vozila, usluge, nalozi i metapodaci fotografija |
| `autodesk_users/{uid}/photos` | Fotografije naloga |
| `autodesk_users/{uid}/backups` | Rezervne kopije |
| `autodesk_private/{uid}/vehicles` | Lična vozila |
| `autodesk_private/{uid}/entries` | Privatni servisni unosi |
| `autodesk_private/{uid}/fuel` | Gorivo |
| `autodesk_private/{uid}/tools` | Alati i licence |

- Prva prijava i prvo preuzimanje podataka zahtevaju internet.
- Lokalna evidencija ostaje dostupna nakon prekida veze; uobičajeni offline unosi i izmene mogu se naknadno sinhronizovati.
- Različite izmene zapisa mogu se spojiti; konflikt nad istim ili povezanim zapisima zaustavlja sinhronizaciju umesto automatskog prepisivanja.
- Fotografije, operacije rezervnih kopija i pojedine masovne operacije zahtevaju internet.
- Privatne evidencije imaju zasebnu ručnu sinhronizaciju i lokalni red promena.
- Rezervne kopije, JSON izvoz/uvoz i CSV izvoz omogućavaju čuvanje evidencije van aplikacije. Offline izvoz radionice ne uključuje same fotografije; za kompletnu kopiju koristiti online izvoz.
- Ne koristiti više istovremeno otvorenih kartica za offline uređivanje na istom uređaju.

## Objavljivanje web verzije

1. Sačuvati rezervnu kopiju postojeće evidencije i završiti sinhronizaciju na uređajima.
2. Objaviti projekat u GitHub repozitorijumu, na grani `main`.
3. U Settings → Pages podesiti objavljivanje iz korenskog foldera grane `main`.
4. Zadržati `CNAME` za postojeći domen i objaviti sve tri aktivne JSON baze u `data/` na predviđenoj lokaciji statičkog hostinga.
5. Proveriti prijavu, dostupnost JSON-a, pretragu i Service Worker. Zatvoriti stare kartice aplikacije i ponovo otvoriti novu verziju.

## Android APK

GitHub Actions workflow **Build Android APK** priprema web fajlove, lokalne SDK resurse i fontove, Capacitor Android projekat i APK.

- Za potpisivanje podesiti GitHub Actions secrets: `ANDROID_KEY_ALIAS`, `ANDROID_KEYSTORE_PASSWORD` i `ANDROID_KEYSTORE_BASE64`.
- Ključ i lozinke nikada ne stavljati u javni repozitorijum.
- Pokrenuti workflow preko Actions → Build Android APK → Run workflow ili objaviti izmene na `main`.
- APK je predviđen za objavljivanje u Releases (`apk-latest`) i među artefaktima izvršenja.
- Za nadogradnju koristiti isti identitet aplikacije i ključ za potpisivanje.
- Android koristi sistemsku štampu/PDF i deljenje fajlova; sve tri baze su ugrađene u APK i mogu se ručno osvežiti.

Detalji: [docs/ANDROID.md](docs/ANDROID.md).

## Testiranje

Iz korena projekta:

```bash
node tests/records-smoke.cjs
node tests/offline-smoke.cjs
node tests/dtc-smoke.cjs
node tests/vehicle-catalog-smoke.cjs
node tests/catalog-smoke.cjs
node --test tests/desktop-smoke.cjs
node --check src/js/vehicle-search.js
```

Smoke testovi ne zamenjuju proveru na stvarnom Firebase projektu, pregledaču i Android uređaju. Pre objavljivanja proveriti i ECU/TCM filtere, grupisanje, padajuće menije, format godina, učitavanje baze sa hostinga, povratak mrežne veze i PDF štampu.

## Bezbednost i ograničenja

- Aplikacija je namenjena jednom vlasničkom nalogu, bez višekorisničkih uloga.
- Zaštita privatne evidencije zasniva se na autentifikaciji i Firestore pravilima, ne na skrivanju javnog Firebase API ključa.
- Privatne izvoze, podatke klijenata i rezervne kopije ne objavljivati u javnom repozitorijumu.
- Statički JSON katalog dostupan preko javnog hostinga može se preuzeti direktno; objavljivati samo podatke za koje postoje odgovarajuća prava distribucije.
- Katalog nema potpuno proverene godine proizvodnje za sve generacije.
- Nisu potvrđeni javna dostupnost hostinga ni kompletno end-to-end ponašanje poslednje verzije na fizičkom Android uređaju.

## Dodatna dokumentacija

- [docs/ANDROID.md](docs/ANDROID.md) – Android verzija
- [docs/DTC-UPUTSTVO.md](docs/DTC-UPUTSTVO.md) – DTC baza
- [docs/MIGRACIJA-FIRESTORE.md](docs/MIGRACIJA-FIRESTORE.md) – migracija Firestore evidencije
- [docs/OPTIMIZACIJA-CITANJA.md](docs/OPTIMIZACIJA-CITANJA.md) – optimizacija čitanja
- [docs/WINDOWS.md](docs/WINDOWS.md) – Windows verzija

## Licenca

Privatni projekat radionice. Sva prava zadržana, osim ako vlasnik ne odluči drugačije. Prava na podatke i komponente trećih strana uređena su njihovim odgovarajućim uslovima.

## Windows

[Uputstvo za Windows build](docs/WINDOWS.md).

### Ručna sinhronizacija referentnih baza
Android i Windows koriste ugrađene ili poslednje lokalno sačuvane baze vozila, ECU i DTC. U Podešavanjima → Sinhronizacija baza → Sinhronizuj baze ručno se preuzimaju nove kopije. Web verzija mora prvi put preuzeti bazu ako nema lokalne kopije. Automatska provera verzije aplikacije i Firebase sinhronizacija evidencije ostaju nezavisne.

### Izmene 28.11.2026.
Polja za pretragu koriste boje padajućih menija vozila u svetloj i tamnoj temi. Nakon uspešne objave novog stabilnog Windows izdanja brišu se stariji stabilni Windows Releases `v1.1.N`; Android `apk-latest` zamenjuje prethodni APK i metapodatke. Git tagovi, razvojna izdanja i Actions artefakti ostaju.


### Fotografije radnih naloga na GitHub-u
Direktno čuvanje fotografija preko GitHub API-ja, bez dodatnog servera: [uputstvo](docs/GITHUB-FOTOGRAFIJE.md).

### AutoDesk 5.3 Beta – raspored dodatnih funkcija
- Kalendar termina i Ponude su zasebne sekcije; prethodni Plan radionice je uklonjen iz menija.
- Plaćanja, aktivnosti i arhiva dostupni su iz Radnih naloga. Šabloni i omiljene usluge iz Cenovnika. Obaveštenja sa dashboarda. Izvoz i ručna sinhronizacija dodatne evidencije iz Podešavanja.
- Opcioni digitalni prijem pri unosu vozila i novog naloga. Prijem samog vozila (poslednji unos) čuva se u `vehicleIntakes` unutar postojećeg GitHub dokumenta, nezavisno od prijema vezanog za nalog. Nijedan podatak prijema ne prosleđuje se Firebase API-ju. Ako GitHub upis ne uspe posle osnovnog unosa, ponovljeno čuvanje u istoj formi ažurira već kreiran zapis umesto stvaranja duplikata. GitHub konflikt zahteva ručno osvežavanje.

## 5.5 Beta
Offline warning, shared empty states, notification dropdown, chart tooltips, unsaved-form warnings and removal of fullscreen shortcut. Existing cloud configuration unchanged.

## AutoDesk 6.0
Kompaktno mobilno zaglavlje, prilagođena potvrda nesačuvanih izmena unutar aplikacije. Pregledač pri zatvaranju kartice koristi sopstveno sistemsko upozorenje.

### Dopune AutoDesk 6.0
- Status Preuzeto se prikazuje kao Završeno; stari zapisi se ne migriraju automatski.
- Modalni prozori se ne zatvaraju klikom na pozadinu.
- Prenos ponude u nalog ne prenosi cenu niti zahteva istu valutu. Finansijska polja mogu ostati prazna (baza čuva nulu).
- Termin ima opciono tekstualno polje za vozilo; postojeći termini ostaju čitljivi.

### Fajlovi računara uz radne naloge

Otvorite postojeći radni nalog → **Fajlovi računara · original / mod**. Izaberite vrstu i fajl, pa kliknite Dodaj fajl. Moguće je dodati više verzija, preuzeti ih i ukloniti pojedinačno. Fajlovi se čuvaju bez izmene sadržaja u postojećem privatnom repozitorijumu `Wolf2109/AutoDesk-Photos`, pod `order-files/<uid>/<id_i_datum_kreiranja>/`, odvojeno od kalendara i fotografija. Koristi se isti GitHub token. Potrebna je internet veza; ograničenje je 20 MiB po fajlu. Specijalni znaci u nazivu se normalizuju. Brisanje radnog naloga ne briše automatski priloge; brisanje priloga ne uklanja prethodne GitHub commitove. Prilozi nisu deo Firebase rezervnih kopija. Klijent mod nema pristup ovoj funkciji. Nakon objave web verzije, za instalirane aplikacije potrebno je napraviti nove Android/Windows pakete. Pre upotrebe proveriti probni upload i preuzimanje na stvarnom privatnom repozitorijumu.

ECU fajlovi: sklopive grupe Original (Flash, EEPROM, FullBackup) i Mod (Mod Flash, Mod EEPROM). Višestruki izbor fajlova i uklanjanje dostupni su na računaru, pregled i preuzimanje i na telefonu. Raniji nekategorisani fajlovi ostaju vidljivi bez automatskog premeštanja. Ograničenje 20 MiB po fajlu. Provera uređaja u web verziji je klijentska, ne predstavlja serversku kontrolu pristupa.

## Verzija 2.1

ECU kategorije dostupne su i pri kreiranju naloga. Izabrani fajlovi ostaju u memoriji forme do čuvanja; nakon kreiranja naloga šalju se na privatni GitHub. Uspešno poslati fajlovi se uklanjaju iz reda, a preostali se mogu poslati ponovnim čuvanjem istog naloga. Zatvaranje forme odbacuje neposlate fajlove. Dodavanje samo na računaru; pregled postojećih fajlova na svim podržanim uređajima.

## Verzija 2.2 – ECU arhiva
- Opciono upisivanje proizvođača, modela, HW/SW brojeva i napomene u novim i postojećim radnim nalozima. Ovi podaci prate postojeću Firebase evidenciju naloga; binarni fajlovi ostaju u privatnom GitHub repozitorijumu.
- ECU arhiva koristi postojeće fajlove bez kopiranja, grupisano po vozilu i nalogu. Kompaktna pretraga vozila, ECU i fajlova, kartice Original i Mod, sortiranje; bez registracije i VIN-a u arhivi. Stari nalozi se prikazuju i bez ECU podataka.
- Preuzimanje pojedinačnih fajlova ili ZIP svih fajlova naloga (najviše 100 MB). Potrebna internet veza i postojeći GitHub token. Klijent mod ne prikazuje arhivu.
- Učitavanje preko GitHub stabla; ako je stablo skraćeno, učitava se po nalozima.

### ECU arhiva — prikaz i keš
Sortiranje ima širu kontrolu, a kartice fajlova odvojene nazive i veličine. Lista arhive se čuva u memoriji tokom sesije; izmene naloga ili fajlova i ručno osvežavanje poništavaju keš. Promene sa drugog uređaja zahtevaju Osveži.


## AutoDesk 3.0 — Centar za preuzimanje

Dostupan u meniju Sistem → Preuzimanje aplikacije, kao i sa ekrana prijave (`downloads.html`). PDF je originalni dostavljeni priručnik. Centar čita javne GitHub Releases metapodatke i nudi direktne linkove na Windows Installer, Portable i potpisani Android APK. Web konfiguracija je u `src/js/update-config.js` (pretpostavljeni repozitorijum `Wolf2109/AutoDesk`; proveriti naziv pre objave). Native build automatski koristi GITHUB_REPOSITORY. Privatni repozitorijum fotografija ostaje odvojen; ne koristiti ga za javne instalacije i ne objavljivati tokene. Windows build koristi 3.0.<broj pokretanja>, Android 3.0 sa rastućim versionCode. Za APK objavu potrebni su postojeći signing secrets. GitHub Actions mora uspešno završiti build i objavu pre nego što se izdanja pojave.

## AutoDesk 3.1

Pregled promena, ograničenja i testovi: [docs/AUTODESK-3.1.md](docs/AUTODESK-3.1.md).

### Radni tok – dodatna revizija
- Brza promena statusa u listi naloga koristi postojeći API i proveru opisa pri završavanju.
- Detalji naloga organizovani su po sekcijama; ECU fajlovi i dodatna evidencija su pod „Dodatno“.
- Kalendar: mesec, nedelja i dan, broj zakazanih termina, prevlačenje i potvrda za neradni dan.
- Postojeći lokalni nacrt se ne prepisuje dok korisnik ne odluči da ga vrati ili odbaci. Fajlovi nisu deo nacrta.
- Nema migracije baze ili promene postojećeg modela podataka.

### 3.3.0
- Mobilni formular novog naloga: pet kartica, dugmad Nazad/Dalje, ručni izbor i prevlačenje; postojeći unos ostaje u istom formularu.
- Usklađen prikaz finansija, statusa i naziva vozila u listama.
- Slike i PDF prilozi u detaljima naloga. PDF do 750 KB, ukupno 12 priloga. PDF se preuzima/deli, ne ugrađuje se u štampu naloga. Za PDF priloge koristiti verziju 3.3 na svim uređajima. Postojeća privatna GitHub lokacija i autorizacija ostaju iste.

### 3.3.1
- Uklonjena brza promena statusa iz liste naloga; status ostaje dostupan u detaljima.
- Uklonjen hover efekat kartice naloga na ekranima osetljivim na dodir.

### 3.3.2
- Flex statistika korišćenja ECU režima u kompaktnoj formi.
- Windows: nakon uspešne objave novog stabilnog izdanja automatski se uklanjaju stariji stabilni Windows release-i sa instalacionim fajlom; git tagovi ostaju. Android zadržava kanal `apk-latest` i zamenjuje njegove fajlove.
- Verzije Android i Windows aplikacije čitaju se iz glavnog package.json; Android versionCode i dalje raste prema broju workflow pokretanja.

### 3.3.3
- Liste Vozila i Radni nalozi uvek se prikazuju od najnovijeg ka najstarijem.
- Podignuta verzija Windows i Android aplikacije, kako bi instalirane aplikacije prepoznale novo izdanje i ponudile ažuriranje.

### 3.3.4
- Ispravljen redosled vozila: ID-evi su nasumični, pa se redosled nije mogao čitati iz njih. Nova vozila dobijaju `created_at`; stara se rangiraju prema datumu prvog naloga, a ona bez naloga prema mestu u evidenciji.

### 3.3.5
- Profil klijenta: kartica vozila prikazuje registraciju, VIN, motor i snagu samo ako su uneti; nema poruka „Bez registracije“ i „VIN nije unet“.

### 3.3.6
- Snaga motora: pri dodavanju vozila i u formi novog naloga (novo vozilo) bira se jedinica HP ili kW (podrazumevano HP). Čuva se kao tekst („150 HP“ ili „110 kW“), bez promene modela podataka.
- Prikaz snage je svuda „HP (kW)“, uz automatsku konverziju, i za postojeća vozila („110“, „110 kW“ i „150 KS“ se prepoznaju). Nepoznat slobodan tekst ostaje nepromenjen.

### 3.3.7
- Lista vozila: ispod naziva vozila prikazuju se motor i snaga („HP (kW)“), kada su uneti; isto na telefonu. Pretraga vozila obuhvata i motor i snagu.


### 3.4.0
- Radni nalozi u listama i na dashboardu prikazuju motor i snagu vozila radi lakšeg razlikovanja istih modela.
- U detaljima radnog naloga prikazani su motor i snaga uz podatke o vozilu.
- Nazivi goriva „EBMB100 GDRIVE100“ i „G-DRIVE BENZIN“ objedinjuju se pod nazivom „G-DRIVE BENZIN“, uključujući postojeće zapise pri prikazu i nove unose/uvoz.
- Na ekranima osetljivim na dodir uklonjeni su hover i tap vizuelni efekti koji su mogli da ostave karticu obojenu nakon klika.

### 3.4.1
- Validacija VIN broja vozila: ako je upisan, mora imati tačno 17 karaktera (slova i cifre). Provera važi pri unosu i izmeni vozila, kod novog vozila u radnom nalogu i u lokalnom API-ju. Razmaci i crtice se uklanjaju, a slova pretvaraju u velika.
- Postojeća vozila sa neispravnim VIN-om prikazuju se crveno u listi vozila i u profilu vozila.

### 3.4.2
- Navigacija: iz profila vozila otvoren nalog sada ima dugme „← Nazad na profil vozila“ (i dalje „Nazad na profil klijenta“ kada se došlo preko klijenta). Profil vozila otvoren iz naloga ima „← Nazad na nalog“.
- Liste naloga: naziv vozila i klijenta su klikabilni (otvaraju profil), registracija je posebna pločica, a boja trake sa leve strane pokazuje status naloga. Klik na red otvara nalog.
- Lista vozila: registracija kao pločica, VIN u fiksnom fontu, kilometraža sa „km“, klik na red ili ime klijenta otvara profil.

### 3.5.0
- Novi dizajn lista: radni nalozi, vozila i klijenti sada su kartice u mreži umesto tabele (na telefonu jedna kolona).
- Nalog: broj i status gore, traka u boji statusa, blok vozila sa logom marke i registarskom pločicom, opis, DTC kodovi kao oznake i iznosi u dnu kartice.
- Vozilo: logo, naziv i motor, registarska pločica, kilometraža, VIN i vlasnik; neispravan VIN ostaje crven.

### 3.5.1
- Kanban prikaz je potpuno uklonjen (kod i stilovi).
- Liste naloga, vozila i klijenata imaju prekidač **Tabela / Kartice**. Izbor se pamti na uređaju i važi i za naloge na kontrolnoj tabli. Podrazumevano su kartice.

### 3.5.2
- Registarska pločica: umesto oznake „RS“ prikazuje se grb Srbije, a registracija je u formatu AA-XXXX-AA (2 slova, 3 ili 4 cifre, 2 slova). Registracije koje ne prate taj format prikazuju se onako kako su upisane.

### 4.0.0
- Izdanje sa unapređenim HEX editorom (V8): više fajlova, podeljeni desktop prikaz, 32-bit i Float32 formati, upravljanje mapama i mobilni izbor vozila.

### 4.1.0
- Objedinjeno izdanje prethodnih unapređenja aplikacije.

### 4.1.1
- Objedinjena ECU kartica sa podacima i fajlovima, kompaktan prikaz radnog naloga i unapređena evidencija uplata.
- Skraćen naziv ECU kartice na „ECU“.

### 4.2.0
- Objedinjeno izdanje unapređenja PDF dokumenata, prikaza valuta, ECU arhive, pretraga i automatske evidencije zarade po alatima.

### 4.2.1
- Prilagođeno zaglavlje kalendara za računar i telefon, sa punim prikazom godine.

### 4.3.2
- Glass Morphism kalendar u svetloj i tamnoj temi, uz očuvane kontrole i izbor datuma.
- Usklađene verzije aplikacije i Service Worker keš.

### 4.3.1
- Ažurirana oznaka verzije aplikacije.

### 4.3.0
- Partner BV-Files, unapređen finansijski pregled i sinhronizovani grafikon.
- Logotipi alata na nalozima sa lokalnim keširanjem, kontekstne akcije i direktno generisanje PDF-a.
- Centar za obaveštenja, pojedinačno brisanje istorije pretrage i ujednačene navigacione ikonice.
- Evidencija kupovine BV-Files i STG-Files kredita sa trenutnom sinhronizacijom; samo kartice naloga na telefonu.
- Prevlačenje kartica statistike mišem ili dodirom; raspored se pamti lokalno po korisniku.
- Osveženi browser testovi za postojeći prikaz naloga i profila vozila (Kanban je ranije uklonjen), dodat test prevlačenja statistike.

## CSS

`index.html` učitava samo `src/css/app.bundle.css`. Menjajte izvorne CSS fajlove (redosled je u `src/css/bundle.json`), zatim pokrenite `npm run css`. Posle izmene povećajte `?v=` u index.html i sw.js, i verziju keša u sw.js.

### 4.6.1 – bez modula naručivanja delova
Modul naručivanja i automatski uvoz su uklonjeni. Ranije sačuvani podaci u Firebase i GitHub nisu obrisani. Evidencija utrošenih delova ostaje.

### 4.6.0 – QR portal za klijente
Objavite `status.html` i ostatak web aplikacije na postojećem HTTPS hostingu. U Firebase konzoli dopunite postojeća pravila prema `docs/portal-firestore-rules.txt` (ne prepisujte ih). U radnom nalogu otvorite Portal za klijenta, objavite i kopirajte link; u PDF pripremi opciono uključite QR. QR prvi put objavljuje samo status i osnovne podatke o vozilu. Portal nudi štampu svog pregleda, ne originalni PDF naloga. Opcionalno se objavljuju opis i naplaćeni iznos iz evidencije, ne ručno korigovana PDF cena. Promene naloga pokušavaju sinhronizaciju portala; ako ne uspe, ručno osvežite portal nakon povratka veze. Ukidanje pristupa briše javni zapis. Pravila i stvarni Firebase nalog nisu testirani uživo.

### Windows ažuriranja pri istoj verziji
GitHub Actions Windows build koristi internu numeričku verziju `major.minor.(1000 + GITHUB_RUN_NUMBER)`, dok aplikacija prikazuje originalnu verziju iz glavnog package.json. Svaki novi workflow run dobija noviju verziju za electron-updater; ponavljanje istog run-a ne predstavlja novo izdanje. Windows release tag i latest.yml koriste internu verziju. Instalirana aplikacija proverava pri pokretanju, jednom na sat i ručno iz menija MotorCore OS. Instalacija zahteva potvrdu; Portable otvara stranicu izdanja za ručno preuzimanje. Android nije promenjen. Ne resetovati brojač Windows workflow-a; pre dostizanja 64535 potrebno je planirati novu šemu. Prilikom migracije proveriti da GitHub latest pokazuje na novi Windows release.
