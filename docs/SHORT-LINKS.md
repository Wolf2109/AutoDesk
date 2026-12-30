# Kratki linkovi — Spark
1. Objaviti kompletna pravila iz firestore.rules.
2. Ažurirati portal (index.html, 404.html, src i ostalo).
3. Ažurirati glavnu aplikaciju.
4. Na svakom aktivnom nalogu kliknuti Objavi / osveži.
Novi link ima šest nasumičnih alfanumeričkih znakova. Stari 48-znakovni tokeni i 26-znakovni RN linkovi ostaju. Četvoroznakovni linkovi iz neuspele Cloud Functions verzije se zamenjuju, ne rade na Spark planu. Javni get bez list; nema serverskog ograničenja pokušaja. Ne objavljivati osetljive podatke. GitHub Pages 404 fallback može vratiti HTTP 404 iako prikazuje portal.
