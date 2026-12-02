# Calcio GM

Prototipo di gioco manageriale di calcio nel browser, interamente lato client
(TypeScript + Vite + React + Zustand, salvataggi in IndexedDB).

**Club, giocatori e diritti.** I 20 club richiamano le città del massimo campionato
italiano ma usano solo nomi geografici con suffissi generici ("Milano Club",
"Roma Sporting"...), colori sociali e stemmi generati: nessun nome ufficiale,
soprannome, stemma o marchio reale. Le nazionalità sono paesi reali; i nomi dei
giocatori sono generati (nomi propri comuni + cognomi costruiti da sillabe), quindi
le persone sono inventate. I volti sono disegnati da un generatore SVG originale
(`ui/components/Face.tsx`). Questa è una scelta prudente, non un parere legale: prima
di una pubblicazione commerciale conviene una verifica con un legale.

Font (Inter, Barlow Condensed) e icone (lucide) sono inclusi nel bundle: nessuna chiamata
di rete a runtime.

## Avvio

```bash
npm install
npm run dev      # server di sviluppo
npm test         # test del motore (Vitest)
npm run lint     # ESLint
npm run build    # type-check + build di produzione
```

## Struttura

```
src/
  engine/              logica pura (niente React/DOM), deterministica dato un seed
    config.ts          TUTTI i parametri di bilanciamento, commentati
    types.ts           modello dati (GameState serializzabile in JSON)
    rng.ts             PRNG con seed (SFC32), stato salvabile, fork per partita
    ratings.ts         OVR per ruolo, valore di mercato, richieste di stipendio
    formations.ts      moduli e posizioni sul campo
    generator/         nazioni e nomi, i 20 club (team.ts), giocatori, mondo
    ai/lineup.ts       formazione automatica (CPU e pulsante "formazione automatica")
    match/simulate.ts  simulazione minuto per minuto
    match/prepare.ts   dalle tattiche della squadra all'input della partita
    league/            calendario, classifica, nuova partita, giornate, statistiche
    progression/       crescita, declino e ritiri dei giocatori
    finance/           economia del club: biglietti, merchandising, TV, stipendi, investimenti
    youth/             vivaio: nuovi talenti, allenamento, promozioni, stima del potenziale
    market/            finestre, trattative (offerte, controfferte, prestiti), mercato CPU,
                       contratti e spostamenti dei giocatori
    season/            fine stagione e pausa estiva (premi, ritiri, giorni di mercato, nuova stagione)
    save.ts            esportazione/importazione JSON e conversione dei vecchi salvataggi
  store/
    db.ts              IndexedDB (libreria idb): partite e indice dei salvataggi
    gameStore.ts       Zustand: partita corrente, azioni, salvataggio automatico
  ui/
    App.tsx            router a hash e ripristino dell'ultima partita
    components/        layout con barra laterale, volti (Face), stemmi (Crest), bandiere (Flag),
                       tabelle ordinabili, campo, grafici, finestra offerte
    pages/             Home, Panoramica, Rosa, Formazione, Vivaio, Classifica, Calendario,
                       Statistiche, Cerca giocatori, Trattative, Contratti, Finanze e stadio,
                       Notizie, Albo d'oro, Partita, Squadra, Giocatore
  tests/               test Vitest
```

ESLint impedisce a `src/engine` di importare React, Zustand, idb, `ui/` o `store/`.

## Come si gioca

1. Nella schermata iniziale scegli nome, seed (facoltativo) e una delle 20 squadre.
2. **Formazione**: scegli il modulo, clicca un ruolo sul campo e poi un giocatore per
   scambiarli. Il numero sotto il nome è il rendimento nel ruolo (in rosso se fuori ruolo).
   "Formazione automatica" sceglie i migliori; la casella "Aggiorna automaticamente" lo fa
   prima di ogni partita (consigliato quando simuli molte giornate: tiene conto della stanchezza).
3. **Simula prossima giornata**, **Guarda la partita** (simula la giornata e mostra la tua
   partita minuto per minuto) o **Simula fino a fine stagione**.
4. **Vivaio**: ogni club ha una Primavera (visibile anche per le altre squadre). I giovani si
   allenano ogni 4 giornate con l'indirizzo che scegli (tecnica, tiro, difesa, fisico,
   portiere): se l'indirizzo combacia con il ruolo l'OVR sale di più. Puoi promuoverli in
   prima squadra o riportare nel vivaio i giocatori sotto i 20 anni. Il livello del centro
   giovanile (potenziabile) migliora crescita, qualità dei nuovi talenti e precisione degli
   osservatori (il potenziale è mostrato come intervallo stimato).
