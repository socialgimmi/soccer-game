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
  store/               Zustand + IndexedDB (Tappa 4-5)
  ui/                  pagine React
  tests/               test Vitest
```

ESLint impedisce a `src/engine` di importare React, Zustand, idb, `ui/` o `store/`.

## Bilanciamento

Tutti i parametri stanno in `src/engine/config.ts`:

- `GENERATION`: forza delle squadre (`teamStrengthMin/Max`), composizione delle rose,
  distribuzione delle età, potenziale dei giovani (`potentialPerYear`).
- `OVR_WEIGHTS` / `ROLE_PROFILES`: come si calcola l'OVR per ruolo e che forma hanno
  gli attributi di ciascun ruolo.
- `ECONOMY`: valore di mercato, stipendi, budget.

Dopo una modifica lancia `npm test` per verificare che i vincoli restino rispettati.

## Stato

- [x] Tappa 1: tipi, RNG, generatore di giocatori e squadre, test
- [ ] Tappa 2: simulatore di partita + test statistico
- [ ] Tappa 3: calendario, classifica, avanzamento stagione
- [ ] Tappa 4: interfaccia
- [ ] Tappa 5: fine stagione, progressione, contratti, mercato, salvataggi
