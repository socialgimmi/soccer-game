# Calcio GM

Prototipo di gioco manageriale di calcio nel browser, interamente lato client
(TypeScript + Vite + React + Zustand, salvataggi in IndexedDB). Squadre,
giocatori e nazioni sono tutti inventati.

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
    generator/         regioni fittizie e nomi, giocatori, squadre, mondo
    ai/lineup.ts       formazione automatica (CPU e pulsante "formazione automatica")
    match/simulate.ts  simulazione minuto per minuto
    match/prepare.ts   dalle tattiche della squadra all'input della partita
    league/            calendario, classifica, nuova partita, giornate, statistiche
    progression/       crescita, declino e ritiri dei giocatori
    market/            contratti (rinnovi) e trasferimenti (acquisti, cessioni, svincoli)
    season/            fine stagione e pausa estiva (premi, vivaio, mercato CPU, nuova stagione)
    save.ts            esportazione/importazione JSON e conversione dei vecchi salvataggi
  store/
    db.ts              IndexedDB (libreria idb): partite e indice dei salvataggi
    gameStore.ts       Zustand: partita corrente, azioni, salvataggio automatico
  ui/
    App.tsx            router a hash e ripristino dell'ultima partita
    components/        layout, tabelle ordinabili, campo, link
    pages/             Home, Panoramica, Classifica, Calendario, Rosa, Formazione,
                       Partita, Statistiche, Squadra, Giocatore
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
4. La partita viene salvata in IndexedDB dopo ogni giornata; riaprendo il browser si riparte
   dall'ultima partita aperta. "Menu principale" mostra tutti i salvataggi.

5. A fine campionato **Concludi la stagione** assegna i premi (campione, capocannoniere,
   miglior giocatore per voto medio), salva la stagione nello **Storico** e apre la pausa
   estiva: i giocatori crescono o calano, i più anziani si ritirano, arrivano i giovani del
   vivaio, le squadre CPU rinnovano, vendono e comprano. Le **Notizie** riassumono tutto.
6. Nella pausa estiva rinnovi i contratti scaduti (**Contratti**: il giocatore accetta se
   l'offerta è almeno pari alla sua richiesta e rientra nel monte ingaggi) e usi il **Mercato**
   (acquisti entro budget e monte ingaggi, cessioni al valore di mercato a una squadra
   interessata, svincoli). Chi non rinnovi lascia la squadra quando premi **Inizia la stagione**.
   Rinnovi e mercato sono disponibili anche durante la stagione.
7. **Salvataggi**: ogni nuova partita è uno slot; "Salva copia" crea un altro slot dalla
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
- `CONTRACTS`, `TRANSFERS`, `FINANCE`: richieste di rinnovo, prezzi, limiti di rosa,
  mercato CPU, incassi, premi, reputazione.

### Equilibrio su più stagioni

Il rischio principale è la deriva: se i giovani arrivano troppo forti il campionato si
"gonfia" negli anni, se i vecchi calano troppo si sgonfia. `src/tests/season.test.ts`
simula 4 stagioni e richiede che la forza media dei migliori 11 resti entro ±2,5 punti.
Leve principali: `GENERATION.potentialPerYear` (potenziale dei giovani), `PROGRESSION.decline`,
`YOUTH.ovrGap` e `YOUTH.leagueLevelWeight` (le squadre deboli recuperano col vivaio).
Altre protezioni: nel mercato tra CPU un club non cede i suoi migliori 11, e solo una parte
del budget non speso passa alla stagione successiva (`FINANCE.budgetCarryOver`).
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