5. **Finanze e stadio**: incassi dei biglietti (prezzo regolabile, affluenza in base a tifosi,
   forma e prezzo), merchandising (negozi potenziabili), diritti TV e sponsor; uscite per
   stipendi, stadio e vivaio, giornata per giornata. Puoi ampliare lo stadio (pronto la
   stagione dopo). La società fissa un tetto al monte ingaggi in base ai ricavi.
6. **Mercato**: finestra estiva (pausa estiva + prime 2 giornate) e invernale (giornate
   19-21); gli svincolati si possono ingaggiare sempre. Fai offerte (prezzo + stipendio):
   il club accetta, fa una controfferta o rifiuta; poi il giocatore valuta lo stipendio.
   Le CPU fanno offerte per i tuoi giocatori (accetta, rifiuta o chiedi di più), ti
   propongono i loro esuberi e trattano tra loro. Puoi mettere giocatori in lista
   trasferimenti, venderli subito, prestarli o prenderne in prestito, e seguire giocatori
   negli "osservati". Nella pausa estiva **Giorno di mercato** fa avanzare le trattative.
7. La partita viene salvata in IndexedDB dopo ogni giornata; riaprendo il browser si riparte
   dall'ultima partita aperta. "Menu principale" mostra tutti i salvataggi.

8. A fine campionato **Concludi la stagione** assegna i premi (campione, capocannoniere,
   miglior giocatore per voto medio), salva la stagione nello **Storico** e apre la pausa
   estiva: i giocatori crescono o calano, i più anziani si ritirano, arrivano i giovani del
   vivaio, le squadre CPU rinnovano, vendono e comprano. Le **Notizie** riassumono tutto.
