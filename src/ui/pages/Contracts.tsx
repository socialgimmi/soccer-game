import { useState } from 'react';
import { CONTRACTS } from '../../engine/config';
import { squadOf } from '../../engine/league/game';
import { expiringPlayers, offerRenewal, payroll, renewalAsk } from '../../engine/market/contracts';
import { releasePlayer } from '../../engine/market/transfers';
import { ageOf, playerOvr } from '../../engine/ratings';
import type { Player } from '../../engine/types';
import { useGame, useGameStore } from '../../store/gameStore';
import { PlayerLink } from '../components/Links';
import { SortableTable } from '../components/SortableTable';
import { fullName, money, ratingClass } from '../format';

function RenewalRow({ p, onResult }: { p: Player; onResult: (msg: string) => void }) {
  const game = useGame();
  const mutate = useGameStore((s) => s.mutate);
  const ask = renewalAsk(game, p);
  const [offer, setOffer] = useState(String(Math.round(ask / 1000)));
  const [years, setYears] = useState(2);
  const season = game.meta.season;

  const propose = async () => {
    const salary = Number(offer) * 1000;
    const res = await mutate((g) => offerRenewal(g, p.id, salary, years));
    if (res.ok) onResult(`${fullName(p)} ha accettato: ${money(res.salary)} l'anno fino al ${res.expiresSeason}.`);
    else if (res.reason === 'tooLow') onResult(`${fullName(p)} rifiuta: chiede almeno ${money(res.ask)} l'anno.`);
    else if (res.reason === 'wageBudget') onResult('Offerta oltre il monte ingaggi disponibile.');
    else onResult('Offerta non valida.');
  };
  const letGo = async () => {
    if (!confirm(`Lasciare andare subito ${fullName(p)}?`)) return;
    const res = await mutate((g) => releasePlayer(g, p.id));
    onResult(res.ok ? `${fullName(p)} lascia la squadra.` : (res.reason ?? ''));
  };

  return (
    <tr>
      <td>
        <PlayerLink player={p} /> <span className={`role role-${p.role}`}>{p.role}</span>
      </td>
      <td className="num">{ageOf(p, season)}</td>
      <td className="num">
        <b className={ratingClass(playerOvr(p))}>{playerOvr(p)}</b>
      </td>
      <td className="num">{money(p.contract.salary)}</td>
      <td className="num">
        <b>{money(ask)}</b>
      </td>
      <td>
        <span className="inline">
          <input className="narrow" value={offer} onChange={(e) => setOffer(e.target.value.replace(/\D/g, ''))} aria-label="Offerta in migliaia" />
          <span className="muted small">k€</span>
          <select value={years} onChange={(e) => setYears(Number(e.target.value))} aria-label="Anni">
            {Array.from({ length: CONTRACTS.maxYears }, (_, i) => (
              <option key={i + 1} value={i + 1}>
                {i + 1} {i ? 'anni' : 'anno'}
              </option>
            ))}
          </select>
        </span>
      </td>
      <td className="row-actions">
        <button className="primary" onClick={() => void propose()}>
          Proponi
        </button>
        <button onClick={() => void letGo()}>Lascia andare</button>
      </td>
    </tr>
  );
}

export function ContractsPage() {
  const game = useGame();
  const [message, setMessage] = useState<string | null>(null);
  const userId = game.meta.userTeamId;
  const team = game.teams[userId];
  const expiring = expiringPlayers(game, userId);
  const offseason = game.meta.phase === 'offseason';
  const season = game.meta.season;

  return (
    <>
      <h1>Contratti</h1>
      <p className="finance-bar">
        Monte ingaggi <b>{money(payroll(game, userId))}</b> / {money(team.finances.wageBudget)}
      </p>
      <h2>Rinnovi</h2>
      <p className="muted small">
        {offseason
          ? 'Questi contratti sono scaduti: rinnova chi vuoi tenere prima di iniziare la nuova stagione, gli altri lasceranno la squadra.'
          : 'Contratti in scadenza a fine stagione: puoi rinnovarli ora o durante la pausa estiva. Chi non rinnovi se ne andrà all’inizio della prossima stagione.'}{' '}
        Il giocatore accetta se lo stipendio offerto è almeno pari alla sua richiesta.
      </p>
      {message && (
        <p className="notice" role="status" data-testid="contract-message">
          {message}
        </p>
      )}
      {expiring.length === 0 ? (
        <p className="muted">Nessun contratto da rinnovare.</p>
      ) : (
        <div className="table-wrap">
          <table data-testid="renewals">
            <thead>
              <tr>
                <th>Giocatore</th>
                <th className="num">Età</th>
                <th className="num">OVR</th>
                <th className="num">Stipendio attuale</th>
                <th className="num">Richiesta</th>
                <th>Offerta</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {expiring.map((p) => (
                <RenewalRow key={p.id} p={p} onResult={setMessage} />
              ))}
            </tbody>
          </table>
        </div>
      )}
      <h2>Tutti i contratti</h2>
      <SortableTable
        rows={squadOf(game, userId)}
        rowKey={(p) => p.id}
        defaultSort={{ key: 'exp', desc: false }}
        columns={[
          { key: 'name', label: 'Giocatore', sort: (p) => p.lastName, render: (p) => <PlayerLink player={p} /> },
          { key: 'role', label: 'Ruolo', sort: (p) => p.role, render: (p) => <span className={`role role-${p.role}`}>{p.role}</span> },
          { key: 'age', label: 'Età', numeric: true, sort: (p) => ageOf(p, season), render: (p) => ageOf(p, season) },
          { key: 'ovr', label: 'OVR', numeric: true, sort: playerOvr, render: (p) => playerOvr(p) },
          { key: 'salary', label: 'Stipendio', numeric: true, sort: (p) => p.contract.salary, render: (p) => money(p.contract.salary) },
          { key: 'exp', label: 'Scadenza', numeric: true, sort: (p) => p.contract.expiresSeason, render: (p) => `${p.contract.expiresSeason}/${String(p.contract.expiresSeason + 1).slice(2)}` },
          { key: 'value', label: 'Valore', numeric: true, sort: (p) => p.value, render: (p) => money(p.value) },
        ]}
      />
    </>
  );
}
