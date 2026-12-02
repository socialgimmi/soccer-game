import { Building2, GraduationCap, ShoppingBag, Ticket } from 'lucide-react';
import { useState } from 'react';
import { FINANCE } from '../../engine/config';
import {
  attendance,
  clubPayroll,
  expandStadium,
  expansionCost,
  ledgerExpenses,
  ledgerIncome,
  merchIncome,
  projectedCosts,
  projectedRevenue,
  referenceTicketPrice,
  seasonRounds,
  setTicketPrice,
  ticketDemand,
  tvIncome,
  upgradeMerch,
  upgradeYouth,
  type InvestResult,
} from '../../engine/finance/finance';
import type { Ledger } from '../../engine/types';
import { useGame, useGameStore } from '../../store/gameStore';
import { LevelDots } from '../components/Badges';
import { BarList } from '../components/Charts';
import { Card, PageHead, Stat, Tabs } from '../components/Page';
import { money, seasonLabel, signedMoney } from '../format';

function LedgerView({ ledger }: { ledger: Ledger }) {
  const income = [
    { label: 'Biglietti', value: ledger.tickets },
    { label: 'TV e sponsor', value: ledger.tv },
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
        <span className="muted">Saldo della stagione</span>
        <b className={net >= 0 ? 't-top' : 't-bad'} style={{ fontFamily: 'var(--display)', fontSize: 24 }}>
          {signedMoney(net)}
        </b>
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
  const [view, setView] = useState<'current' | 'last'>('current');
  const [price, setPrice] = useState(f.ticketPrice);
  const ref = referenceTicketPrice(team.reputation);
  const payroll = clubPayroll(game, userId);
  const crowd = attendance(team);
  const demand = Math.round(ticketDemand(team));
  const homeGames = seasonRounds() / 2;

  const invest = async (fn: () => InvestResult, what: string) => {
    const r = await mutate(() => fn());
    notify(r.ok ? `${what}: spesi ${money(r.cost)}.` : r.reason, r.ok ? 'ok' : 'err');
  };
  const applyPrice = async (v: number) => {
    setPrice(v);
    await mutate((g) => setTicketPrice(g, userId, v));
  };

  return (
    <>
      <PageHead eyebrow={team.name} title="Finanze e stadio" />
      <div className="grid grid-4" style={{ marginBottom: 16 }}>
        <Card>
          <Stat label="Cassa" value={money(f.cash)} delta="Per acquisti e investimenti" />
        </Card>
        <Card>
          <Stat label="Ricavi previsti" value={money(projectedRevenue(team))} delta="Per stagione, con le impostazioni attuali" />
        </Card>
        <Card>
          <Stat label="Monte ingaggi" value={money(payroll)} delta={`Tetto fissato dalla società: ${money(f.wageBudget)}`} />
        </Card>
        <Card>
          <Stat label="Tifosi" value={f.fans.toLocaleString('it-IT')} delta={`Reputazione ${team.reputation}/100`} />
        </Card>
      </div>
      {payroll > f.wageBudget && <div className="notice warn">Il monte ingaggi supera il tetto della società: non potrai aumentare gli stipendi finché non rientri.</div>}

      <div className="grid grid-3" style={{ marginBottom: 16 }}>
        <Card title={<span className="row"><Building2 size={18} /> Stadio</span>}>
          <dl className="kv">
            <dt>Capienza</dt>
            <dd>{f.stadiumCapacity.toLocaleString('it-IT')} posti</dd>
            <dt>Richiesta di biglietti</dt>
            <dd>{demand.toLocaleString('it-IT')} a partita</dd>
            <dt>Spettatori previsti</dt>
            <dd>
              {crowd.toLocaleString('it-IT')} ({Math.round((100 * crowd) / f.stadiumCapacity)}%)
            </dd>
            <dt>Manutenzione</dt>
            <dd>{money(f.stadiumCapacity * FINANCE.maintenancePerSeat)} / anno</dd>
          </dl>
          <div style={{ marginTop: 12 }}>
            {f.stadiumExpansion ? (
              <span className="badge green">
                +{f.stadiumExpansion.seats.toLocaleString('it-IT')} posti in costruzione, pronti nel {seasonLabel(f.stadiumExpansion.readySeason)}
              </span>
            ) : (
              <button className="btn-primary" disabled={f.cash < expansionCost()} onClick={() => void invest(() => expandStadium(game, userId), 'Ampliamento avviato')} data-testid="expand-stadium">
                Amplia di {FINANCE.expansionSeats.toLocaleString('it-IT')} posti ({money(expansionCost())})
              </button>
            )}
            <p className="muted small">{demand > f.stadiumCapacity ? 'Lo stadio è pieno: ampliarlo porta subito più incassi.' : 'Ci sono ancora posti liberi: prima conviene attirare più pubblico.'}</p>
          </div>
        </Card>
        <Card title={<span className="row"><Ticket size={18} /> Biglietti</span>}>
          <div className="stack" style={{ gap: 10 }}>
            <label className="field">
              Prezzo medio del biglietto: €{price}
              <input type="range" min={FINANCE.minTicketPrice} max={Math.min(FINANCE.maxTicketPrice, ref * 3)} value={price} onChange={(e) => setPrice(Number(e.target.value))} onMouseUp={() => void applyPrice(price)} onTouchEnd={() => void applyPrice(price)} onKeyUp={() => void applyPrice(price)} aria-label="Prezzo del biglietto" />
            </label>
            <span className="muted small">Prezzo di riferimento per un club come il tuo: €{ref}. Più alto è il prezzo, meno spettatori.</span>
            <dl className="kv">
              <dt>Incasso a partita</dt>
              <dd>{money(crowd * f.ticketPrice)}</dd>
              <dt>Incasso stagionale</dt>
              <dd>{money(crowd * f.ticketPrice * homeGames)}</dd>
            </dl>
            <button className="btn-sm" onClick={() => void applyPrice(ref)}>
              Usa il prezzo di riferimento
            </button>
          </div>
        </Card>
        <Card title={<span className="row"><ShoppingBag size={18} /> Merchandising</span>}>
          <div className="stack" style={{ gap: 10 }}>
            <span className="row">
              <LevelDots level={f.merchLevel} /> <span className="muted small">Livello {f.merchLevel}</span>
            </span>
            <dl className="kv">
              <dt>Ricavi previsti</dt>
              <dd>{money(merchIncome(f))} / anno</dd>
              <dt>TV e sponsor</dt>
              <dd>{money(tvIncome(team.reputation))} / anno</dd>
            </dl>
            {f.merchLevel < 5 && (
              <button className="btn-primary" disabled={f.cash < FINANCE.merchUpgradeCost[f.merchLevel + 1]} onClick={() => void invest(() => upgradeMerch(game, userId), 'Negozi potenziati')} data-testid="upgrade-merch">
                Nuovi negozi e store online ({money(FINANCE.merchUpgradeCost[f.merchLevel + 1])})
              </button>
            )}
            <span className="muted small">Ogni livello aumenta le vendite del {Math.round(FINANCE.merchLevelBonus * 100)}%. Vittorie e più tifosi fanno vendere di più.</span>
          </div>
        </Card>
        <Card title={<span className="row"><GraduationCap size={18} /> Centro giovanile</span>}>
          <div className="stack" style={{ gap: 10 }}>
            <span className="row">
              <LevelDots level={f.youthLevel} /> <span className="muted small">Livello {f.youthLevel}</span>
            </span>
            <span className="muted small">Costo di gestione {money(FINANCE.youthCost[f.youthLevel])} / anno. Migliora crescita e qualità dei giovani.</span>
            {f.youthLevel < 5 && (
              <button className="btn-primary" disabled={f.cash < FINANCE.youthUpgradeCost[f.youthLevel + 1]} onClick={() => void invest(() => upgradeYouth(game, userId), 'Centro giovanile potenziato')}>
                Potenzia ({money(FINANCE.youthUpgradeCost[f.youthLevel + 1])})
              </button>
            )}
          </div>
        </Card>
        <Card title="Costi fissi" className="span-2">
          <dl className="kv">
            <dt>Stipendi</dt>
            <dd>{money(payroll)} / anno</dd>
            <dt>Stadio e vivaio</dt>
            <dd>{money(projectedCosts(team))} / anno</dd>
            <dt>Saldo previsto (senza mercato e premi)</dt>
            <dd className={projectedRevenue(team) - payroll - projectedCosts(team) >= 0 ? 't-top' : 't-bad'}>{signedMoney(projectedRevenue(team) - payroll - projectedCosts(team))}</dd>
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
