# Skeniranje barkoda ECU računara

- Pretraga računara: na telefonu dugme Skeniraj barkod otvara zadnju kameru i automatski pretražuje Bosch broj 0281/0261 (10 cifara) ili tačan kataloški broj iz baze.
- Na desktopu: Učitaj fotografiju; čita samo barkod sa fotografije. Fotografija je dostupna i na telefonu.
- Nema OCR prepoznavanja teksta ni automatskog popunjavanja ECU podataka u radnom nalogu.
- Kamera zahteva HTTPS ili odgovarajuću Android dozvolu. ZBar se preuzima pri izradi paketa; web koristi CDN rezervu.
- Provera: `node tests/ecu-label-smoke.cjs`. Fizička kamera i stvarne nalepnice nisu testirane.
