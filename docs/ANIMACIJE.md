# Animacije interfejsa

Globalni vizuelni sloj je u `src/css/motion.css`, uz male izmene u `app.js` i `theme.js`. Prelazi stranica, kartica, menija, prozora, obaveštenja, teme, splash ekrana i skeleton učitavanja koriste kratke animacije. Čuvanje ima indikator rada i zaštitu od dvostrukog slanja; uspešna izmena naloga se kratko ističe kada je nalog vidljiv u tabeli, a brisanje potvrđuje obaveštenje. Na mobilnim uređajima ograničene su animacije velikih lista; sistemsko podešavanje smanjenog kretanja se poštuje. Zatvaranje glavnog modala ima vizuelni prelaz na pregledačima koji podržavaju diskretne CSS tranzicije, uz trenutno zatvaranje na starijim.

Za direktno GitHub skladište fotografija pratiti `docs/GITHUB-FOTOGRAFIJE.md`.

## Animacije v2 (svi uređaji)

Dodatak na kraju `src/css/motion.css` (+ `src/js/motion.js`, + provera uređaja u `src/js/theme.js`). Koriste se samo `transform` i `opacity`.

- **Nivoi:** računar (pun), telefon/tablet (iste animacije, kraće i sa najviše 5 kartica po stranici), slab uređaj `html.ad-lite` (samo blagi prelaz stranice, bez zamućenja pozadine), smanjeno kretanje (bez animacija).
- **Slab uređaj** se prepoznaje po uštedi podataka, ≤2 GB memorije, ≤2 jezgra ili sporom ekranu.
- **Stranice:** ulaz sadržaja, kartice jedna za drugom (do 8), grafikon i trake se iscrtavaju i na telefonu.
- **Prozori:** na računaru uvećanje, na telefonu klizanje odozdo; zatvaranje je takođe animirano.
- **Padajuće liste:** otvaranje iz pravca polja (i kada se otvaraju naviše).
- **Meni na telefonu:** stavke ulaze jedna za drugom; senka ne „curi“ dok je meni zatvoren.
- **Dodir:** talas na dugmadima, povratna informacija pri pritisku na stavke menija, liste i kartice-tabove.
- **Zaglavlje:** senka tek kada se sadržaj skroluje ispod.
- **Baterija:** beskonačne animacije se pauziraju kada je aplikacija u pozadini.