9. Nella pausa estiva rinnovi i contratti scaduti (**Contratti**: il giocatore accetta se
   l'offerta è almeno pari alla sua richiesta e rientra nel monte ingaggi) e usi il **Mercato**
   (vedi sopra). Chi non rinnovi lascia la squadra quando premi **Inizia la stagione**.
10. **Salvataggi**: ogni nuova partita è uno slot; "Salva copia" crea un altro slot dalla
   partita corrente; "Esporta" scarica un file JSON, che si reimporta dal menu principale
   (sempre come nuovo slot). I salvataggi delle versioni precedenti vengono convertiti.

Lo stato della partita vive nello store Zustand: il motore lo modifica sul posto e lo store
incrementa un contatore di revisione per far ridisegnare i componenti (più economico che
clonare alcuni MB a ogni giornata).

## Bilanciamento

Tutti i parametri stanno in `src/engine/config.ts`:

- `GENERATION`: forza delle squadre (`teamStrengthMin/Max`), composizione delle rose,
  distribuzione delle età, potenziale dei giovani (`potentialPerYear`).
- `OVR_WEIGHTS` / `ROLE_PROFILES`: come si calcola l'OVR per ruolo e che forma hanno
  gli attributi di ciascun ruolo.
- `ECONOMY`: valore di mercato, stipendi, budget.
- `ROLE_FIT`: penalità per giocatore fuori ruolo; `LINEUP.fitnessImpact`: quanto pesa la condizione.
- `UNIT_WEIGHTS`, `FORMATION_STYLE`: come i ruoli compongono attacco/centrocampo/difesa e
  l'effetto (piccolo) del modulo.
- `MATCH`: tutti i parametri della partita.

- `FATIGUE`: stanchezza per partita, recupero tra le giornate, portieri.
- `PROGRESSION`: quota del margine di crescita colmata ogni anno, declino per età, casualità.
- `RETIREMENT`, `YOUTH`: probabilità di ritiro per età, quantità e livello dei giovani.
- `CONTRACTS`, `TRANSFERS`: richieste di rinnovo, limiti di rosa.
- `MARKET`: finestre, valutazioni dei giocatori (importanza in rosa, lista trasferimenti,
  contratto in scadenza), soglia delle controfferte, attività delle CPU, prestiti.
- `FINANCE`: tifosi, stadio, prezzi, TV, merchandising, costi, investimenti, premi,
  reputazione, tetto ingaggi. La "dimensione" di un club è (reputazione/100)³ così i ricavi
  seguono i monti ingaggi, molto diversi tra grandi e piccole.
- `YOUTH`, `TRAINING`: talenti per stagione, età di uscita dal vivaio, effetto del livello
  del centro giovanile e degli indirizzi di allenamento, errore degli osservatori.

### Equilibrio su più stagioni

Il rischio principale è la deriva: se i giovani arrivano troppo forti il campionato si
"gonfia" negli anni, se i vecchi calano troppo si sgonfia. `src/tests/season.test.ts`
simula 4 stagioni e richiede che la forza media dei migliori 11 resti entro ±2,5 punti.
Leve principali: `GENERATION.potentialPerYear` (potenziale dei giovani), `PROGRESSION.decline`,
`YOUTH.ovrGap` e `YOUTH.leagueLevelWeight` (le squadre deboli recuperano col vivaio).
Altre protezioni: nel mercato tra CPU un club non cede i suoi migliori 6
(`MARKET.cpuProtectedTop`); la reputazione torna ogni anno un po' verso il valore della
fascia del club (`FINANCE.reputationRegression`), così nessuno domina all'infinito; le CPU
sopra il tetto ingaggi mettono in vendita o svincolano i contratti più pesanti.
Simulando 10 stagioni la forza media resta stabile (±1), la prima fa 80-95 punti,
le CPU fanno 25-35 affari a stagione e le casse restano in equilibrio.
- `LINEUP.continuityBonus`: quanto l'IA preferisce confermare i titolari.

### Come avanza la stagione

`playRound(state)` gioca la giornata successiva:

1. ogni squadra sceglie la formazione (CPU: modulo e titolari automatici; utente: la sua,
   con sostituzione automatica di infortunati e squalificati);
2. simula le partite, ciascuna con un RNG derivato da seed + id della partita (il risultato
   non dipende dall'ordine di simulazione);
3. scala di una giornata infortuni e squalifiche precedenti;
4. applica i risultati: statistiche, stanchezza, nuovi infortuni, rossi e accumulo di gialli
   (5 gialli = 1 giornata);
5. tutti recuperano condizione.

Quando non restano partite la fase diventa `seasonOver`. Classifica: punti, differenza reti,
gol fatti, vittorie (gli scontri diretti non sono ancora considerati).

### Come funziona la partita

Ogni minuto (più il recupero) il motore:

1. calcola attacco, centrocampo e difesa di ciascuna squadra come media pesata della
   valutazione dei giocatori nel ruolo occupato (× penalità fuori ruolo × energia);
2. divide il possesso con una logistica sulla differenza di centrocampo (`possessionScale`,
   `homeMidfieldBonus`);
3. per ogni squadra, crea un tiro con probabilità
   `baseShotPerMinute × (possesso/0,5)^possessionWeight × m(attacco − difesa avversaria) × vantaggio casa`,
   dove `m(d) = 2 / (1 + e^(−d/chanceScale))`. Poiché `m(d) + m(−d) = 2`, il divario
   tecnico sposta occasioni da una squadra all'altra senza gonfiare i gol totali;
4. il tiro può essere rigore, autogol, murato, fuori, parato o gol: la precisione dipende
   da tiro contro difesa (`onTargetPerPoint`), il gol da tiro contro portiere (`goalScale`);
5. gestisce cartellini, infortuni, cambi programmati e calo di energia.

### Ricalibrare

Il test `src/tests/match.test.ts` simula 2000 partite tra squadre equivalenti (10 rose
clonate) e richiede 2,5-2,8 gol a partita, 22-28% di pareggi, 40-45% di vittorie interne;
un altro test verifica che la media su un campionato generato stia tra 2,4 e 3,0.

- Troppi/pochi gol → `baseShotPerMinute` (effetto circa proporzionale).
- Vittorie interne → `homeAdvantage` (+0,01 ≈ +0,7 punti percentuali).
- Pareggi troppi → riduci `trailingPush` (la rimonta pareggia i punteggi) o aumenta i gol.
- Squadre forti troppo/poco dominanti → `chanceScale` (più basso = più dominio).

Dopo una modifica lancia `npm test`: la riga `[match stats]` nel log mostra i valori ottenuti.

## Stato

- [x] Tappa 1: tipi, RNG, generatore di giocatori e squadre, test
- [x] Tappa 2: formazione automatica, simulatore di partita + test statistico
- [x] Tappa 3: calendario, classifica, avanzamento stagione
- [x] Tappa 4: interfaccia (nuova partita, classifica, calendario, rosa, formazione, partita,
      statistiche, squadre, giocatori, tema chiaro/scuro, salvataggio automatico)
- [x] Tappa 5: fine stagione, progressione, ritiri, vivaio, contratti, mercato, storico,
      slot di salvataggio, esportazione/importazione JSON
- [x] Versione 0.2: club ispirati alle città italiane, nazioni reali, economia con stadio e
      merchandising, vivaio visibile e allenabile, mercato con finestre, trattative,
      prestiti e CPU attive, restyling grafico con volti e stemmi generati
