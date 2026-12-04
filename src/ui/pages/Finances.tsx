import type { GameState } from '../../engine/types';
import { Building2, Dumbbell, GraduationCap, Handshake, Landmark, ShoppingBag, Ticket } from 'lucide-react';
import { useState } from 'react';
import { FINANCE } from '../../engine/config';
import {
  attendance,
  chooseSponsor,
  clubPayroll,
  expandStadium,
  expansionCost,
  homeGamesPerSeason,
  ledgerExpenses,
  ledgerIncome,
  loanCapacity,
  loanInstalment,
  loanRate,
  merchIncome,
  merchUpgradeCost,
  projectedCosts,
  projectedRevenue,
  referenceSeasonTicketPrice,
  referenceTicketPrice,
  repayLoan,
  seasonTicketDemand,
  setSeasonTicketPrice,
  setTicketPrice,
  takeLoan,
  ticketDemand,
  trainingUpgradeCost,
  tvIncome,
  upgradeMerch,
  upgradeTraining,
  upgradeYouth,
  youthUpgradeCost,
  type InvestResult,
} from '../../engine/finance/finance';
import { teamEcon } from '../../engine/leagues/economy';
import type { Ledger } from '../../engine/types';
import { useGame, useGameStore } from '../../store/gameStore';
import { LevelDots } from '../components/Badges';
import { BarList } from '../components/Charts';
import { Card, PageHead, Stat, Tabs } from '../components/Page';
import { money, seasonLabel, signedMoney } from '../format';
import { competitionName, userCompetitionId } from '../leagues';

function LedgerView({ ledger }: { ledger: Ledger }) {
  const income = [
    { label: 'Biglietti', value: ledger.tickets },
    { label: 'Abbonamenti', value: ledger.seasonTickets },
    { label: 'TV', value: ledger.tv },
    { label: 'Sponsor', value: ledger.sponsor },
    { label: 'Merchandising', value: ledger.merch },
    { label: 'Premi', value: ledger.prizes },
    { label: 'Cessioni', value: ledger.transfersIn },
  ];
  const expenses = [
    { label: 'Stipendi', value: ledger.wages },
    { label: 'Acquisti', value: ledger.transfersOut },
    { label: 'Investimenti', value: ledger.investments },
    { label: 'Stadio', value: ledger.maintenance },
    { label: 'Vivaio', value: ledger.youth },
    { label: 'Centro sportivo', value: ledger.training },
    { label: 'Interessi', value: ledger.interest },
  ];
  const max = Math.max(1, ...income.map((r) => r.value), ...expenses.map((r) => r.value));
  const net = ledgerIncome(ledger) - ledgerExpenses(ledger);
  return (
    <div className="grid grid-2">
      <div>
        <h3 style={{ marginBottom: 10 }}>Entrate · {money(ledgerIncome(ledger))}</h3>
        <BarList rows={income} max={max} kind="in" format={money} />
      </div>
      <div>
        <h3 style={{ marginBottom: 10 }}>Uscite · {money(ledgerExpenses(ledger))}</h3>
        <BarList rows={expenses} max={max} kind="out" format={money} />
      </div>
      <div className="span-2 row">
        <span className="muted">Risultato della gestione</span>
        <b className={net >= 0 ? 't-top' : 't-bad'} style={{ fontFamily: 'var(--display)', fontSize: 24 }}>
          {signedMoney(net)}
        </b>
        {(ledger.loanIn > 0 || ledger.loanRepaid > 0) && (
          <span className="muted small">
            · prestiti ricevuti {money(ledger.loanIn)}, rimborsati {money(ledger.loanRepaid)}
          </span>
        )}
        {ledger.homeGames > 0 && <span className="muted small">· media spettatori {Math.round(ledger.attendance / ledger.homeGames).toLocaleString('it-IT')}</span>}
      </div>
    </div>
  );
}

