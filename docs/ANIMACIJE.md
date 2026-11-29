# Animacije interfejsa

Globalni vizuelni sloj je u `src/css/motion.css`, uz male izmene u `app.js` i `theme.js`. Prelazi stranica, kartica, menija, prozora, obaveštenja, teme, splash ekrana i skeleton učitavanja koriste kratke animacije. Čuvanje ima indikator rada i zaštitu od dvostrukog slanja; uspešna izmena naloga se kratko ističe kada je nalog vidljiv u tabeli, a brisanje potvrđuje obaveštenje. Na mobilnim uređajima ograničene su animacije velikih lista; sistemsko podešavanje smanjenog kretanja se poštuje. Zatvaranje glavnog modala ima vizuelni prelaz na pregledačima koji podržavaju diskretne CSS tranzicije, uz trenutno zatvaranje na starijim.

GitHub servis za fotografije iz prethodne verzije ostaje neizmenjen; za povezivanje pratiti `photo-server/README.md`.