export function FinancesPage() {
  const game = useGame();
  const { mutate, notify } = useGameStore.getState();
  const userId = game.meta.userTeamId;
  const team = game.teams[userId];
  const f = team.finances;
  const econ = teamEcon(team);
  const offseason = game.meta.phase === 'offseason';
  const [view, setView] = useState<'current' | 'last'>('current');
  const [price, setPrice] = useState(f.ticketPrice);
  const [stPrice, setStPrice] = useState(f.seasonTicketPrice);
  const [loanAmount, setLoanAmount] = useState(Math.round(loanCapacity(team) / 2 / 100_000) / 10);
  const ref = referenceTicketPrice(team.reputation, econ);
  const stRef = referenceSeasonTicketPrice(team);
  const payroll = clubPayroll(game, userId);
  const crowd = attendance(team);
  const demand = Math.round(ticketDemand(team));
  const games = homeGamesPerSeason(team);
  const balance = projectedRevenue(team) - payroll - projectedCosts(team) - loanInstalment(team);

  const run = async (fn: (g: GameState) => InvestResult, what: string) => {
    const r = await mutate((g) => fn(g));
    notify(r.ok ? `${what}${r.cost ? `: ${money(r.cost)}` : ''}.` : r.reason, r.ok ? 'ok' : 'err');
  };

  return (
    <>
      <PageHead eyebrow={`${team.name} · ${competitionName(userCompetitionId(game))}`} title="Finanze e stadio" />
      <div className="grid grid-4" style={{ marginBottom: 16 }}>
        <Card>
          <Stat label="Cassa" value={money(f.cash)} delta={f.bankLoan ? `Debito bancario ${money(f.bankLoan.remaining)}` : 'Nessun debito bancario'} />
        </Card>
        <Card>
          <Stat label="Ricavi previsti" value={money(projectedRevenue(team))} delta="Per stagione, con le impostazioni attuali" />
        </Card>
        <Card>
          <Stat label="Monte ingaggi" value={money(payroll)} delta={`Tetto fissato dalla società: ${money(f.wageBudget)}`} />
        </Card>
        <Card>
          <Stat label="Saldo previsto" value={<span className={balance >= 0 ? 't-top' : 't-bad'}>{signedMoney(balance)}</span>} delta="Senza mercato e premi" />
        </Card>
      </div>
      {payroll > f.wageBudget && <div className="notice warn">Il monte ingaggi supera il tetto della società: non potrai aumentare gli stipendi finché non rientri.</div>}
      {f.parachute > 0 && <div className="notice">Paracadute per la retrocessione: {money(f.parachute)} di diritti TV in più in questa stagione.</div>}

      <div className="grid grid-3" style={{ marginBottom: 16 }}>
        <Card title={<span className="row"><Building2 size={18} /> Stadio</span>}>
          <dl className="kv">
            <dt>Capienza</dt>
            <dd>{f.stadiumCapacity.toLocaleString('it-IT')} posti</dd>
            <dt>Richiesta per partita</dt>
            <dd>{demand.toLocaleString('it-IT')}</dd>
            <dt>Spettatori previsti</dt>
            <dd>
              {crowd.toLocaleString('it-IT')} ({Math.round((100 * crowd) / f.stadiumCapacity)}%)
            </dd>
            <dt>Manutenzione</dt>
            <dd>{money(f.stadiumCapacity * FINANCE.maintenancePerSeat * econ)} / anno</dd>
          </dl>
          <div style={{ marginTop: 12 }}>
            {f.stadiumExpansion ? (
              <span className="badge green">
                +{f.stadiumExpansion.seats.toLocaleString('it-IT')} posti pronti nel {seasonLabel(f.stadiumExpansion.readySeason)}
              </span>
            ) : (
              <button className="btn-primary" disabled={f.cash < expansionCost(team)} onClick={() => void run((g) => expandStadium(g, userId), 'Ampliamento avviato')} data-testid="expand-stadium">
                Amplia di {FINANCE.expansionSeats.toLocaleString('it-IT')} posti ({money(expansionCost(team))})
              </button>
            )}
            <p className="muted small">{demand > f.stadiumCapacity ? 'Lo stadio è pieno: ampliarlo porta subito più incassi.' : 'Ci sono ancora posti liberi.'}</p>
          </div>
        </Card>

        <Card title={<span className="row"><Ticket size={18} /> Biglietti e abbonamenti</span>}>
          <div className="stack" style={{ gap: 10 }}>
            <label className="field">
              Biglietto singolo: €{price} (riferimento €{ref})
              <input type="range" min={FINANCE.minTicketPrice} max={Math.max(ref * 3, 20)} value={price} onChange={(e) => setPrice(Number(e.target.value))} onMouseUp={() => void mutate((g) => setTicketPrice(g, userId, price))} onTouchEnd={() => void mutate((g) => setTicketPrice(g, userId, price))} onKeyUp={() => void mutate((g) => setTicketPrice(g, userId, price))} aria-label="Prezzo del biglietto" />
            </label>
            <label className="field">
              Abbonamento: €{stPrice} (riferimento €{stRef}) {offseason ? '' : '· modificabile in estate'}
              <input type="range" min={Math.round(stRef * 0.3)} max={Math.round(stRef * 2.5)} value={stPrice} disabled={!offseason} onChange={(e) => setStPrice(Number(e.target.value))} onMouseUp={() => void mutate((g) => setSeasonTicketPrice(g, userId, stPrice))} onTouchEnd={() => void mutate((g) => setSeasonTicketPrice(g, userId, stPrice))} onKeyUp={() => void mutate((g) => setSeasonTicketPrice(g, userId, stPrice))} aria-label="Prezzo dell'abbonamento" data-testid="season-ticket" />
            </label>
            <dl className="kv">
              <dt>{offseason ? 'Abbonati previsti' : 'Abbonati'}</dt>
              <dd>{(offseason ? seasonTicketDemand(team) : f.seasonTicketHolders).toLocaleString('it-IT')}</dd>
              <dt>Incasso abbonamenti</dt>
              <dd>{money((offseason ? seasonTicketDemand(team) : f.seasonTicketHolders) * f.seasonTicketPrice)}</dd>
              <dt>Incasso a partita (biglietti)</dt>
              <dd>{money(Math.max(0, crowd - f.seasonTicketHolders) * f.ticketPrice)}</dd>
              <dt>Partite in casa</dt>
              <dd>{games}</dd>
            </dl>
            <span className="muted small">Gli abbonamenti si incassano subito a inizio stagione; un prezzo basso riempie lo stadio ma rende meno per partita.</span>
          </div>
        </Card>

        <Card title={<span className="row"><Handshake size={18} /> Sponsor di maglia</span>}>
          {f.sponsor ? (
            <dl className="kv">
              <dt>Sponsor</dt>
              <dd>{f.sponsor.name}</dd>
              <dt>Garantito</dt>
              <dd>{money(f.sponsor.perSeason)} / anno</dd>
              {f.sponsor.bonus > 0 && (
                <>
                  <dt>Bonus</dt>
                  <dd>
                    {money(f.sponsor.bonus)} se arrivi entro il {f.sponsor.bonusPosition}° posto
                  </dd>
                </>
              )}
              <dt>Scadenza</dt>
              <dd>{seasonLabel(f.sponsor.untilSeason)}</dd>
            </dl>
          ) : f.sponsorOffers.length ? (
            <div className="stack" style={{ gap: 8 }} data-testid="sponsor-offers">
              <span className="muted small">Scegli lo sponsor per la nuova stagione (altrimenti verrà firmata la prima offerta):</span>
              {f.sponsorOffers.map((o, i) => (
                <div key={o.name} className="row" style={{ border: '1px solid var(--border)', borderRadius: 10, padding: '8px 10px' }}>
                  <div className="stack" style={{ gap: 2, flex: 1 }}>
                    <b>{o.name}</b>
                    <span className="muted small">
                      {money(o.perSeason)}/anno{o.bonus ? ` + ${money(o.bonus)} se entro il ${o.bonusPosition}°` : ''} · fino al {seasonLabel(o.untilSeason)}
                    </span>
                  </div>
                  <button className="btn-sm btn-primary" onClick={() => void run((g) => chooseSponsor(g, userId, i), `Firmato con ${o.name}`)}>
                    Firma
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <p className="muted small">Nessuno sponsor: le offerte arrivano durante la pausa estiva.</p>
          )}
          <p className="muted small">TV e diritti: {money(tvIncome(team))} / anno · il valore dipende da reputazione e campionato.</p>
        </Card>

        <Card title={<span className="row"><Landmark size={18} /> Prestiti bancari</span>}>
          <div className="stack" style={{ gap: 10 }}>
            <dl className="kv">
              <dt>La banca concede fino a</dt>
              <dd>{money(loanCapacity(team))}</dd>
              <dt>Tasso annuo</dt>
              <dd>{Math.round(loanRate(team) * 1000) / 10}%</dd>
              {f.bankLoan && (
                <>
                  <dt>Debito residuo</dt>
                  <dd>{money(f.bankLoan.remaining)}</dd>
                  <dt>Rata stagionale</dt>
                  <dd>{money(loanInstalment(team))}</dd>
                </>
              )}
            </dl>
            <span className="row">
              <input type="number" step={0.5} min={0} style={{ width: 100 }} value={loanAmount} onChange={(e) => setLoanAmount(Number(e.target.value))} aria-label="Importo in milioni" />
              <span className="muted small">mln</span>
              <button className="btn-sm btn-primary" onClick={() => void run((g) => takeLoan(g, userId, loanAmount * 1_000_000), 'Prestito ottenuto')} data-testid="take-loan">
                Chiedi prestito
              </button>
              {f.bankLoan && (
                <button className="btn-sm" onClick={() => void run((g) => repayLoan(g, userId), 'Prestito estinto')}>
                  Estingui
                </button>
              )}
            </span>
            <span className="muted small">Si rimborsa in {FINANCE.loanSeasons} stagioni, giornata per giornata, con gli interessi. La rata riduce il tetto ingaggi.</span>
          </div>
        </Card>

        <Card title={<span className="row"><ShoppingBag size={18} /> Merchandising</span>}>
          <div className="stack" style={{ gap: 10 }}>
            <span className="row">
              <LevelDots level={f.merchLevel} /> <span className="muted small">Livello {f.merchLevel}</span>
            </span>
            <dl className="kv">
              <dt>Ricavi previsti</dt>
              <dd>{money(merchIncome(team))} / anno</dd>
              <dt>Tifosi</dt>
              <dd>{f.fans.toLocaleString('it-IT')}</dd>
            </dl>
            {f.merchLevel < 5 && (
              <button className="btn-primary" disabled={f.cash < merchUpgradeCost(team)} onClick={() => void run((g) => upgradeMerch(g, userId), 'Negozi potenziati')} data-testid="upgrade-merch">
                Nuovi negozi e store online ({money(merchUpgradeCost(team))})
              </button>
            )}
          </div>
        </Card>

        <Card title={<span className="row"><Dumbbell size={18} /> Centro sportivo</span>}>
          <div className="stack" style={{ gap: 10 }}>
            <span className="row">
              <LevelDots level={f.trainingLevel} /> <span className="muted small">Livello {f.trainingLevel}</span>
            </span>
            <span className="muted small">
              Recupero più rapido tra le partite (+{Math.round(FINANCE.trainingRecoveryBonus * (f.trainingLevel - 1) * 10) / 10} punti di condizione a giornata) e {Math.round(FINANCE.trainingInjuryReduction * (f.trainingLevel - 1) * 100)}% di infortuni in meno. Costo {money(FINANCE.trainingCost[f.trainingLevel] * econ)} / anno.
            </span>
            {f.trainingLevel < 5 && (
              <button className="btn-primary" disabled={f.cash < trainingUpgradeCost(team)} onClick={() => void run((g) => upgradeTraining(g, userId), 'Centro sportivo potenziato')}>
                Potenzia ({money(trainingUpgradeCost(team))})
              </button>
            )}
          </div>
        </Card>

        <Card title={<span className="row"><GraduationCap size={18} /> Centro giovanile</span>}>
          <div className="stack" style={{ gap: 10 }}>
            <span className="row">
              <LevelDots level={f.youthLevel} /> <span className="muted small">Livello {f.youthLevel}</span>
            </span>
            <span className="muted small">Costo {money(FINANCE.youthCost[f.youthLevel] * econ)} / anno. Migliora crescita e qualità dei giovani.</span>
            {f.youthLevel < 5 && (
              <button className="btn-primary" disabled={f.cash < youthUpgradeCost(team)} onClick={() => void run((g) => upgradeYouth(g, userId), 'Centro giovanile potenziato')}>
                Potenzia ({money(youthUpgradeCost(team))})
              </button>
            )}
          </div>
        </Card>

        <Card title="Costi fissi" className="span-2">
          <dl className="kv">
            <dt>Stipendi</dt>
            <dd>{money(payroll)} / anno</dd>
            <dt>Stadio, vivaio, centro sportivo</dt>
            <dd>{money(projectedCosts(team))} / anno</dd>
            <dt>Rata del prestito</dt>
            <dd>{money(loanInstalment(team))} / anno</dd>
            <dt>Economia del campionato</dt>
            <dd>×{econ.toFixed(2)} rispetto alla Serie A</dd>
          </dl>
        </Card>
      </div>

      <Card
        title="Bilancio"
        action={
          f.lastLedger ? (
            <Tabs
              value={view}
              onChange={setView}
              options={[
                { id: 'current', label: 'Stagione in corso' },
                { id: 'last', label: 'Stagione scorsa' },
              ]}
            />
          ) : undefined
        }
      >
        <LedgerView ledger={view === 'last' && f.lastLedger ? f.lastLedger : f.ledger} />
      </Card>
    </>
  );
}
